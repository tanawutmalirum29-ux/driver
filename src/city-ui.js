import { cityMap } from "./city-map.js";

export const atmospheres = {
  daylight: { name: "กลางวัน", caption: "ท้องฟ้าโปร่ง · มองเห็นไกล", time: "10:30" },
  sunset: { name: "ยามเย็น", caption: "แสงอุ่นเหนือถนนพระราม 2", time: "17:45" },
  night: { name: "กลางคืน", caption: "ไฟถนนและแสงจากอาคาร", time: "20:30" },
  rain: { name: "ฝนพรำ", caption: "บรรยากาศฝน · ทัศนวิสัยลดลง", time: "15:20" },
};
const escape = value => String(value).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const xy = p => Array.isArray(p) ? { x: p[0], z: p[1] } : p;
const path = points => points.map((value, i) => { const p = xy(value); return `${i ? "L" : "M"}${p.x.toFixed(1)},${p.z.toFixed(1)}`; }).join(" ");
const roadColor = r => r.kind === "expressway" ? "#82b0ed" : (r.level || 0) > 0 ? "#e7c67d" : r.kind === "main" ? "#d5d9d0" : r.kind === "frontage" ? "#c4a783" : "#798e91";
const roadList = [...cityMap.roads].sort((a, b) => (a.level || 0) - (b.level || 0));
const northYaw = cityMap.northYaw ?? Math.atan2(cityMap.origin?.sin || 0, cityMap.origin?.cos || 1);
const levelName = p => (p?.y || 0) > 17 ? "ทางพิเศษชั้นบน" : (p?.y || 0) > 1 ? "บนสะพาน / ทางลาด" : "ระดับพื้น";
const waterAreas = cityMap.waterAreas || (cityMap.areas || []).filter(a => a.kind === "water");

function outline(b) {
  if (b.points) return b.points.map(xy);
  const angle = b.rotation ?? -(b.angle || 0) * Math.PI / 180;
  const cs = Math.cos(angle), sn = Math.sin(angle);
  return [[-1,-1],[1,-1],[1,1],[-1,1]].map(([a,c]) => ({ x:b.x + a*b.w/2*cs + c*b.d/2*sn, z:b.z - a*b.w/2*sn + c*b.d/2*cs }));
}
// Stagger labels where ground/bridge starts overlap in plan; leader lines keep
// their exact locations readable without suggesting that levels intersect.
const pinPositions = new Map(), occupiedPins = [];
for (const d of cityMap.districts) {
  const crowded = cityMap.districts.some(other => other !== d && Math.hypot(other.x-d.x,other.z-d.z)<170);
  const offsets = crowded ? [[0,-150],[0,150],[150,-150],[-150,-150],[150,150],[-150,150]] : [[0,0]];
  const chosen = offsets.map(([x,z])=>({x:d.x+x,z:d.z+z})).find(p=>occupiedPins.every(q=>Math.hypot(p.x-q.x,p.z-q.z)>150)) || {x:d.x,z:d.z};
  occupiedPins.push(chosen); pinPositions.set(d.id,chosen);
}
const namedBuildings = cityMap.buildings.filter(b => b.name && b.w > 15 && b.d > 12);
const buildingGrid = new Map();
for (const b of cityMap.buildings) {
  const key = Math.floor(b.x / 160) + ":" + Math.floor(b.z / 160);
  if (!buildingGrid.has(key)) buildingGrid.set(key, []);
  buildingGrid.get(key).push(b);
}

