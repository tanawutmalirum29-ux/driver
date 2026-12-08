import { assetUrl } from "./assets.js";
import { icon, brand } from "./icons.js";
import { gears, gearNames } from "./vehicle.js";

export const keycap = (key) => "<kbd>" + key + "</kbd>";
const nav = (value, name, label) =>
  '<button class="nav-item" data-nav="' +
  value +
  '" aria-label="' +
  label +
  '">' +
  icon(name, 17) +
  "<span>" +
  label +
  "</span></button>";
export const tool = (act, name, label) =>
  '<button class="square-tool" data-act="' +
  act +
  '" title="' +
  label +
  '" aria-label="' +
  label +
  '">' +
  icon(name, 17) +
  "</button>";
const meter = (id, label) =>
  '<div class="pedal-meter"><span>' +
  label +
  '</span><i><b id="' +
  id +
  '"></b></i></div>';

export function mount() {
  document.querySelector("#app").innerHTML = `
    <header class="masthead"><div class="mast-inner">
      <button class="brand" data-nav="field" aria-label="DriveLab สนามฝึก">${brand}</button>
      <span class="mast-divider"></span>
      <nav aria-label="เมนูหลัก">${nav("field", "wheel", "สนามฝึก")}${nav("map", "pin", "แผนที่เมือง")}${nav("lessons", "book", "บทเรียน")}${nav("guide", "gamepad", "คู่มือควบคุม")}</nav>
      <div class="head-end"><span class="system-state"><i></i><span id="system-status">กำลังโหลด</span></span><span class="end-divider"></span><button id="sound" class="sound-button" data-act="sound" aria-label="เปิดเสียง" title="เปิดเสียง">${icon("muted", 19)}</button></div>
    </div></header>
    <main>
      <div class="page-lead"><div class="title-block"><div class="eyebrow"><b></b> TRAINING GROUND</div><h1>สนามฝึกขับรถ<span class="title-dot">.</span></h1><p>ฝึกขับรถเก๋งเกียร์อัตโนมัติ ผ่านมุมมองคนขับเสมือนจริง</p></div>
        <div class="mode-switch" role="group" aria-label="โหมดการฝึก"><button data-mode="lesson">${icon("book", 16)} ฝึกตามบทเรียน</button><button data-mode="free">${icon("route", 16)} ขับอิสระ</button><button data-mode="city">${icon("pin", 16)} สำรวจพระราม 2</button></div>
      </div>
      <div class="workspace-grid">
        <section class="screen-panel panel" id="screen-panel" aria-label="หน้าจอจำลองการขับรถ">
          <div class="viewport" id="viewport" tabindex="0" aria-label="มุมมองจากเบาะคนขับภายในรถฝึก">
            <div class="scene-poster" id="poster"></div><canvas id="world" aria-hidden="true"></canvas><div id="seat" class="seat"><div id="mirror-hotspots"></div><div id="cabin-controls"></div></div><button id="leave-view" class="leave-view" data-view="front" aria-label="แตะภาพเพื่อกลับมองหน้า" hidden></button><div id="startup-status" class="startup-status" role="status"><div><strong id="startup-title">กำลังเตรียมสนามฝึก</strong><p id="startup-detail">กำลังโหลดภาพและระบบจำลองรถ</p><button id="startup-retry" class="primary small" hidden>ลองโหลดใหม่</button></div></div>
            <div class="view-header"><div class="live-chip"><span class="live-dot"></span><span id="view-name">มุมมองคนขับ</span><span id="look-hint">ลากเพื่อหันมอง</span></div>
              <div class="view-tools"><output id="frame-stats" hidden></output><button class="glass-btn" data-act="performance" id="performance" title="วัด FPS และเวลาเฟรม" aria-label="วัด FPS และเวลาเฟรม" aria-pressed="false">${icon("activity", 16)}</button><button class="glass-btn" data-act="pause" id="screen-pause" title="พักการฝึก" aria-label="พักการฝึก">${icon("pause", 16)}</button><button class="glass-btn" data-act="fullscreen" title="เต็มหน้าจอ" aria-label="เต็มหน้าจอ">${icon("expand", 16)}</button></div>
            </div>
            <div class="view-footer"><button class="mirror-trigger" data-act="mirror">${icon("mirror", 16)}<span>ดูกระจก</span>${keycap("M")}</button><button class="glass-btn cockpit-equip" data-act="equipment" title="อุปกรณ์ในรถ" aria-label="อุปกรณ์ในรถ">${icon("settings", 17)}</button></div>
            <div id="inspect-tools" class="inspect-tools" hidden><button data-view="front">${icon("return", 15)} กลับมองหน้า</button></div>
            <div class="city-hud" id="city-hud" hidden><small>RAMA II / พระราม 2 · บางขุนเทียน</small><strong id="city-location"></strong><span id="city-street"></span></div>
            <button class="city-map-mini" data-act="city-map" id="city-map-mini" aria-label="เปิดแผนที่พระราม 2" hidden><canvas id="city-minimap" width="240" height="240" aria-label="ตำแหน่งบนแผนที่พระราม 2"></canvas><span>พระราม 2 · แผนที่</span></button>
            <div class="city-rain" id="city-rain" hidden></div>
            <span id="walk-car-distance" class="walk-car-distance" hidden></span>
            <button id="explore-action" class="explore-action" data-act="interact" hidden><span>ลงรถเดิน</span><kbd>F</kbd></button>
            <div id="scene-message" class="scene-message" role="status"></div>
            <div id="pause-veil" class="pause-veil" hidden><div>${icon("pause", 25)}<h3>พักการฝึก</h3><button data-act="start" class="primary small">${icon("play", 15)} ฝึกต่อ</button></div></div>
          </div>
          <div class="walk-controls" id="walk-controls" aria-label="การเดินและวิ่ง"><div class="walk-pad"><button data-hold="walk-forward" aria-label="เดินหน้า">↑</button><button data-hold="walk-left" aria-label="เดินซ้าย">←</button><button data-hold="walk-backward" aria-label="เดินถอยหลัง">↓</button><button data-hold="walk-right" aria-label="เดินขวา">→</button></div><p>นิ้วซ้ายเดิน · ลากภาพเพื่อหันมอง<br>เข้าใกล้ประตูเพื่อกลับขึ้นรถ</p><button class="walk-run" data-hold="walk-run" aria-label="วิ่ง">วิ่ง<br>ค้างไว้</button></div>
          <div class="walk-help">W A S D เดิน · Shift วิ่ง · ลากเพื่อหันมอง · F กลับขึ้นรถ</div>
          <div class="telemetry">
            <div class="metric speed-metric"><div class="metric-label">${icon("gauge", 15)} ความเร็ว</div><div class="readout"><output id="speed">0</output><span>km/h</span></div></div>
            <div class="metric"><div class="metric-label">${icon("gear", 14)} ตำแหน่งเกียร์</div><div class="readout gear-readout"><output id="gear">P</output><span id="gear-name">จอด</span></div></div>
            <div class="metric rpm-metric"><div class="metric-label">${icon("activity", 15)} รอบเครื่องยนต์</div><div class="readout"><output id="rpm">0</output><span>rpm</span></div></div>
            <div class="metric pedals-metric"><div class="metric-label">${icon("pedals", 14)} แป้นเหยียบ</div>${meter("gas-fill", "คันเร่ง")}${meter("brake-fill", "เบรก")}</div>
          </div>
          <div class="field-coach" id="field-coach"></div>
          <div class="touch-controls" aria-label="พวงมาลัยและแป้นเหยียบ">
            <div class="wheel-control"><div class="steering-pad" id="steering-pad" role="slider" aria-label="พวงมาลัย จับขอบแล้วลากหมุน" aria-valuemin="-100" aria-valuemax="100" aria-valuenow="0" tabindex="0">
              <div class="steering-rim" id="steering-rim" aria-hidden="true"><i class="spoke spoke-l"></i><i class="spoke spoke-r"></i><i class="spoke spoke-b"></i><i class="wheel-hub"></i><i class="wheel-stripe"></i></div>
            </div><span>จับขอบแล้วหมุน</span></div>
            <div class="drive-pedals"><button data-hold="brake" class="drive-pedal touch-brake" aria-label="เหยียบเบรก"><i aria-hidden="true"></i><b>เบรก</b></button><button data-hold="gas" class="drive-pedal touch-gas" aria-label="เหยียบคันเร่ง"><i aria-hidden="true"></i><b>คันเร่ง</b></button></div>
          </div>
          <div class="touch-gearbar"><div class="touch-gears" aria-label="เลือกตำแหน่งเกียร์">${gears.map((g) => '<button data-act="gear-' + g + '" aria-label="เกียร์ ' + g + " " + gearNames[g] + '">' + g + "</button>").join("")}</div><div class="touch-equipment" role="group" aria-label="อุปกรณ์ควบคุมรถ">
            <button id="touch-engine" class="touch-switch ignition-switch" data-act="engine" aria-pressed="false" aria-label="สตาร์ตเครื่องยนต์">${icon("power", 17)}<span>สตาร์ต</span></button>
            <button id="touch-parking" class="touch-switch" data-act="parking" aria-pressed="true" aria-label="เบรกมือ">${icon("parking", 17)}<span>เบรกมือ</span></button>
            <button id="touch-belt" class="touch-switch" data-act="belt" aria-pressed="false" aria-label="เข็มขัดนิรภัย">${icon("belt", 17)}<span>เข็มขัด</span></button>
            <button id="touch-signal-left" class="touch-switch turn-switch" data-act="signal-left" aria-label="ไฟเลี้ยวซ้าย" aria-pressed="false">${icon("left", 17)}</button>
            <button id="touch-hazards" class="touch-switch hazard-switch" data-act="hazards" aria-label="ไฟฉุกเฉิน" aria-pressed="false">${icon("hazard", 18)}</button>
            <button id="touch-signal-right" class="touch-switch turn-switch" data-act="signal-right" aria-label="ไฟเลี้ยวขวา" aria-pressed="false">${icon("right", 17)}</button>
            </div><button class="brake-latch" id="brake-latch" data-act="brake-lock" aria-pressed="false">${icon("hold", 16)}<span>ค้างเบรก</span></button></div>
        </section>
        <aside class="lesson-panel panel" id="lesson-panel" aria-label="บทเรียนปัจจุบัน"></aside>
        <section class="controls-panel panel" aria-label="แผงควบคุมรถ">
          <div class="section-head"><div><span class="head-icon">${icon("gamepad", 19)}</span><h2>แผงควบคุมรถ</h2></div><button class="text-button" data-nav="guide">คู่มือทั้งหมด ${icon("external", 14)}</button></div>
          <div class="quick-grid">
            <button class="control-tile" data-hold="gas"><kbd>W</kbd><span>คันเร่ง</span></button>
            <button class="control-tile" data-hold="brake"><kbd>S</kbd><span>เบรก</span></button>
            <div class="control-tile steer-tile"><div><button data-hold="left" aria-label="เลี้ยวซ้าย"><kbd>A</kbd></button><button data-hold="right" aria-label="เลี้ยวขวา"><kbd>D</kbd></button></div><span>พวงมาลัย</span></div>
            <button class="control-tile" data-act="gear-next"><kbd>G</kbd><span>เปลี่ยนเกียร์</span></button>
          </div>
          <div class="control-foot"><button class="equipment-button" data-act="equipment">${icon("settings", 15)} อุปกรณ์ในรถ ${icon("next", 13)}</button><div id="car-flags"></div></div>
        </section>
        <section class="vehicle-panel panel" aria-label="รถที่ใช้ฝึก"><div class="section-head"><div><span class="head-icon">${icon("car", 19)}</span><h2>รถที่ใช้ฝึก</h2></div><span class="type-tag">AT</span></div>
          <div class="vehicle-showcase"><div class="vehicle-description"><small>COMPACT</small><strong>SEDAN</strong><span>เก๋ง 4 ประตู</span></div><img src="${assetUrl("sedan.webp")}" width="600" height="305" alt="รถเก๋งสีเงินมองจากด้านหน้าเฉียง"></div>
          <div class="vehicle-specs"><span>${icon("gear", 14)} เกียร์อัตโนมัติ</span><i></i><span>${icon("wheel", 15)} พวงมาลัยขวา</span></div>
        </section>
      </div>
    </main>
    <dialog id="dialog" aria-labelledby="dialog-title"><div class="dialog-inner" id="dialog-inner"></div></dialog>
    <div id="toast" class="toast" role="status"></div>
  `;
}
