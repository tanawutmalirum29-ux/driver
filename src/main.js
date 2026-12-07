import "./style.css";
import "./touch.css";
import { LoadingManager } from "three";
import { icon } from "./icons.js";
import { mount, keycap, tool } from "./ui.js";
import { Vehicle, gears, gearNames } from "./vehicle.js";
import { Training, lessons } from "./lessons.js";
import { targets } from "./course.js";
import { createWorld, glass, cabinTop, cabinHeight } from "./world.js";
import { createCockpit, viewNames, mirrorViews } from "./cockpit.js";
import { CarAudio } from "./audio.js";

const touchLayout = matchMedia("(any-pointer: coarse), (max-width: 740px)");
document.documentElement.classList.toggle("touch-layout", touchLayout.matches);
mount();
const $ = (selector) => document.querySelector(selector);
const $$ = (selector) => Array.from(document.querySelectorAll(selector));
const viewport = $("#viewport"),
  dialog = $("#dialog"),
  panel = $("#screen-panel");
let saved = {};
try {
  saved = JSON.parse(localStorage.getItem("drivelab.v1") || "{}") || {};
} catch {
  /* Storage is optional. */
}
const completed = new Set(
  (Array.isArray(saved.completed) ? saved.completed : []).filter(
    (i) => Number.isInteger(i) && lessons[i],
  ),
);
let index =
  Number.isInteger(saved.lesson) && lessons[saved.lesson] ? saved.lesson : 0;
let mode = "lesson",
  phase = "ready",
  view = "front",
  modal = "",
  guideTab = "keys",
  coachExpanded = false;
let car,
  training,
  world,
  cabin,
  ready = false,
  dirty = true,
  brakeLock = false,
  soundOn = false;
let sceneTimer,
  toastTimer,
  feedbackTimer,
  lastAdvice = -9,
  lessonKey = "",
  flagKey = "",
  poseKey = "",
  cabinKey = "";
let lastUI = 0,
  lastSound = 0,
  sessionTime = 0;
const pressed = new Set(),
  pointers = new Map(),
  touchActions = new Map();
const handledTouches = [];
let steeringPointer = null;
let touchSteering = 0;
const wheelPad = $("#steering-pad");
const wheelRim = $("#steering-rim");
const audio = new CarAudio();
const n2 = (n) => String(n).padStart(2, "0");
const statusText = {
  ready: "ระบบพร้อม",
  running: "กำลังฝึกขับ",
  paused: "พักการฝึก",
  complete: "จบบทเรียน",
  retry: "ทบทวนบทเรียน",
};
function persist() {
  try {
    localStorage.setItem(
      "drivelab.v1",
      JSON.stringify({ completed: [...completed], lesson: index }),
    );
  } catch {
    /* Private mode can disable storage. */
  }
}
function inputs() {
  const has = (action, ...keys) =>
    keys.some((key) => pressed.has(key)) ||
    [...pointers.values()].includes(action);
  return {
    steering: steeringPointer === null ? undefined : touchSteering,
    gas: has("gas", "KeyW", "ArrowUp"),
    brake: brakeLock || has("brake", "KeyS", "ArrowDown", "Space"),
    left: has("left", "KeyA", "ArrowLeft"),
    right: has("right", "KeyD", "ArrowRight"),
  };
}
function clearInputs() {
  const captured = [...pointers.keys(), ...touchActions.keys()];
  if (steeringPointer !== null) captured.push(steeringPointer);
  pressed.clear();
  pointers.clear();
  touchActions.clear();
  steeringPointer = null;
  touchSteering = 0;
  for (const id of captured) {
    try { if (panel.hasPointerCapture?.(id)) panel.releasePointerCapture(id); } catch {}
  }
  $$("[data-hold].pressed").forEach((el) => el.classList.remove("pressed"));
}
function holdDriveBrake() {
  if (car && ["D", "R"].includes(car.gear) && !car.parking) brakeLock = true;
}
function message(text, global = false) {
  if (!text) return;
  if (dialog.open) {
    const line = $("#dialog-feedback");
    if (line) {
      line.textContent = text;
      clearTimeout(feedbackTimer);
      feedbackTimer = setTimeout(() => {
        if (line.isConnected) line.textContent = "";
      }, 4000);
      return;
    }
  }
  const el = global ? $("#toast") : $("#scene-message");
  el.textContent = text;
  el.classList.add("show");
  if (global) {
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove("show"), 3200);
  } else {
    clearTimeout(sceneTimer);
    sceneTimer = setTimeout(() => el.classList.remove("show"), 3200);
  }
}
function resetSession(newMode = mode, newIndex = index) {
  clearInputs();
  brakeLock = false;
  index = newIndex;
  mode = newMode;
  phase = "ready";
  coachExpanded = false;
  sessionTime = 0;
  lastAdvice = -9;
  car = new Vehicle(
    mode === "lesson" ? lessons[index].setup : { belt: true, engine: true },
  );
  training = new Training(index);
  view = "front";
  dirty = true;
  lessonKey = "";
  poseKey = "";
  cabinKey = "";
  world?.setTarget(mode === "lesson" ? lessons[index].target : null);
  world?.setTraffic(mode === "lesson" ? training.traffic : null);
  $("#scene-message").classList.remove("show");
  updateView();
  updateUI(true);
  persist();
}
function setView(next) {
  if (!Object.hasOwn(viewNames, next)) return;
  view = next;
  dirty = true;
  if (ready) {
    const time = performance.now() / 1000;
    world.render(car, view, time, true);
    cabin.draw(car, view, time);
    if (phase === "running" && mode === "lesson") training.observe(view, car);
  }
  updateView();
  updateUI(true);
}
function updateView() {
  $("#view-name").textContent = viewNames[view];
  viewport.classList.toggle("inspecting", view !== "front");
  $("#mirror-hotspots").hidden = view !== "front";
  const bar = $("#inspect-tools");
  bar.hidden = view === "front";
  if (view !== "front")
    bar.innerHTML = [
      ["left", "กระจกซ้าย"],
      ["rear", "กระจกหลัง"],
      ["right", "กระจกขวา"],
      ["front", "กลับมองหน้า"],
    ]
      .map(
        ([v, name]) =>
          '<button data-view="' +
          v +
          '" class="' +
          (v === view ? "active" : "") +
          '">' +
          name +
          "</button>",
      )
      .join("");
}
function cycleMirror() {
  setView(mirrorViews[(mirrorViews.indexOf(view) + 1) % mirrorViews.length]);
}
function begin() {
  if (!ready) return;
  if (phase === "complete") {
    resetSession(mode, Math.min(index + 1, lessons.length - 1));
  }
  if (phase === "ready" && car.gear === "D" && !car.parking) brakeLock = true;
  phase = "running";
  dirty = true;
  updateUI(true);
  if (
    !dialog.open &&
    matchMedia("(max-width:740px)").matches &&
    panel.getBoundingClientRect().top < 0
  )
    panel.scrollIntoView({ block: "start" });
}
function pause() {
  if (phase === "running") {
    phase = "paused";
    clearInputs();
    holdDriveBrake();
    audio.update(car, false);
    updateUI(true);
  } else if (phase === "paused") begin();
}
function canOperate() {
  if (!ready) {
    message("กำลังเตรียมสนามฝึก");
    return false;
  }
  if (phase === "ready") begin();
  if (phase === "paused") {
    message("กดฝึกต่อก่อนควบคุมรถ");
    return false;
  }
  if (phase === "retry") {
    message("กดฝึกอีกครั้งเพื่อกลับไปยังจุดเริ่ม");
    return false;
  }
  if (phase === "complete") {
    message("เลือกบทเรียนถัดไป หรือเริ่มฝึกบทนี้อีกครั้ง");
    return false;
  }
  return true;
}
function operate(action) {
  if (!canOperate()) return;
  const braking = inputs().brake;
  let warning;
  if (action === "belt") warning = car.seatbelt();
  if (action === "engine") {
    if (!car.engine && mode === "lesson" && index === 0 && training.step < 3)
      warning = "ทำขั้นตอนเตรียมรถตามลำดับ แล้วเหยียบเบรกค้างก่อนสตาร์ต";
    else warning = car.ignition(braking);
  }
  if (action === "parking") warning = car.handbrake(braking);
  if (action === "brake-lock") {
    brakeLock = !brakeLock;
    if (brakeLock)
      message("เหยียบเบรกค้างอยู่ · แตะค้างเบรกอีกครั้งเพื่อปล่อย");
  }
  if (action.startsWith("gear-")) {
    const gear =
      action === "gear-next"
        ? gears[(gears.indexOf(car.gear) + 1) % 4]
        : action.slice(5);
    if (
      gear === "P" &&
      mode === "lesson" &&
      index === 4 &&
      training.step === 3 &&
      !car.parking
    )
      warning = "เหยียบเบรกเท้าค้างและดึงเบรกมือก่อนเลือก P";
    else warning = car.shift(gear, braking);
  }
  if (action.startsWith("signal-")) {
    const sign = action.slice(7);
    car.signal = car.signal === sign ? "" : sign;
    if (car.signal) audio.beep(650, 0.04, 0.018);
  }
  if (warning) message(warning);
  else if (action.startsWith("gear-"))
    message("เกียร์ " + car.gear + " · " + gearNames[car.gear]);
  dirty = true;
  updateUI(true);
  if (modal === "equipment") refreshEquipment();
}

