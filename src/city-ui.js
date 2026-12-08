import { cityMap, districtAt, nearestRoad } from "./city-map.js";
import { lessons } from "./lessons.js";
import { drawCityBase, footprint, mapColors as colors } from "./city-cartography.js";
import { directionText } from "./city-navigation.js";
import { icon } from "./icons.js";

export const atmospheres = {
  daylight: { name: "กลางวัน", time: "10:30" },
  sunset: { name: "ยามเย็น", time: "17:45" },
  night: { name: "กลางคืน", time: "20:30" },
  rain: { name: "ฝนพรำ", time: "15:20" },
};
const escape = value => String(value).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const path = points => points.map((p, i) => `${i ? "L" : "M"}${p.x.toFixed(1)},${p.z.toFixed(1)}`).join(" ");
export const districtName = id => cityMap.districts.find(d => d.id === id).name;
export const atlasPlaces = {
  district: cityMap.districts,
  lesson: lessons.map((l, i) => ({ ...l.setup, id: l.site.id, name: l.title, lessonIndex: i,
    subtitle: districtName(l.site.districtId) + " · " + l.site.name, districtId: l.site.districtId })),
  landmark: cityMap.landmarks.map(l => {
    const access = nearestRoad(l.x, l.z);
    return { ...l, access: { x: access.x, z: access.z }, subtitle: districtAt(l.x,l.z).name + " · " + access.name };
  }),
};
const layers = { district: "ย่าน", lesson: "จุดฝึก", landmark: "สถานที่สำคัญ" };
const opts = (items, fn) => items.map(fn).join("");
const bounds = cityMap.bounds;
const overview = [bounds.minX-100,bounds.minZ-120,bounds.maxX-bounds.minX+200,bounds.maxZ-bounds.minZ+240];
// Cache the static street and building paths across atlas selections.
let geography;
function atlasBase() {
  return geography ??= `<rect x="-5000" y="-5000" width="10000" height="10000" fill="${colors.ground}"/>
    <path d="${cityMap.buildings.map(b => path(footprint(b))+"Z").join("")}" fill="#293e44"/>
    ${opts(cityMap.parks,p => `<rect x="${p.x-p.w/2}" y="${p.z-p.d/2}" width="${p.w}" height="${p.d}" rx="10" fill="${colors.park}"/>`)}
    <g fill="none" stroke-linecap="round" stroke-linejoin="round">
      <path d="${path(cityMap.river)}" stroke="${colors.water}" stroke-width="${cityMap.riverWidth}"/>
      ${opts(["soi","main"],kind => opts(cityMap.roads.filter(r => r.kind === kind), r =>
        `<path d="${path(r.points)}" stroke="${r.bridge ? colors.bridge : colors[kind]}" stroke-width="${r.width}"/>`))}
      ${opts(cityMap.roads.filter(r => r.rail),r => `<path d="${path(r.points)}" stroke="${colors.rail}" stroke-width="4" stroke-dasharray="14 12"/>`)}
    </g>`;
}
function pin(p, layer, active, scale, completed) {
  const number = layer === "lesson" ? p.lessonIndex + 1 : "";
  const fill = layer === "lesson" ? colors.lesson : layer === "landmark" ? colors.landmark : colors.rail;
  const label = layer === "district" || active;
  // Put the long label on the inside edge when the pin is in eastern Bangkok.
  const left = p.x > 480;
  return `<g class="atlas-pin${active ? " active" : ""}" data-atlas-pin="${p.id}" transform="translate(${p.x} ${p.z}) scale(${scale})">
    <title>${escape(p.name)}</title><circle r="9" fill="transparent"/>
    ${active ? `<circle r="7.8" fill="none" stroke="${fill}" stroke-width="1"/>` : ""}
    <circle r="4.9" stroke="#10252b" stroke-width="1" fill="${fill}"/>
    <text class="pin-num" text-anchor="middle" y="2.2">${layer === "lesson" && completed.has(p.lessonIndex) ? "✓" : number}</text>
    ${label ? `<text class="pin-label" x="${left ? -9 : 9}" y="2.4" text-anchor="${left ? "end" : "start"}">${escape(layer === "lesson" ? districtName(p.districtId) : p.name)}</text>` : ""}
  </g>`;
}

