import { cityMap } from "./city-map.js";

export const atmospheres = {
  daylight: { name: "กลางวัน", caption: "ท้องฟ้าโปร่ง · มองเห็นไกล", time: "10:30" },
  sunset: { name: "ยามเย็น", caption: "แสงอุ่นเหนือแม่น้ำ", time: "17:45" },
  night: { name: "กลางคืน", caption: "แสงไฟเมืองและร้านค้า", time: "20:30" },
  rain: { name: "ฝนพรำ", caption: "ถนนเปียก · หมอกฝน", time: "15:20" },
};
const escape = value => String(value).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const path = points => points.map((p, i) => `${i ? "L" : "M"}${p.x.toFixed(1)},${p.z.toFixed(1)}`).join(" ");

export function mapContent({ districtId, atmosphere, position, destination }) {
  const bounds = cityMap.bounds;
  const x = bounds.minX - 55, y = bounds.minZ - 55;
  const w = bounds.maxX - bounds.minX + 110, h = bounds.maxZ - bounds.minZ + 110;
  const selected = cityMap.districts.find(d => d.id === districtId) || cityMap.districts[0];
  const roads = cityMap.roads.map(r => `<path d="${path(r.points)}" stroke-width="${r.width}"/>`).join("");
  const labels = cityMap.districts.map((d, i) => `<g class="district-pin ${d.id === selected.id ? "active" : ""}"><circle cx="${d.x}" cy="${d.z}" r="26"/><text x="${d.x}" y="${d.z + 10}" text-anchor="middle">${i + 1}</text><text class="district-map-label" x="${d.x + 39}" y="${d.z + 12}">${escape(d.name)}</text></g>`).join("");
  return `<div class="dialog-header"><div><span class="module-no">BANGKOK / EXPLORE</span><h2 id="dialog-title">เลือกย่าน แล้วออกสำรวจ</h2><p>เมืองเดียว ถนนเชื่อมถึงกัน ขับรถข้ามย่านหรือลงเดินได้</p></div><button class="square-tool" data-act="close" aria-label="ปิดแผนที่">✕</button></div>
    <div class="city-atlas">
      <div class="atlas-map"><svg viewBox="${x} ${y} ${w} ${h}" role="img" aria-label="ผังย่านกรุงเทพฯ จำลอง แม่น้ำเจ้าพระยาและถนนเชื่อมระหว่างย่าน">
        <rect x="${x}" y="${y}" width="${w}" height="${h}" fill="#162b32"/>
        ${cityMap.parks.map(p => `<rect x="${p.x - p.w / 2}" y="${p.z - p.d / 2}" width="${p.w}" height="${p.d}" rx="15" fill="#365947"/>`).join("")}
        <path d="${path(cityMap.river)}" fill="none" stroke="#3b7484" stroke-width="${cityMap.riverWidth}" stroke-linecap="round" stroke-linejoin="round"/>
        <g fill="none" stroke="#849798" stroke-linecap="round" stroke-linejoin="round">${roads}</g>
        ${labels}
        ${position ? `<circle cx="${position.x}" cy="${position.z}" r="17" fill="#f68b55" stroke="#fff" stroke-width="5"/>` : ""}
      </svg><div class="atlas-legend"><span><i></i>ตำแหน่งของคุณ</span><span>↑ ทิศเหนือ</span><span>เจ้าพระยา</span></div><p class="atlas-note">กรุงเทพฯ ฉบับย่อ อิงแนวถนนหลักและตำแหน่งย่าน ปรับระยะทางสำหรับการเล่น</p></div>
      <div class="atlas-options"><h3>จุดเริ่มต้น ${cityMap.districts.length} ย่าน</h3><div class="district-list">${cityMap.districts.map((d, i) => `<button data-select-district="${d.id}" class="district-option ${d.id === selected.id ? "selected" : ""}" aria-pressed="${d.id === selected.id}"><b>${String(i + 1).padStart(2, "0")}</b><span><strong>${escape(d.name)}</strong><small>${escape(d.subtitle)}</small></span></button>`).join("")}</div></div>
    </div>
    <div class="atmosphere-picker" role="group" aria-label="เลือกบรรยากาศ">${Object.entries(atmospheres).map(([id, a]) => `<button data-atmosphere="${id}" aria-pressed="${id === atmosphere}" class="${id === atmosphere ? "selected" : ""}"><span>${a.time}</span><strong>${a.name}</strong><small>${a.caption}</small></button>`).join("")}</div>
    <div class="atlas-actions"><button class="text-button" data-mode="free">กลับสนามฝึก</button><div><button class="secondary" data-destination="${selected.id}">นำทางไป${escape(selected.name)}</button><button class="primary" data-start-district="${selected.id}">เริ่มขับที่${escape(selected.name)} →</button></div></div>
    ${destination ? `<p class="atlas-note">จุดหมายปัจจุบัน: ${escape(destination.name)}</p>` : ""}`;
}