const actionButton = (label, act, ico = "right", hold = false) =>
  '<button class="primary" ' +
  (hold ? "data-hold" : "data-act") +
  '="' +
  act +
  '">' +
  icon(ico, 15) +
  label +
  "</button>";
function scanAction(wanted) {
  const next = wanted.find((v) => !training.seen.has(v));
  if (!next) return ["กลับมองทางข้างหน้า", "view-front", "eye"];
  return [viewNames[next], "view-" + next, "mirror"];
}
function currentAction() {
  const s = training.step,
    braking = inputs().brake;
  if (index === 0) {
    if (s === 0) return ["คาดเข็มขัดนิรภัย", "belt", "belt"];
    if (s === 1) return scanAction(["rear", "left", "right"]);
    if (s === 2) return ["เหยียบเบรกค้าง", "brake-lock", "hold"];
    return braking
      ? ["สตาร์ตเครื่องยนต์", "engine", "power"]
      : ["ค้างเบรกก่อนสตาร์ต", "brake-lock", "hold"];
  }
  if (index === 1) {
    if (s === 0)
      return braking
        ? ["เข้าเกียร์ D", "gear-D", "gear"]
        : ["เหยียบเบรกค้าง", "brake-lock", "hold"];
    if (s === 1)
      return braking
        ? ["ปลดเบรกมือ", "parking", "parking"]
        : ["เหยียบเบรกค้าง", "brake-lock", "hold"];
    if (s === 2)
      return brakeLock
        ? ["ปล่อยเบรกเท้า", "brake-lock", "hold"]
        : ["กดคันเร่งค้าง", "gas", "up", true];
    return ["กดเบรกเพื่อหยุดรถ", "brake", "down", true];
  }
  if (index === 2) {
    if (s === 0) return scanAction(["rear", "left", "shoulder-left"]);
    if (s === 1) return ["เปิดไฟเลี้ยวซ้าย", "signal-left", "left"];
    if (s === 2)
      return brakeLock
        ? ["ปล่อยเบรกเท้า", "brake-lock", "hold"]
        : ["กดค้างเพื่อเลี้ยวซ้าย", "left", "turn", true];
    return car.signal
      ? ["ปิดไฟเลี้ยว", "signal-left", "left"]
      : ["กดเบรกเพื่อหยุดรถ", "brake", "down", true];
  }
  if (index === 3) {
    if (s === 0 || s === 3)
      return brakeLock
        ? ["ปล่อยเบรกเท้า", "brake-lock", "hold"]
        : ["กดคันเร่งค้าง", "gas", "up", true];
    if (s === 1)
      return brakeLock
        ? ["ปล่อยเบรกเท้า", "brake-lock", "hold"]
        : ["เหยียบเบรกค้าง", "brake-lock", "hold"];
    if (!training.crossClear)
      return [
        "ดูรถที่กำลังผ่าน",
        "view-shoulder-" + (training.traffic.x < car.x ? "left" : "right"),
        "eye",
      ];
    return scanAction(["shoulder-left", "shoulder-right"]);
  }
  if (s === 0)
    return scanAction([
      "rear",
      "left",
      "right",
      "shoulder-left",
      "shoulder-right",
    ]);
  if (s === 1) {
    if (!braking) return ["เหยียบเบรกค้าง", "brake-lock", "hold"];
    return car.gear !== "R"
      ? ["เข้าเกียร์ R", "gear-R", "gear"]
      : ["ปลดเบรกมือ", "parking", "parking"];
  }
  if (s === 2) {
    if (!training.reverseScan) return ["ดูกระจกมองหลัง", "view-rear", "mirror"];
    return brakeLock
      ? ["ปล่อยเบรกให้รถคืบ", "brake-lock", "hold"]
      : ["เหยียบเบรกค้าง", "brake-lock", "hold"];
  }
  if (!braking) return ["เหยียบเบรกค้าง", "brake-lock", "hold"];
  if (!car.parking) return ["ดึงเบรกมือ", "parking", "parking"];
  return ["เข้าเกียร์ P", "gear-P", "gear"];
}
function freeTouchAction() {
  if (car.gear === "P" && !inputs().brake)
    return ["เหยียบเบรกค้าง", "brake-lock", "hold"];
  if (car.gear === "P") return ["เข้าเกียร์ D", "gear-D", "gear"];
  if (car.parking && !inputs().brake)
    return ["เหยียบเบรกค้าง", "brake-lock", "hold"];
  if (car.parking) return ["ปลดเบรกมือ", "parking", "parking"];
  if (brakeLock) return ["ปล่อยเบรกเท้า", "brake-lock", "hold"];
  return ["อุปกรณ์ในรถ", "equipment", "settings"];
}
function renderLesson() {
  const lesson = lessons[index],
    s = training.step,
    isLesson = mode === "lesson";
  const head =
    '<div class="lesson-head"><div><span class="head-icon">' +
    icon(isLesson ? "book" : "route", 18) +
    "</span><strong>" +
    (isLesson ? "บทเรียนปัจจุบัน" : "การขับอิสระ") +
    '</strong></div><button class="square-tool" data-nav="lessons" title="เลือกบทเรียน" aria-label="เลือกบทเรียน">' +
    icon("layers", 15) +
    "</button></div>";
  let content = "";
  if (isLesson) {
    const steps = lesson.steps
      .map((item, i) => {
        const cls = i < s ? "done" : i === s ? "active" : "";
        return (
          '<li class="step-row ' +
          cls +
          '" ' +
          (i === s ? 'aria-current="step"' : "") +
          '><span class="step-num">' +
          (i < s ? icon("check", 13) : n2(i + 1)) +
          '</span><span class="step-text">' +
          item.title +
          "</span>" +
          keycap(item.keys) +
          "</li>"
        );
      })
      .join("");
    content =
      '<div class="lesson-intro"><div class="lesson-meta"><span class="module-no">LESSON ' +
      n2(index + 1) +
      " / " +
      n2(lessons.length) +
      '</span><span class="duration">' +
      icon("clock", 12) +
      " " +
      lesson.minutes +
      " นาที</span></div><h2>" +
      lesson.title +
      "</h2><p>" +
      lesson.intro +
      '</p></div><div class="progress-line"><span>ความคืบหน้า</span><span><b>' +
      s +
      " / " +
      lesson.steps.length +
      '</b> ขั้นตอน</span></div><div class="track"><i style="width:' +
      (s / lesson.steps.length) * 100 +
      '%"></i></div><ol class="steps">' +
      steps +
      "</ol>";
    if (phase === "ready") {
      const tips = [
        "ใช้เท้าขวาสลับระหว่างเบรกและคันเร่ง วางเท้าซ้ายบนที่พักเท้า",
        "เมื่อปล่อยเบรกในเกียร์ D รถจะค่อย ๆ คืบ แม้ยังไม่แตะคันเร่ง",
        "เริ่มโดยเหยียบเบรกค้างอยู่ ตรวจกระจกและจุดอับก่อนปล่อยเบรก",
        "เริ่มโดยเหยียบเบรกค้างอยู่ เว้นระยะให้หน้ารถหยุดก่อนเส้นสีขาว",
        "ใช้เบรกเท้าควบคุมความเร็วขณะถอย และมองรอบรถเป็นระยะ",
      ];
      content +=
        '<div class="driver-tip"><span>' +
        icon("wheel", 14) +
        " คำแนะนำครูฝึก</span><p>" +
        tips[index] +
        "</p></div>";
    }
    if (phase === "running")
      content +=
        '<p class="coach-copy" aria-live="polite">' +
        lesson.steps[s].tip +
        '<span id="goal-distance" data-goal-distance></span></p>';
    if (phase === "retry")
      content +=
        '<div class="coach-copy" role="alert">' + training.violation + "</div>";
    if (phase === "complete")
      content +=
        '<div class="complete-block" role="status">' +
        icon("checks", 20) +
        " ผ่านครบทุกขั้นตอนแล้ว</div>";
  } else {
    content =
      '<div class="free-info"><span class="module-no">FREE DRIVE</span><h2>ขับอิสระในสนามฝึก</h2><p>ฝึกการบังคับรถด้วยตัวเอง รถพร้อมในเกียร์ P เหยียบเบรก เข้าเกียร์ D แล้วปลดเบรกมือก่อนออกตัว</p></div><div class="free-grid"><div>' +
      icon("pin", 16) +
      " สนามปิด · ขับชิดซ้าย</div><div>" +
      icon("gauge", 16) +
      " จำกัดความเร็ว 20 กม./ชม.</div><div>" +
      icon("mirror", 16) +
      " ตรวจรอบรถได้ทั้ง 3 กระจก</div></div>";
  }
  let buttons = "";
  if (phase === "ready") {
    buttons =
      '<button class="primary" data-act="start" ' +
      (!ready ? "disabled" : "") +
      ">" +
      icon("play", 15) +
      " " +
      (isLesson ? "เริ่มบทเรียน" : "เริ่มขับอิสระ") +
      '<span class="go-arrow">' +
      icon("right", 15) +
      "</span></button>";
  } else if (phase === "retry") {
    buttons = actionButton("ฝึกอีกครั้ง", "reset", "reset");
  } else if (phase === "paused") {
    buttons =
      actionButton("ฝึกต่อ", "start", "play") +
      tool("reset", "reset", "เริ่มใหม่");
  } else if (phase === "complete") {
    buttons =
      actionButton(
        index === lessons.length - 1 ? "เลือกบทเรียน" : "บทเรียนถัดไป",
        index === lessons.length - 1 ? "catalog" : "next",
        "right",
      ) + tool("reset", "reset", "ฝึกบทนี้อีกครั้ง");
  } else {
    buttons = isLesson
      ? actionButton(...currentAction())
      : touchLayout.matches
        ? actionButton(...freeTouchAction())
        : actionButton("อุปกรณ์ในรถ", "equipment", "settings");
    buttons += tool("reset", "reset", "เริ่มการฝึกใหม่");
  }
  $("#lesson-panel").innerHTML =
    head + content + '<div class="lesson-bottom">' + buttons + "</div>";
  const objective = isLesson
    ? phase === "complete"
      ? "ผ่านบทเรียนแล้ว"
      : phase === "running"
        ? lesson.steps[s].title
        : lesson.title
    : "ขับอิสระในสนามฝึก";
  const hint =
    phase === "retry"
      ? training.violation
      : isLesson
        ? phase === "running"
          ? lesson.steps[s].tip
          : phase === "ready"
            ? lesson.intro
            : ""
        : car.gear === "P" || car.parking
          ? "ค้างเบรก เลือก D แล้วปลดเบรกมือก่อนออกตัว"
          : "ลากพวงมาลัยด้วยนิ้วซ้าย กดคันเร่งหรือเบรกด้วยนิ้วขวา";
  const progress = isLesson
    ? "บทที่ " +
      (index + 1) +
      " / " +
      lessons.length +
      (phase === "running"
        ? " · ขั้น " + (s + 1) + " / " + lesson.steps.length
        : "")
    : "โหมดขับอิสระ";
  $("#field-coach").innerHTML =
    '<div class="field-copy"><small>' +
    progress +
    "</small><b>" +
    objective +
    "</b>" +
    (hint ? '<p class="touch-hint" id="coach-detail"' + (coachExpanded ? "" : " hidden") + '>' + hint + "</p>" : "") +
    (phase === "running" && isLesson && lesson.target
      ? '<span class="field-distance" data-goal-distance></span>'
      : "") +
    '</div><div class="field-actions">' +
    buttons +
    (hint ? '<button class="square-tool coach-detail-button" data-act="coach-details" aria-label="รายละเอียดบทเรียน" aria-controls="coach-detail" aria-expanded="' + coachExpanded + '">' + icon("help", 17) + "</button>" : "") +
    "</div>";
  $("#field-coach").classList.toggle("coach-expanded", coachExpanded);
}
function updateUI(force = false) {
  const i = inputs();
  const signature = [
    index,
    mode,
    phase,
    ready,
    training.step,
    training.seen.size,
    training.reverseScan,
    training.crossClear,
    training.traffic?.x < car.x,
    view,
    car.gear,
    car.parking,
    !!car.signal,
    brakeLock,
    i.brake,
  ].join("|");
  if (signature !== lessonKey || force) {
    lessonKey = signature;
    renderLesson();
  }
  $("#speed").textContent = Math.round(car.kmh);
  $("#gear").textContent = car.gear;
  $("#gear-name").textContent = gearNames[car.gear];
  $("#rpm").textContent = (Math.round(car.rpm / 50) * 50).toLocaleString(
    "en-US",
  );
  $("#gas-fill").style.width = car.gas * 100 + "%";
  $("#brake-fill").style.width = car.brake * 100 + "%";
  const flags = [car.parking, car.engine, car.belt].join();
  if (flags !== flagKey || force) {
    flagKey = flags;
    $("#car-flags").innerHTML =
      '<span class="car-flag ' +
      (car.parking ? "alert" : "") +
      '">' +
      icon("parking", 14) +
      (car.parking ? "เบรกมือทำงาน" : "ปลดเบรกมือ") +
      '</span><span class="car-flag ' +
      (car.engine ? "on" : "") +
      '">' +
      icon("motor", 15) +
      (car.engine ? "ติดเครื่อง" : "ดับเครื่อง") +
      "</span>";
  }
  const target = mode === "lesson" && targets[lessons[index].target];
  if (target && phase === "running") {
    const status =
      index === 3 && training.step === 2
        ? training.crossClear
          ? "ทางว่างแล้ว"
          : "รถกำลังผ่าน"
        : "ห่างเป้าหมาย " +
          Math.round(Math.hypot(car.x - target.x, car.z - target.z)) +
          " ม.";
    $$("[data-goal-distance]").forEach((el) => {
      el.textContent = status;
    });
  }
  if (touchLayout.matches) {
    const steering = Math.round((car.steer / 0.57) * 100);
    wheelRim.style.transform = "rotate(" + steering * 1.15 + "deg)";
    wheelPad.setAttribute("aria-valuenow", String(steering));
    $$(".touch-gears button").forEach((button) =>
      button.setAttribute(
        "aria-pressed",
        String(button.dataset.act === "gear-" + car.gear),
      ),
    );
    const latch = $("#brake-latch");
    latch.setAttribute("aria-pressed", String(brakeLock));
    latch.querySelector("span").textContent = brakeLock
      ? "ปล่อยเบรก"
      : "ค้างเบรก";
    const engine = $("#touch-engine");
    engine.setAttribute("aria-pressed", String(car.engine));
    engine.setAttribute("aria-label", car.engine ? "ดับเครื่องยนต์" : "สตาร์ตเครื่องยนต์");
    engine.querySelector("span").textContent = car.engine ? "ดับเครื่อง" : "สตาร์ต";
    $("#touch-parking").setAttribute("aria-pressed", String(car.parking));
    $("#touch-belt").setAttribute("aria-pressed", String(car.belt));
    $("#touch-signal-left").setAttribute("aria-pressed", String(car.signal === "left"));
    $("#touch-signal-right").setAttribute("aria-pressed", String(car.signal === "right"));
  }
  $("#system-status").textContent = ready ? statusText[phase] : "กำลังโหลด";
  $("#screen-pause").hidden = phase !== "running";
  $("#pause-veil").hidden = phase !== "paused";
  document.documentElement.classList.toggle("driving", phase === "running");
  panel.classList.toggle(
    "session-active",
    phase === "running" || phase === "paused",
  );
  $$(".nav-item").forEach((el) => {
    const selected =
      el.dataset.nav ===
      (modal === "lessons" || modal === "guide" ? modal : "field");
    el.classList.toggle("selected", selected);
    if (selected) el.setAttribute("aria-current", "page");
    else el.removeAttribute("aria-current");
  });
  $$(".mode-switch button").forEach((el) => {
    const selected = el.dataset.mode === mode;
    el.classList.toggle("selected", selected);
    el.setAttribute("aria-pressed", String(selected));
  });
  $$("[data-hold]").forEach((el) =>
    el.classList.toggle("pressed", !!i[el.dataset.hold] && phase === "running"),
  );
}