export function mapContent({ layer, selectedId, atmosphere, position, navigation, completed, zoom, inLesson }) {
  const places = atlasPlaces[layer], selected = places.find(p => p.id === selectedId) || places[0];
  const isLesson = layer === "lesson", isDistrict = layer === "district";
  const view = zoom ? [selected.x-600,selected.z-525,1200,1050] : overview;
  const unit = view[2] / 190;
  const activeRoute = navigation.progress?.path || [];
  const selectAttr = isDistrict ? "data-select-district" : "data-select-place";
  return `<div class="dialog-head atlas-head"><div><h2 id="dialog-title">แผนที่กรุงเทพฯ</h2><p>เลือกย่าน จุดฝึก หรือสถานที่ที่อยากไป</p></div><button class="square-tool" data-act="close" aria-label="ปิดแผนที่">${icon("close",17)}</button></div>
    <div class="atlas-tabs" role="group" aria-label="สิ่งที่แสดงบนแผนที่">${opts(Object.entries(layers), ([id,label]) =>
      `<button data-atlas-layer="${id}" aria-pressed="${id === layer}">${label}</button>`)}</div>
    <div class="city-atlas">
      <div class="atlas-map"><div class="atlas-sheet"><svg viewBox="${view.join(" ")}" role="img" aria-label="แผนที่ถนน แม่น้ำเจ้าพระยา และ${layers[layer]}ในกรุงเทพฯ">
        ${atlasBase()}
        ${zoom ? opts(cityMap.parks.filter(p => Math.hypot(p.x-selected.x,p.z-selected.z)<620),
          p => `<text class="park-label" x="${p.x}" y="${p.z}" text-anchor="middle">${escape(p.name)}</text>`) : ""}
        ${activeRoute.length ? `<path d="${path(activeRoute)}" fill="none" stroke="${colors.route}" stroke-width="${unit*1.4}" stroke-linejoin="round"/>` : ""}
        ${opts(places.filter(p=>p!==selected),p=>pin(p,layer,false,unit,completed))}
        ${pin(selected, layer, true, unit, completed)}
        <g pointer-events="none" transform="translate(${position.x} ${position.z}) rotate(${position.yaw*180/Math.PI}) scale(${unit})"><path d="M0 -4.5L3.1 3.4 0 2.3 -3.1 3.4Z" fill="#fdfaf0" stroke="#18353a" stroke-width=".9"/></g>
      </svg><span class="north-arrow">↑ N</span><button class="atlas-zoom" data-act="atlas-zoom" aria-pressed="${zoom}">${zoom ? "ดูทั้งเมือง" : "ขยายบริเวณนี้"}</button></div>
        <div class="atlas-legend"><span><i></i>คุณอยู่ที่นี่</span><span><i class="rail-key"></i>รถไฟฟ้า</span><span><i class="river-key"></i>เจ้าพระยา</span></div>
      </div>
      <div class="atlas-options"><div class="district-list" aria-label="เลือก${layers[layer]}">${opts(places,(p,i) =>
        `<button ${selectAttr}="${p.id}" class="district-option ${p===selected?"selected":""}" aria-pressed="${p===selected}">
          ${isLesson ? `<b>${completed.has(i) ? "✓" : String(i+1).padStart(2,"0")}</b>` : ""}
          <span><strong>${escape(p.name)}</strong><small>${escape(p.subtitle)}</small></span></button>`)}</div></div>
    </div>
    <div class="atlas-weather"><span>บรรยากาศ</span><div class="atmosphere-picker" role="group" aria-label="บรรยากาศในเมือง">${opts(Object.entries(atmospheres),([id,a])=>
      `<button data-atmosphere="${id}" aria-pressed="${id===atmosphere}" class="${id===atmosphere ? "selected" : ""}"><strong>${a.name}</strong><span>${a.time}</span></button>`)}</div></div>
    <div class="atlas-actions"><div class="atlas-choice"><small>${isLesson ? "บทที่ "+(selected.lessonIndex+1)+" · "+districtName(selected.districtId) : layers[layer]}</small><strong>${escape(selected.name)}</strong></div><div>
      <button class="${layer === "landmark" ? "primary" : "secondary"}" data-destination="${selected.id}">${icon("route",15)} ${inLesson ? "ขับอิสระไปที่นี่" : isLesson ? "นำทางไปจุดฝึก" : layer === "landmark" ? "นำทางไปถนนใกล้ที่สุด" : "นำทางไปย่านนี้"}</button>
      ${isLesson ? `<button class="primary" data-start-lesson="${selected.lessonIndex}">เริ่มบทเรียน ${icon("play",14)}</button>`
        : isDistrict ? `<button class="primary" data-start-district="${selected.id}">เริ่มขับที่${escape(selected.name)} ${icon("right",14)}</button>` : ""}
    </div></div>
    ${navigation.destination ? `<div class="atlas-current">กำลังนำทางไป${escape(navigation.destination.name)} <button class="text-button" data-act="clear-route">ยกเลิกเส้นทาง</button></div>` : ""}`;
}