export function cityLessonContent({ district, atmosphere, walking, destination }) {
  return `<div class="lesson-head"><strong>กรุงเทพฯ / สำรวจเมือง</strong><button class="square-tool" data-act="city-map" aria-label="เลือกแผนที่และย่าน">↗</button></div>
    <div class="city-intro"><span class="module-no">BANGKOK CITY</span><h2>${escape(district.name)}</h2><p>${escape(district.subtitle)}</p><span class="city-time">${atmospheres[atmosphere].time} · ${atmospheres[atmosphere].name}</span></div>
    <div class="city-objective"><small>${walking ? "สำรวจด้วยการเดิน" : "สำรวจจากเบาะคนขับ"}</small><strong>${destination ? "จุดหมาย · " + escape(destination.name) : "ถนนทุกย่านเชื่อมถึงกัน"}</strong><span id="city-distance">${walking ? "W A S D เดิน · Shift วิ่ง · ลากเพื่อหันมอง" : "ขับชิดซ้าย ตรวจกระจกก่อนเลี้ยว"}</span></div>
    <div class="city-help"><p><kbd>F</kbd> ${walking ? "ขึ้นรถเมื่ออยู่ใกล้ประตู" : "ลงรถเมื่อจอดสนิท เข้า P และดึงเบรกมือ"}</p><p><kbd>N</kbd> เลือกย่านและบรรยากาศ</p><p>${walking ? "จุดสีส้มบนแผนที่คือตำแหน่งรถของคุณ" : "ลากบนภาพเพื่อหันมอง จับพวงมาลัยเพื่อเลี้ยว"}</p></div>
    <div class="city-panel-actions"><button class="primary" data-act="city-map">เปิดแผนที่เมือง ↗</button><button class="secondary" data-act="interact">${walking ? "กลับขึ้นรถ" : "ลงรถเดิน"} <kbd>F</kbd></button></div>`;
}

export function drawMinimap(canvas, position, car, route = [], walking = false) {
  const ctx = canvas.getContext("2d");
  const size = 240, range = 245;
  if (canvas.width !== size) canvas.width = canvas.height = size;
  ctx.clearRect(0, 0, size, size);
  ctx.fillStyle = "#15282f";
  ctx.fillRect(0, 0, size, size);
  const scale = size / (range * 2);
  ctx.save();
  ctx.translate(size / 2 - position.x * scale, size / 2 - position.z * scale);
  ctx.scale(scale, scale);
  const near = (x, z, r = 0) => Math.abs(x - position.x) < range + r && Math.abs(z - position.z) < range + r;
  for (const p of cityMap.parks) {
    if (!near(p.x, p.z, Math.max(p.w, p.d))) continue;
    ctx.fillStyle = "#325e48";
    ctx.fillRect(p.x - p.w / 2, p.z - p.d / 2, p.w, p.d);
  }
  const stroke = (points, color, width) => {
    if (!points.length) return;
    ctx.beginPath();
    points.forEach((p, i) => i ? ctx.lineTo(p.x, p.z) : ctx.moveTo(p.x, p.z));
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.stroke();
  };
  stroke(cityMap.river, "#356b7d", cityMap.riverWidth);
  for (const r of cityMap.roads) stroke(r.points, r.bridge ? "#c3c1ab" : "#8d9c9c", Math.max(4, r.width));
  stroke(route, "#69d7c4", 6);
  if (walking) {
    ctx.fillStyle = "#ff9d5b";
    ctx.beginPath();ctx.arc(car.x, car.z, 7 / scale, 0, Math.PI * 2);ctx.fill();
  }
  ctx.translate(position.x, position.z);
  ctx.rotate(position.yaw);
  ctx.fillStyle = walking ? "#ffffff" : "#ffad79";
  ctx.strokeStyle = "#10282d";ctx.lineWidth = 2 / scale;
  ctx.beginPath();ctx.moveTo(0, -10 / scale);ctx.lineTo(6 / scale, 7 / scale);ctx.lineTo(0, 3 / scale);ctx.lineTo(-6 / scale, 7 / scale);ctx.closePath();ctx.fill();ctx.stroke();
  ctx.restore();
  ctx.font = "bold 15px sans-serif";ctx.fillStyle = "#d7e6e5";ctx.fillText("N", 12, 23);
}