const instructions = {
  keys: [
    ["เร่งความเร็ว", "W / ↑"],
    ["เบรกเท้า", "S / ↓"],
    ["เลี้ยวซ้าย / ขวา", "A / D"],
    ["เลือก P / R / N / D", "1 / 2 / 3 / 4"],
    ["เลื่อนตำแหน่งเกียร์", "G"],
    ["เข็มขัดนิรภัย", "B"],
    ["สตาร์ต / ดับเครื่อง", "E"],
    ["เบรกมือ", "H"],
    ["สลับกระจก 3 บาน", "M"],
    ["หันมองซ้าย / ขวา", "J / L"],
    ["กลับมองข้างหน้า", "K"],
    ["ไฟเลี้ยวซ้าย / ขวา", "Z / X"],
    ["พัก / ฝึกต่อ", "Esc"],
  ],
  pedals: [
    [
      "เท้าขวาควบคุมสองแป้น",
      "รถเกียร์อัตโนมัติใช้เท้าขวาสลับระหว่างแป้นเบรกด้านซ้ายและคันเร่งด้านขวา วางเท้าซ้ายบนที่พักเท้า ถอนคันเร่งก่อนย้ายเท้าไปเบรก",
    ],
    [
      "P · จอดรถ",
      "หยุดรถสนิทและเหยียบเบรกเท้าค้าง ดึงเบรกมือ เข้าเกียร์ P แล้วค่อยปล่อยเบรกเท้า",
    ],
    [
      "R · ถอยหลัง",
      "หยุดรถก่อนเลือก R ตรวจด้านหลัง กระจกข้าง และจุดอับรอบคัน จากนั้นค่อย ๆ ผ่อนเบรกเพื่อให้รถถอย",
    ],
    [
      "N · เกียร์ว่าง",
      "เครื่องยนต์ไม่ส่งกำลังขับไปยังล้อ รถยังเคลื่อนได้ ใช้เบรกเท้าควบคุมรถ และใช้เบรกมือเมื่อจอด",
    ],
    [
      "D · เดินหน้า",
      "เหยียบเบรกก่อนเข้า D ปลดเบรกมือเมื่อพร้อม ตรวจทาง แล้วค่อยปล่อยเบรก รถจะคืบได้แม้ยังไม่แตะคันเร่ง",
    ],
    [
      "ค้างเบรกบนหน้าจอ",
      "เมื่อใช้เมาส์หรือจอสัมผัส แตะ “ค้างเบรกเท้า” ในอุปกรณ์ในรถ เพื่อคงแรงเหยียบระหว่างเลือกเกียร์ แตะอีกครั้งเพื่อปล่อย",
    ],
  ],
  mirrors: [
    [
      "กระจกมองหลัง",
      "มองรถและทางที่อยู่ตรงด้านหลัง แตะที่กระจกในห้องโดยสารเพื่อขยายภาพ",
    ],
    [
      "กระจกข้างซ้ายและขวา",
      "ดูพื้นที่ด้านข้างค่อนไปทางหลัง ภาพเปลี่ยนตามตำแหน่งและทิศทางจริงของรถ แตะปุ่มดูกระจกเพื่อสลับภาพทั้งสามบาน",
    ],
    [
      "ตรวจจุดอับสายตา",
      "กระจกมีบริเวณที่มองไม่เห็น หันมองข้างก่อนเลี้ยวหรือเคลื่อนรถออกด้านข้าง แล้วกลับมองเส้นทาง ตำแหน่งมองซ้ายและขวาเลือกได้จากอุปกรณ์ในรถ",
    ],
  ],
};
function dialogHeader(eyebrow, title, description = "") {
  return (
    '<div class="dialog-head"><div><div class="eyebrow"><b></b>' +
    eyebrow +
    '</div><h2 id="dialog-title">' +
    title +
    "</h2>" +
    (description ? "<p>" + description + "</p>" : "") +
    "</div>" +
    tool("close", "close", "ปิดหน้าต่าง") +
    "</div>"
  );
}
function catalogContent() {
  return (
    dialogHeader(
      "TRAINING PROGRAM",
      "บทเรียนการขับขี่",
      "เลือกทักษะที่ต้องการฝึก · ผ่านแล้ว " +
        completed.size +
        " จาก " +
        lessons.length +
        " บท",
    ) +
    '<div class="lesson-menu">' +
    lessons
      .map(
        (l, i) =>
          '<button class="lesson-option ' +
          (mode === "lesson" && i === index ? "current" : "") +
          '" data-lesson="' +
          i +
          '"><i>' +
          n2(i + 1) +
          "</i><div><b>" +
          l.title +
          "</b><small>" +
          l.steps.length +
          " ขั้นตอน · " +
          l.minutes +
          " นาที</small></div>" +
          (completed.has(i)
            ? '<span class="finished">' + icon("checks", 20) + "</span>"
            : icon("next", 16)) +
          "</button>",
      )
      .join("") +
    "</div>"
  );
}
function guideContent() {
  const tabs = [
    ["keys", "ปุ่มควบคุม"],
    ["pedals", "แป้นเหยียบและเกียร์"],
    ["mirrors", "การมองรอบรถ"],
  ];
  const gestures = [
    ["เลี้ยว", "ลากพวงมาลัยซ้ายหรือขวา ปล่อยนิ้วเพื่อคืนพวงมาลัย"],
    ["เร่งและเบรก", "กดแป้นค้างด้วยนิ้วขวา พร้อมลากพวงมาลัยด้วยนิ้วซ้ายได้"],
    [
      "เข้าเกียร์",
      "เมื่อจอดสนิท แตะค้างเบรก เลือก P R N หรือ D แล้วแตะปล่อยเบรกเมื่อพร้อม",
    ],
    [
      "ดูกระจกและจุดอับ",
      "แตะกระจกเพื่อขยายภาพ ใช้ปุ่มอุปกรณ์ในรถเพื่อหันมองซ้ายหรือขวา",
    ],
    [
      "เข็มขัด เครื่องยนต์ และเบรกมือ",
      "แตะคำสั่งสีส้มประจำขั้นตอน หรือเปิดอุปกรณ์ในรถ",
    ],
  ];
  const content =
    guideTab === "keys" && touchLayout.matches
      ? '<div class="reading-list">' +
        gestures
          .map(
            ([title, description]) =>
              "<article><h3>" +
              title +
              "</h3><p>" +
              description +
              "</p></article>",
          )
          .join("") +
        "</div>"
      : guideTab === "keys"
        ? '<div class="key-guide">' +
          instructions.keys
            .map(
              ([label, key]) =>
                "<div><span>" + label + "</span>" + keycap(key) + "</div>",
            )
            .join("") +
          '</div><p class="dialog-desc">ใช้ปุ่มลูกศรแทน W A S D ได้ บนจอสัมผัสให้กดแป้นค้างเพื่อเร่ง เบรก หรือหมุนพวงมาลัย</p>'
        : '<div class="reading-list">' +
          instructions[guideTab]
            .map(
              ([label, text]) =>
                "<article><h3>" + label + "</h3><p>" + text + "</p></article>",
            )
            .join("") +
          "</div>";
  const pedals =
    guideTab === "pedals"
      ? '<figure class="pedal-reference" aria-label="ตำแหน่งแป้นเหยียบจากที่นั่งคนขับ"><figcaption>ตำแหน่งแป้นเหยียบจากที่นั่งคนขับ</figcaption><div class="pedal-pair"><div><i class="rubber brake-pad"></i><b>เบรก ' +
        keycap("S") +
        '</b></div><div><i class="rubber gas-pad"></i><b>คันเร่ง ' +
        keycap("W") +
        "</b></div></div></figure>"
      : "";
  return (
    dialogHeader("DRIVER HANDBOOK", "คู่มือควบคุม") +
    '<div class="guide-tabs">' +
    tabs
      .map(
        ([t, l]) =>
          '<button class="' +
          (guideTab === t ? "active" : "") +
          '" data-guide="' +
          t +
          '">' +
          l +
          "</button>",
      )
      .join("") +
    "</div>" +
    pedals +
    content
  );
}
function equipmentContent() {
  const entries = [
    [
      "brake-lock",
      "hold",
      brakeLock ? "ปล่อยเบรกเท้า" : "ค้างเบรกเท้า",
      brakeLock,
      "",
    ],
    [
      "parking",
      "parking",
      car.parking ? "ปลดเบรกมือ" : "ดึงเบรกมือ",
      car.parking,
      "H",
    ],
    ["belt", "belt", car.belt ? "ปลดเข็มขัด" : "คาดเข็มขัด", car.belt, "B"],
    [
      "engine",
      "power",
      car.engine ? "ดับเครื่อง" : "สตาร์ตเครื่อง",
      car.engine,
      "E",
    ],
    ["signal-left", "left", "ไฟเลี้ยวซ้าย", car.signal === "left", "Z"],
    ["signal-right", "right", "ไฟเลี้ยวขวา", car.signal === "right", "X"],
  ];
  return (
    dialogHeader(
      "VEHICLE CONTROLS",
      "อุปกรณ์ในรถ",
      "เลือกตำแหน่งเกียร์เมื่อรถหยุดสนิทและเหยียบเบรกค้างอยู่",
    ) +
    '<div class="equipment"><div class="gear-bank" aria-label="เลือกเกียร์">' +
    gears
      .map(
        (g) =>
          '<button class="' +
          (g === car.gear ? "active" : "") +
          '" data-act="gear-' +
          g +
          '" aria-label="เกียร์ ' +
          g +
          " " +
          gearNames[g] +
          '" aria-pressed="' +
          (g === car.gear) +
          '">' +
          g +
          "</button>",
      )
      .join("") +
    '</div><div class="equip-grid">' +
    entries
      .map(
        ([act, ico, label, on, key]) =>
          '<button class="' +
          (on ? "on" : "") +
          '" data-act="' +
          act +
          '" aria-pressed="' +
          on +
          '">' +
          icon(ico, 17) +
          label +
          (key ? keycap(key) : "") +
          "</button>",
      )
      .join("") +
    '</div><div class="look-bank">' +
    [
      ["rear", "กระจกหลัง"],
      ["left", "กระจกซ้าย"],
      ["right", "กระจกขวา"],
      ["shoulder-left", "หันมองซ้าย"],
      ["shoulder-right", "หันมองขวา"],
      ["front", "มองหน้า"],
    ]
      .map(([v, l]) => '<button data-view="' + v + '">' + l + "</button>")
      .join("") +
    '</div></div><div class="dialog-feedback" id="dialog-feedback" role="status"></div><div class="dialog-actions"><button class="primary small" data-act="close">กลับห้องโดยสาร ' +
    icon("right", 14) +
    "</button></div>"
  );
}
function refreshEquipment() {
  const note = $("#dialog-feedback")?.textContent || "",
    focused = document.activeElement?.dataset.act;
  $("#dialog-inner").innerHTML = equipmentContent();
  $("#dialog-feedback").textContent = note;
  if (focused)
    $('#dialog-inner [data-act="' + focused + '"]')?.focus({
      preventScroll: true,
    });
}
function openModal(type) {
  if (modal === type && dialog.open) return;
  clearInputs();
  if (type !== "equipment" && phase === "running") pause();
  if (type === "equipment" && phase === "running") holdDriveBrake();
  modal = type;
  $("#dialog-inner").innerHTML =
    type === "lessons"
      ? catalogContent()
      : type === "guide"
        ? guideContent()
        : equipmentContent();
  if (!dialog.open) dialog.showModal();
  updateUI(true);
}
function closeModal() {
  if (dialog.open) dialog.close();
  modal = "";
  updateUI(true);
}
dialog.addEventListener("cancel", (e) => {
  e.preventDefault();
  closeModal();
});
dialog.addEventListener("click", (event) => {
  if (event.target === dialog) {
    const r = dialog.getBoundingClientRect();
    if (
      event.clientX < r.left ||
      event.clientX > r.right ||
      event.clientY < r.top ||
      event.clientY > r.bottom
    )
      closeModal();
  }
});
async function fullscreen() {
  try {
    if (document.fullscreenElement) await document.exitFullscreen();
    else if (panel.classList.contains("fullscreen-fallback"))
      panel.classList.remove("fullscreen-fallback");
    else if (panel.requestFullscreen) await panel.requestFullscreen();
    else panel.classList.add("fullscreen-fallback");
  } catch {
    panel.classList.toggle("fullscreen-fallback");
  }
  resize();
}
async function toggleSound() {
  const next = !soundOn;
  try {
    await audio.enable(next);
    soundOn = audio.enabled;
  } catch {
    soundOn = false;
    message("อุปกรณ์นี้ยังไม่สามารถเล่นเสียงได้", true);
  }
  const el = $("#sound");
  el.innerHTML = icon(soundOn ? "volume" : "muted", 19);
  el.title = soundOn ? "ปิดเสียง" : "เปิดเสียง";
  el.setAttribute("aria-label", el.title);
  el.setAttribute("aria-pressed", String(soundOn));
}
function handleAction(action) {
  if (action.startsWith("view-")) {
    setView(action.slice(5));
    return;
  }
  switch (action) {
    case "start":
      begin();
      break;
    case "pause":
      pause();
      break;
    case "reset":
      resetSession();
      break;
    case "next":
      resetSession("lesson", (index + 1) % lessons.length);
      break;
    case "catalog":
      openModal("lessons");
      break;
    case "equipment":
      openModal("equipment");
      break;
    case "coach-details":
      coachExpanded = !coachExpanded;
      renderLesson();
      updateUI();
      break;
    case "close":
      closeModal();
      break;
    case "mirror":
      cycleMirror();
      break;
    case "fullscreen":
      void fullscreen();
      break;
    case "sound":
      void toggleSound();
      break;
    default:
      operate(action);
  }
}
function activateButton(el) {
  if (!el || el.disabled) return;
  if (el.dataset.act) {
    handleAction(el.dataset.act);
    return;
  }
  if (el.dataset.nav) {
    if (el.dataset.nav === "field") {
      if (dialog.open) closeModal();
      viewport.focus({ preventScroll: true });
    } else openModal(el.dataset.nav);
    return;
  }
  if (el.dataset.mode) {
    if (mode !== el.dataset.mode) resetSession(el.dataset.mode);
    return;
  }
  if (el.dataset.lesson !== undefined) {
    const i = Number(el.dataset.lesson);
    closeModal();
    resetSession("lesson", i);
    return;
  }
  if (el.dataset.guide) {
    guideTab = el.dataset.guide;
    $("#dialog-inner").innerHTML = guideContent();
    $('#dialog-inner [data-guide="' + guideTab + '"]').focus({
      preventScroll: true,
    });
    return;
  }
  if (el.dataset.view) {
    if (modal === "equipment") closeModal();
    setView(el.dataset.view);
  }
}
document.addEventListener("click", (e) => {
  // The secondary finger may not produce a native click on iOS. A touch
  // action is handled on pointerup; suppress its possible compatibility click.
  const now = performance.now();
  while (handledTouches.length && now - handledTouches[0].time > 750) handledTouches.shift();
  if (e.pointerType === "touch" || e.sourceCapabilities?.firesTouchEvents || e.detail) {
    const match = handledTouches.findIndex(t =>
      (e.pointerType === "touch" && e.pointerId > 0)
        ? t.id === e.pointerId
        : Math.hypot(t.x - e.clientX, t.y - e.clientY) < 28);
    if (match !== -1) {
      handledTouches.splice(match, 1);
      e.preventDefault();
      return;
    }
  }
  activateButton(e.target.closest("button"));
});
function captureControl(id) {
  try { panel.setPointerCapture?.(id); } catch {}
}
function readWheelPointer(e) {
  const bounds = wheelPad.getBoundingClientRect();
  touchSteering = Math.max(
    -1,
    Math.min(
      1,
      (e.clientX - bounds.left - bounds.width / 2) / (bounds.width * 0.4),
    ),
  );
}
function releasePointer(e) {
  let changed = false;
  if (e.pointerId === steeringPointer) {
    steeringPointer = null;
    touchSteering = 0;
    changed = true;
  }
  if (pointers.delete(e.pointerId)) changed = true;
  const action = touchActions.get(e.pointerId);
  if (action) {
    touchActions.delete(e.pointerId);
    const r = action.bounds;
    if (e.type === "pointerup" && e.clientX >= r.left - 12 && e.clientX <= r.right + 12 &&
        e.clientY >= r.top - 12 && e.clientY <= r.bottom + 12) {
      handledTouches.push({ id: e.pointerId, x: e.clientX, y: e.clientY, time: performance.now() });
      activateButton(action);
    }
  }
  if (changed) updateUI();
}
document.addEventListener("pointermove", (e) => {
  if (e.pointerId === steeringPointer) readWheelPointer(e);
});
document.addEventListener("pointerdown", (e) => {
  if (e.target.closest("#steering-pad")) {
    if (e.button !== 0 || steeringPointer !== null || !canOperate()) return;
    e.preventDefault();
    steeringPointer = e.pointerId;
    readWheelPointer(e);
    captureControl(e.pointerId);
    return;
  }
  const button = e.target.closest("[data-hold]");
  if (!button || e.button !== 0) {
    const action = e.target.closest("button");
    // Primary taps use native click (including accessibility and fullscreen).
    // Handle additional fingers ourselves while another finger is steering or
    // holding a pedal; WebKit need not synthesize a secondary-finger click.
    if (e.pointerType === "touch" && e.button === 0 &&
        (!e.isPrimary || pointers.size > 0 || steeringPointer !== null) &&
        action && !action.disabled && panel.contains(action) &&
        (action.dataset.act || action.dataset.view || action.dataset.nav)) {
      e.preventDefault();
      touchActions.set(e.pointerId, { dataset: { ...action.dataset }, bounds: action.getBoundingClientRect() });
      captureControl(e.pointerId);
    }
    return;
  }
  if (!canOperate()) return;
  e.preventDefault();
  const which = button.dataset.hold;
  if (which === "brake") brakeLock = false;
  pointers.set(e.pointerId, which);
  // Capture on a stable element; the coach's action can change when a step completes.
  captureControl(e.pointerId);
  if (which === "gas" && brakeLock)
    message("ปล่อยเบรกเท้าที่ค้างไว้ก่อนเร่งรถ");
  updateUI();
});
document.addEventListener("pointerup", releasePointer);
document.addEventListener("pointercancel", releasePointer);
panel.addEventListener("lostpointercapture", releasePointer);
for (const type of ["contextmenu", "selectstart", "dragstart"]) {
  document.addEventListener(type, (e) => {
    if (e.target.closest("[data-hold], #steering-pad") ||
        (touchLayout.matches && e.target.closest("#app"))) e.preventDefault();
  });
}
const motionKeys = new Set([
  "KeyW",
  "KeyS",
  "KeyA",
  "KeyD",
  "ArrowUp",
  "ArrowDown",
  "ArrowLeft",
  "ArrowRight",
  "Space",
]);
const shortcut = {
  KeyB: "belt",
  KeyE: "engine",
  KeyH: "parking",
  KeyG: "gear-next",
  Digit1: "gear-P",
  Digit2: "gear-R",
  Digit3: "gear-N",
  Digit4: "gear-D",
  KeyZ: "signal-left",
  KeyX: "signal-right",
  KeyM: "mirror",
  KeyJ: "view-shoulder-left",
  KeyL: "view-shoulder-right",
  KeyK: "view-front",
};
document.addEventListener("keydown", (e) => {
  if (e.metaKey || e.ctrlKey || e.altKey || e.isComposing) return;
  if (dialog.open && modal !== "equipment") return;
  if (e.code === "Escape") {
    if (dialog.open) return;
    e.preventDefault();
    if (panel.classList.contains("fullscreen-fallback"))
      panel.classList.remove("fullscreen-fallback");
    if (view !== "front") setView("front");
    else pause();
    return;
  }
  // Let the standard Space key activate a focused button.
  if (e.code === "Space" && e.target.closest("button")) return;
  if (motionKeys.has(e.code)) {
    e.preventDefault();
    if (!e.repeat && canOperate()) {
      if (["KeyS", "ArrowDown", "Space"].includes(e.code)) brakeLock = false;
      if (["KeyW", "ArrowUp"].includes(e.code) && brakeLock)
        message("เบรกเท้าค้างอยู่ · กด S แล้วปล่อยเพื่อยกเท้าออกจากเบรก");
      pressed.add(e.code);
      updateUI();
    }
    return;
  }
  const act = shortcut[e.code];
  if (act && !e.repeat) {
    e.preventDefault();
    if (modal === "equipment" && (act === "mirror" || act.startsWith("view-")))
      closeModal();
    handleAction(act);
  }
});
document.addEventListener("keyup", (e) => {
  if (pressed.delete(e.code)) updateUI();
});
function backgroundPause() {
  clearInputs();
  if (phase === "running") pause();
}
window.addEventListener("blur", backgroundPause);
document.addEventListener("visibilitychange", () => {
  if (document.hidden) backgroundPause();
});
document.addEventListener("fullscreenchange", () => {
  dirty = true;
  resize();
});