export function mapContent({ districtId, atmosphere, position, destination }) {
  const bounds = cityMap.bounds;
  const x = bounds.minX - 55, y = bounds.minZ - 55;
  const w = bounds.maxX - bounds.minX + 110, h = bounds.maxZ - bounds.minZ + 110;
  const selected = cityMap.districts.find(d => d.id === districtId) || cityMap.districts[0];
  const roads = roadList.map(r => `<path d="${path(r.points)}" stroke="${roadColor(r)}" stroke-width="${r.level > 0 ? Math.max(10, r.width * .55) : r.width}" ${r.level > 0 ? 'stroke-dasharray="25 8"' : ""}/>`).join("");
  const labels = cityMap.districts.map((d, i) => {
    const p=pinPositions.get(d.id);
    return `<g class="district-pin ${d.id === selected.id ? "active" : ""}"><path class="pin-leader" d="M${d.x},${d.z} L${p.x},${p.z}"/><circle class="pin-anchor" cx="${d.x}" cy="${d.z}" r="10"/><circle cx="${p.x}" cy="${p.z}" r="56"/><text x="${p.x}" y="${p.z + 23}" text-anchor="middle">${i + 1}</text></g>`;
  }).join("");
  const compassX = x + w - 195, compassZ = y + 195;
  const northX = Math.sin(northYaw) * 85, northZ = -Math.cos(northYaw) * 85;
  const selectedLevel = selected.kind === "expressway" || selected.level === 3;
  return `<div class="dialog-header"><div><span class="module-no">RAMA II / BANG KHUN THIAN</span><h2 id="dialog-title">พระราม 2 · เลือกจุดเริ่มต้น</h2><p>ขับบนถนนหลัก ทางคู่ขนาน และสะพานบางขุนเทียน หรือลงเดินสำรวจย่านเซ็นทรัล</p></div><button class="square-tool" data-act="close" aria-label="ปิดแผนที่">✕</button></div>
    <div class="city-atlas">
      <div class="atlas-map"><svg viewBox="${x} ${y} ${w} ${h}" role="img" aria-label="แผนที่พระราม 2 เซ็นทรัลและบางขุนเทียน แสดงถนนระดับพื้น สะพาน และทางพิเศษแยกระดับ">
        <rect x="${x}" y="${y}" width="${w}" height="${h}" fill="#162b32"/>
        ${(cityMap.areas || []).filter(a => a.kind === "park" || a.kind === "field").map(a => `<path d="${path(a.points)} Z" fill="${a.kind === "park" ? "#365947" : "#223c38"}"/>`).join("")}
        ${waterAreas.map(a => `<path d="${path(a.points)} Z" fill="#315c70"/>`).join("")}
        <g fill="#405357" stroke="#182d34" stroke-width="3">${namedBuildings.map(b => `<path d="${path(outline(b))} Z"/>`).join("")}</g>
        <g fill="none" stroke-linecap="round" stroke-linejoin="round">${roads}</g>
        ${labels}
        ${position ? `<circle cx="${position.x}" cy="${position.z}" r="17" fill="#f68b55" stroke="#fff" stroke-width="5"/>` : ""}
        <g transform="translate(${compassX} ${compassZ})" stroke="#c9dcd9" stroke-width="5"><circle r="120" fill="#162b32cc" stroke="#41616a"/><path d="M0,35 L${northX},${northZ}"/><text x="${northX}" y="${northZ - 20}" fill="#e7f2eb" stroke="none" font-size="62" text-anchor="middle">N</text></g>
        <g transform="translate(${x + 110} ${y + h - 120})" fill="#dce5df"><path d="M0,-15 V0 H500 V-15" fill="none" stroke="#dce5df" stroke-width="6"/><text x="250" y="-25" text-anchor="middle" font-size="56">500 เมตร</text></g>
      </svg><div class="atlas-legend"><span><i></i>คุณ${position ? " · " + levelName(position) : ""}</span><span><i class="legend-bridge"></i>สะพาน</span><span><i class="legend-expressway"></i>ทางพิเศษ</span></div><p class="atlas-note">อิงแนวถนน OpenStreetMap และภาพอ้างอิงอาคาร · ระยะในฉากเป็นเมตร ความสูงและรายละเอียดบางส่วนจำลอง</p><p class="atlas-credit">© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap contributors</a> · <a href="https://www.imaginaryobjects.co/central-rama-ii" target="_blank" rel="noopener noreferrer">ภาพอ้างอิงเซ็นทรัล</a></p></div>
      <div class="atlas-options"><h3>เลือก ${cityMap.districts.length} จุดสำรวจ</h3><div class="district-list">${cityMap.districts.map((d, i) => `<button data-select-district="${d.id}" class="district-option ${d.id === selected.id ? "selected" : ""}" aria-pressed="${d.id === selected.id}"><b>${String(i + 1).padStart(2, "0")}</b><span><strong>${escape(d.name)}</strong><small>${escape(d.subtitle)}</small></span></button>`).join("")}</div></div>
    </div>
    <div class="atmosphere-picker" role="group" aria-label="เลือกบรรยากาศ">${Object.entries(atmospheres).map(([id, a]) => `<button data-atmosphere="${id}" aria-pressed="${id === atmosphere}" class="${id === atmosphere ? "selected" : ""}"><span>${a.time}</span><strong>${a.name}</strong><small>${a.caption}</small></button>`).join("")}</div>
    ${selectedLevel ? '<p class="atlas-note atlas-level-note">จุดเริ่มบนทางพิเศษใช้สำรวจชั้นบน ภายในขอบเขตแมพนี้ไม่มีทางขึ้นลงจากถนนด้านล่าง</p>' : ""}
    <div class="atlas-actions"><button class="text-button" data-mode="free">กลับสนามฝึก</button><div><button class="secondary" data-destination="${selected.id}" ${selectedLevel ? 'disabled title="ใช้ปุ่มเริ่มสำรวจชั้นบน"' : ""}>นำทางไป${escape(selected.name)}</button><button class="primary" data-start-district="${selected.id}">${selectedLevel ? "เริ่มสำรวจที่" : "เริ่มขับที่"}${escape(selected.name)} →</button></div></div>
    ${destination ? `<p class="atlas-note">จุดหมายปัจจุบัน: ${escape(destination.name)}</p>` : ""}`;
}

export function cityLessonContent({ district, atmosphere, walking, destination }) {
  return `<div class="lesson-head"><strong>พระราม 2 / สำรวจย่าน</strong><button class="square-tool" data-act="city-map" aria-label="เลือกจุดเริ่มต้น">↗</button></div>
    <div class="city-intro"><span class="module-no">RAMA II · BANG KHUN THIAN</span><h2>${escape(district.name)}</h2><p>${escape(district.subtitle)}</p><span class="city-time">${atmospheres[atmosphere].time} · ${atmospheres[atmosphere].name}</span></div>
    <div class="city-objective"><small>${walking ? "สำรวจด้วยการเดิน" : "สำรวจจากเบาะคนขับ"}</small><strong>${destination ? "จุดหมาย · " + escape(destination.name) : "ถนนหลัก · คู่ขนาน · สะพานแยกระดับ"}</strong><span id="city-distance">${walking ? "W A S D เดิน · Shift วิ่ง · ลากเพื่อหันมอง" : "ขับชิดซ้าย ใช้ทางคู่ขนานเพื่อเข้าออกซอย"}</span></div>
    <div class="city-help"><p><kbd>F</kbd> ${walking ? "ขึ้นรถเมื่ออยู่ใกล้ประตู" : "ลงรถเมื่อจอดสนิท เข้า P และดึงเบรกมือ"}</p><p><kbd>N</kbd> เลือกจุดเริ่มและบรรยากาศ</p><p>${walking ? "จุดสีส้มบนแผนที่คือตำแหน่งรถของคุณ" : "สะพานข้ามถนนด้านล่าง ทางพิเศษอยู่ชั้นบน"}</p></div>
    <div class="city-panel-actions"><button class="primary" data-act="city-map">เปิดแผนที่พระราม 2 ↗</button><button class="secondary" data-act="interact">${walking ? "กลับขึ้นรถ" : "ลงรถเดิน"} <kbd>F</kbd></button></div>`;
}

export function drawMinimap(canvas, position, car, route = [], walking = false) {
  const ctx = canvas.getContext("2d"), size = 240, range = 245;
  if (canvas.width !== size) canvas.width = canvas.height = size;
  ctx.clearRect(0, 0, size, size); ctx.fillStyle = "#15282f"; ctx.fillRect(0, 0, size, size);
  const scale = size / (range * 2);
  ctx.save(); ctx.translate(size / 2 - position.x * scale, size / 2 - position.z * scale); ctx.scale(scale, scale);
  const near = (x, z, r = 0) => Math.abs(x - position.x) < range + r && Math.abs(z - position.z) < range + r;
  const polygon = (points, color) => {
    if (!points.length) return;
    ctx.beginPath(); points.forEach((v, i) => { const p = xy(v); i ? ctx.lineTo(p.x, p.z) : ctx.moveTo(p.x, p.z); });
    ctx.closePath(); ctx.fillStyle = color; ctx.fill();
  };
  for (const area of cityMap.areas || []) if (area.kind === "park" || area.kind === "water") polygon(area.points, area.kind === "park" ? "#325e48" : "#315c70");
  for (let x = Math.floor((position.x - range - 100) / 160); x <= Math.floor((position.x + range + 100) / 160); x++)
    for (let z = Math.floor((position.z - range - 100) / 160); z <= Math.floor((position.z + range + 100) / 160); z++)
      for (const b of buildingGrid.get(x + ":" + z) || []) if (near(b.x, b.z, Math.max(b.w,b.d))) polygon(outline(b), b.name?.includes("เซ็นทรัล") ? "#648e8a" : "#3c5055");
  const stroke = (points, color, width) => {
    if (!points.length) return;
    ctx.beginPath(); points.forEach((p, i) => i ? ctx.lineTo(p.x, p.z) : ctx.moveTo(p.x, p.z));
    ctx.strokeStyle = color; ctx.lineWidth = width; ctx.lineCap = "round"; ctx.lineJoin = "round"; ctx.stroke();
  };
  for (const r of roadList) {
    ctx.globalAlpha = r.level > 0 && (position.y || 0) < 1 ? .62 : 1;
    if (r.level > 0) { stroke(r.points, "#15282f", Math.max(5, r.width * .6 + 3)); ctx.setLineDash([12, 5]); }
    stroke(r.points, roadColor(r), Math.max(3, r.level > 0 ? r.width * .6 : r.width));
    ctx.setLineDash([]);
  }
  ctx.globalAlpha = 1;
  stroke(route, "#123e3c", 9); stroke(route, "#78ead3", 4.5);
  if (walking) { ctx.fillStyle = "#ff9d5b"; ctx.beginPath(); ctx.arc(car.x, car.z, 6 / scale, 0, Math.PI * 2); ctx.fill(); }
  ctx.translate(position.x, position.z); ctx.rotate(position.yaw);
  ctx.fillStyle = walking ? "#ffffff" : "#ffad79"; ctx.strokeStyle = "#10282d"; ctx.lineWidth = 2 / scale;
  ctx.beginPath(); ctx.moveTo(0, -10 / scale); ctx.lineTo(6 / scale, 7 / scale); ctx.lineTo(0, 3 / scale); ctx.lineTo(-6 / scale, 7 / scale); ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.restore();
  ctx.save(); ctx.translate(23, 29); ctx.rotate(northYaw); ctx.strokeStyle = "#dcebe7"; ctx.lineWidth = 1.8;
  ctx.beginPath(); ctx.moveTo(0, 8); ctx.lineTo(0, -8); ctx.moveTo(-3, -4); ctx.lineTo(0,-9); ctx.lineTo(3,-4); ctx.stroke(); ctx.restore();
  ctx.font = "bold 12px sans-serif"; ctx.fillStyle = "#e2ece7"; ctx.fillText("N", 28, 17);
  ctx.fillStyle = "#11252edb"; ctx.fillRect(0, size - 23, size, 23);
  ctx.font = "11px sans-serif"; ctx.fillStyle = "#d7e6e5"; ctx.fillText(levelName(position), 9, size - 7);
  ctx.strokeStyle = "#d7e6e5"; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(size - 61,size - 9); ctx.lineTo(size - 12,size - 9); ctx.stroke();
  ctx.font = "9px sans-serif"; ctx.fillText("100 ม.", size - 53, size - 13);
}