export function cityLessonContent({ district, atmosphere, walking, navigation, nearbyLesson }) {
  const dest = navigation.destination;
  const practice = dest ? (navigation.arrived && dest.lessonIndex != null ? dest : null) : nearbyLesson;
  return `<div class="lesson-head"><strong>ขับอิสระในกรุงเทพฯ</strong><button class="square-tool" data-act="city-map" aria-label="เปิดแผนที่">${icon("pin",16)}</button></div>
    <div class="city-intro"><h2>${escape(district.name)}</h2><p>${escape(district.subtitle)}</p><span class="city-time">${atmospheres[atmosphere].time} · ${atmospheres[atmosphere].name}</span></div>
    <div class="city-objective"><small>${dest ? "จุดหมาย" : walking ? "เดินสำรวจ" : "ออกเดินทาง"}</small><strong>${dest ? escape(dest.name) : walking ? "เดินกลับมาที่ประตูหน้าเพื่อขึ้นรถ" : "เหยียบเบรก เข้าเกียร์ D แล้วปลดเบรกมือ"}</strong>
    <span id="city-distance">${dest ? directionText(navigation) : walking ? "W A S D เดิน · Shift วิ่ง · ลากเพื่อหันมอง" : "เปิดแผนที่เพื่อเลือกเส้นทางหรือบทเรียนในเมือง"}</span>
    ${dest ? '<button class="text-button" data-act="clear-route">ยกเลิกเส้นทาง</button>' : ""}</div>
    <div class="city-panel-actions">${practice ? `<button class="primary" data-start-lesson="${practice.lessonIndex}">${icon("book",15)} ฝึกที่นี่ · ${escape(practice.name)}</button>` : ""}
      <button class="secondary" data-act="city-map">เปิดแผนที่เมือง <kbd>N</kbd></button>
      <button class="secondary" data-act="interact">${walking ? "กลับขึ้นรถ" : "ลงรถเดิน"} <kbd>F</kbd></button></div>`;
}

export function drawMinimap(canvas, position, car, route, walking, goal, exploring) {
  const ctx = canvas.getContext("2d"), size = canvas.width;
  const range = goal ? 88 : 220, scale = size/(range*2);
  ctx.fillStyle=colors.ground; ctx.fillRect(0,0,size,size);
  ctx.save(); ctx.translate(size/2,size/2); ctx.scale(scale,scale); ctx.translate(-position.x,-position.z);
  drawCityBase(ctx);
  if (route.length) {
    ctx.beginPath(); route.forEach((p,i)=>i ? ctx.lineTo(p.x,p.z):ctx.moveTo(p.x,p.z));
    ctx.lineJoin=ctx.lineCap="round"; ctx.lineWidth=4/scale; ctx.strokeStyle=colors.route; ctx.stroke();
  }
  if (exploring) {
    ctx.fillStyle = colors.lesson;
    for (const p of atlasPlaces.lesson) {
      if (Math.abs(p.x-position.x)>range || Math.abs(p.z-position.z)>range) continue;
      ctx.beginPath();
      ctx.arc(p.x,p.z,5/scale,0,Math.PI*2); ctx.fill();
    }
  }
  if (goal) {
    ctx.save();ctx.translate(goal.x,goal.z);ctx.rotate(goal.yaw);
    ctx.fillStyle="#ffac68b0";ctx.strokeStyle="#ffcb86";ctx.lineWidth=2/scale;
    ctx.fillRect(-goal.w/2,-goal.d/2,goal.w,goal.d);ctx.strokeRect(-goal.w/2,-goal.d/2,goal.w,goal.d);ctx.restore();
  }
  if(walking) {
    ctx.fillStyle=colors.player;ctx.beginPath();ctx.arc(car.x,car.z,6/scale,0,Math.PI*2);ctx.fill();
  }
  ctx.translate(position.x,position.z);ctx.rotate(position.yaw);ctx.scale(1/scale,1/scale);
  ctx.fillStyle=walking ? "#fff" : colors.player;ctx.strokeStyle="#10282d";ctx.lineWidth=2;
  ctx.beginPath();ctx.moveTo(0,-12);ctx.lineTo(7,8);ctx.lineTo(0,4);ctx.lineTo(-7,8);ctx.closePath();ctx.fill();ctx.stroke();ctx.restore();
  ctx.font="bold 16px sans-serif";ctx.fillStyle="#e4efeb";ctx.fillText("N",10,23);
}