touchLayout.addEventListener("change", () => {
  document.documentElement.classList.toggle(
    "touch-layout",
    touchLayout.matches,
  );
  backgroundPause();
  if (car) {
    updateUI(true);
    if (modal === "guide") $("#dialog-inner").innerHTML = guideContent();
  }
});
window.addEventListener("orientationchange", backgroundPause);

function buildHotspots() {
  $("#mirror-hotspots").innerHTML = Object.entries(glass)
    .map(([v, pts]) => {
      const xs = pts.map((p) => p[0]),
        ys = pts.map((p) => p[1]),
        l = Math.min(...xs),
        r = Math.max(...xs),
        t = Math.min(...ys),
        b = Math.max(...ys);
      return (
        '<button class="mirror-hotspot" data-view="' +
        v +
        '" aria-label="ดู' +
        viewNames[v] +
        '" title="' +
        viewNames[v] +
        '" style="left:' +
        l / 8 +
        "%;top:" +
        (cabinTop + (cabinHeight * t) / 450) * 100 +
        "%;width:" +
        (r - l) / 8 +
        "%;height:" +
        (cabinHeight * (b - t)) / 4.5 +
        '%"></button>'
      );
    })
    .join("");
}
function resize() {
  if (!world || !cabin) return;
  const rect = viewport.getBoundingClientRect(),
    w = Math.max(1, Math.round(rect.width)),
    h = Math.max(1, Math.round(rect.height));
  world.resize(w, h);
  cabin.resize(w, h, Math.min(devicePixelRatio || 1, 1.8, 1900 / w));
  dirty = true;
}
let lastFrame = 0;
function animate(ms) {
  requestAnimationFrame(animate);
  const time = ms / 1000,
    dt = lastFrame ? Math.min(0.32, time - lastFrame) : 0;
  lastFrame = time;
  if (!ready || document.hidden) return;
  const driving = phase === "running";
  const advance = driving && (!dialog.open || modal === "equipment");
  const i = inputs();
  if (advance) {
    let left = dt;
    while (left > 0 && phase === "running") {
      const step = Math.min(left, 1 / 60);
      left -= step;
      sessionTime += step;
      const oldBlocked = car.blocked;
      car.tick(step, i);
      if (car.blocked && !oldBlocked && sessionTime - lastAdvice > 2.5) {
        message("ถึงขอบทางหรือกรวยแล้ว · หยุดรถและถอยออกอย่างช้า ๆ");
        lastAdvice = sessionTime;
      }
      if (mode === "lesson" && training.tick(step, car, i, view)) {
        audio.beep(730, 0.095, 0.024);
        if (training.done) {
          phase = "complete";
          completed.add(index);
          persist();
          clearInputs();
          brakeLock = false;
          setView("front");
        }
        updateUI(true);
      }
      if (mode === "lesson" && training.violation) {
        phase = "retry";
        clearInputs();
        brakeLock = false;
        car.speed = 0;
        setView("front");
      }
    }
    if (car.kmh > 20.5 && sessionTime - lastAdvice > 5) {
      message("จำกัดความเร็ว 20 กม./ชม. · ถอนคันเร่งแล้วค่อย ๆ เบรก");
      lastAdvice = sessionTime;
    }
  }
  const traffic = mode === "lesson" ? training.traffic : null;
  const pose = [
    view,
    traffic?.x.toFixed(2),
    car.x.toFixed(3),
    car.z.toFixed(3),
    car.yaw.toFixed(5),
  ].join("|");
  if (dirty || pose !== poseKey) {
    world.setTraffic(traffic);
    world.render(car, view, time, dirty);
    poseKey = pose;
  }
  const dash = [
    view,
    car.steer.toFixed(3),
    Math.round(car.kmh),
    Math.round(car.rpm / 40),
    car.gear,
    car.engine,
    car.signal,
    car.signal ? Math.floor(time * 2.8) : 0,
  ].join("|");
  if (dirty || dash !== cabinKey) {
    cabin.draw(car, view, time);
    cabinKey = dash;
  }
  dirty = false;
  if (time - lastUI > 0.1) {
    updateUI();
    lastUI = time;
  }
  if (time - lastSound > 0.1) {
    audio.update(car, driving && (!dialog.open || modal === "equipment"));
    lastSound = time;
  }
}
function withLoadTimeout(promise, label, ms = 25000) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(label + " timed out")), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}
function firstFrame() {
  world.setTarget(mode === "lesson" ? lessons[index].target : null);
  world.setTraffic(mode === "lesson" ? training.traffic : null);
  resize();
  world.render(car, view, 0, true);
  cabin.draw(car, view, 0);
}
async function init() {
  buildHotspots();
  resetSession();
  cabin = await withLoadTimeout(createCockpit($("#cabin")), "Cockpit");
  const manager = new LoadingManager();
  const loaded = new Promise((resolve) => {
    manager.onLoad = resolve;
  });
  try {
    world = createWorld($("#world"), manager);
    await withLoadTimeout(loaded, "WebGL assets");
    firstFrame();
    viewport.dataset.renderer = "webgl";
  } catch (error) {
    console.warn("DriveLab: switching to Canvas renderer", error);
    $("#startup-detail").textContent = "กำลังเปิดโหมดแสดงผลสำรองสำหรับอุปกรณ์นี้";
    const fresh = document.createElement("canvas");
    fresh.id = "world";
    fresh.setAttribute("aria-hidden", "true");
    $("#world").replaceWith(fresh);
    const { createFallback } = await import("./fallback.js");
    world = await withLoadTimeout(createFallback(fresh), "Canvas assets");
    firstFrame();
    viewport.dataset.renderer = "canvas";
  }
  ready = true;
  viewport.classList.add("scene-ready");
  $("#startup-status").hidden = true;
  $("#world").addEventListener("webglcontextlost", (event) => {
    event.preventDefault();
    backgroundPause();
    message("การแสดงผลหยุดชั่วคราว กำลังคืนภาพสนามฝึก");
  });
  $("#world").addEventListener("webglcontextrestored", () => {
    resize();
    dirty = true;
  });
  new ResizeObserver(resize).observe(viewport);
  updateUI(true);
  requestAnimationFrame(animate);
}
$("#startup-retry").addEventListener("click", () => location.reload());
init().catch((error) => {
  console.error("DriveLab startup failed", error);
  ready = false;
  viewport.classList.remove("scene-ready");
  $("#startup-status").hidden = false;
  $("#startup-title").textContent = "โหลดสนามไม่สำเร็จ";
  $("#startup-detail").textContent = "ลองโหลดหน้าใหม่ หรือตรวจสอบการเชื่อมต่ออินเทอร์เน็ต";
  $("#startup-retry").hidden = false;
  $("#system-status").textContent = "โหลดไม่สำเร็จ";
});
