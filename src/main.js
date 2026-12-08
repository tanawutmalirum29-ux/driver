import "./style.css";
import "./touch.css";
import "./city.css";
import { LoadingManager } from "three";
import { icon } from "./icons.js";
import { mount, keycap, tool } from "./ui.js";
import { Vehicle, gears, gearNames, maxRoadSteer, steeringRatio, flashOn } from "./vehicle.js";
import { Training, lessons } from "./lessons.js";
import { inBox, targets } from "./course.js";
import { createWorld } from "./world.js";
import { clamp, isCloseup, glanceDirections, observedDirection, viewTarget, easeHead,
  surfaces, projectSurface, switches, viewNames, mirrorViews } from "./cabin-layout.js";
import { CarAudio } from "./audio.js";
import { Explorer } from "./exploration.js";
import { cityMap, cityCanDrive, cityCanWalk, nearestRoad, districtAt } from "./city-map.js";
import { CityNavigation, directionText, distanceText } from "./city-navigation.js";
import { atlasPlaces, atmospheres, districtName, mapContent, cityLessonContent, drawMinimap } from "./city-ui.js";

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
const touchPointers = new Map();
const look = { x: 0, y: 0 };
const head = viewTarget("front", look);
const hotspots = new Map();
const query = new URLSearchParams(location.search);
let diagnostics = query.has("diagnostics");
let triedSoftware = false;
const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
let wheelDrag = null, headDrag = null;
let touchSteering = 0;
const wheelPad = $("#steering-pad");
const wheelRim = $("#steering-rim");
const audio = new CarAudio();
const explorer = new Explorer();
let cityDistrict = cityMap.districts.find(d => d.id === saved.cityDistrict)?.id || "siam";
if (cityMap.districts.some(d => d.id === query.get("district"))) cityDistrict = query.get("district");
let atlasLayer = "district", selectedPlace = cityDistrict, atlasZoom = false;
let currentArea, currentRoad, nearbyLesson, roadSample = null, minimapKey = "";
const navigation = new CityNavigation();
let atmosphere = Object.hasOwn(atmospheres, saved.atmosphere) ? saved.atmosphere : "daylight";
let resumeAfterMap = false;
const walking = () => explorer.mode === "walking";
const renderOptions = () => ({
  walker: walking() ? explorer.observer : null,
  cityTime: sessionTime,
  animateCity: phase === "running" && (!dialog.open || modal === "equipment"),
});
const currentPosition = () => walking() ? explorer.observer : car;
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
      JSON.stringify({ completed: [...completed], lesson: index, cityDistrict, atmosphere }),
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
    steering: wheelDrag ? touchSteering : undefined,
    gas: has("gas", "KeyW", "ArrowUp"),
    brake: brakeLock || has("brake", "KeyS", "ArrowDown", "Space"),
    left: has("left", "KeyA", "ArrowLeft"),
    right: has("right", "KeyD", "ArrowRight"),
    "walk-forward": has("walk-forward", "KeyW", "ArrowUp"),
    "walk-backward": has("walk-backward", "KeyS", "ArrowDown"),
    "walk-left": has("walk-left", "KeyA", "ArrowLeft"),
    "walk-right": has("walk-right", "KeyD", "ArrowRight"),
    "walk-run": has("walk-run", "ShiftLeft", "ShiftRight"),
  };
}
function clearInputs() {
  const captured = new Set([...pointers.keys(), ...touchActions.keys(), ...touchPointers.keys()]);
  if (wheelDrag) captured.add(wheelDrag.id);
  if (headDrag) captured.add(headDrag.id);
  pressed.clear();
  pointers.clear();
  touchActions.clear();
  touchPointers.clear();
  wheelDrag = null;
  headDrag = null;
  touchSteering = 0;
  viewport.classList.remove("looking");
  car?.releaseControls();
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
function resetSession(newMode = mode, newIndex = index, position) {
  clearInputs();
  brakeLock = false;
  index = newIndex;
  mode = newMode;
  phase = "ready";
  coachExpanded = false;
  sessionTime = 0;
  lastAdvice = -9;
  training = new Training(index);
  const spawn = position || cityMap.districts.find(d => d.id === cityDistrict);
  car = mode === "lesson"
    ? new Vehicle(lessons[index].setup, training.canDrive.bind(training))
    : new Vehicle({ x: spawn.x, z: spawn.z, yaw: spawn.yaw, belt: true, engine: true }, cityCanDrive);
  explorer.reset(car);
  navigation.clear();
  roadSample = null;
  minimapKey = "";
  view = "front";
  look.x = look.y = 0;
  Object.assign(head, viewTarget(view, look));
  dirty = true;
  lessonKey = "";
  poseKey = "";
  cabinKey = "";
  world?.setLesson(mode === "lesson" ? training : null);
  world?.setAtmosphere(atmosphere);
  $("#scene-message").classList.remove("show");
  updateView();
  updateUI(true);
  persist();
}
function setView(next) {
  if (walking()) { explorer.look(explorer.yaw, 0); dirty = true; return; }
  if (!Object.hasOwn(viewNames, next)) return;
  headDrag = null;
  look.x = glanceDirections[next] ?? 0;
  look.y = 0;
  viewport.classList.remove("looking");
  view = next;
  dirty = true;
  updateView();
  updateUI(true);
}
function updateView() {
  if (walking()) {
    viewport.dataset.view = "walking";
    $("#view-name").textContent = "เดินสำรวจ";
    $("#look-hint").textContent = "ลากเพื่อหันมอง";
    $("#inspect-tools").hidden = true;
    $("#leave-view").hidden = true;
    return;
  }
  const focused = isCloseup(view);
  const panned = !focused && (look.x !== 0 || look.y !== 0);
  viewport.dataset.view = view;
  $("#view-name").textContent = viewNames[view];
  $("#look-hint").textContent = focused ? "แตะภาพเพื่อกลับ" : panned ? "แตะเพื่อมองหน้า" : car.gear === "R" ? "แตะจอกลางดูกล้องถอย" : "ลากเพื่อหันมอง";
  viewport.classList.toggle("inspecting", focused);
  $("#mirror-hotspots").hidden = focused;
  $("#cabin-controls").hidden = focused && view !== "console";
  $("#leave-view").hidden = !focused;
  $("#inspect-tools").hidden = !focused && !panned;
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
    message("กำลังเตรียมเมือง");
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
  if (walking()) { message("กลับขึ้นรถก่อนใช้อุปกรณ์ควบคุมรถ"); return; }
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
      ((index === 4 && training.step === 3) || (index === 6 && training.step === 2)) &&
      !car.parking
    )
      warning = "เหยียบเบรกเท้าค้างและดึงเบรกมือก่อนเลือก P";
    else warning = car.shift(gear, braking);
  }
  if (action === "hazards") car.hazards = !car.hazards;
  if (action.startsWith("signal-")) {
    const sign = action.slice(7);
    car.signal = car.signal === sign ? "" : sign;
    if (car.signal) audio.beep(650, 0.04, 0.018);
  }
  if (warning) message(warning);
  else if (action.startsWith("gear-")) {
    updateView();
    message("เกียร์ " + car.gear + " · " + gearNames[car.gear]);
  }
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
function nearStopTarget() {
  const goal = training.goal;
  return goal && Math.hypot(car.x - goal.x, car.z - goal.z) < Math.max(4, car.speed ** 2 / 7 + car.kmh * 0.12);
}
function approachStopAction() {
  const goal = targets[training.target];
  const local = training.frame.toLocal(car);
  if (brakeLock && !inBox(local.x, local.z, goal)) return ["ปล่อยเบรกให้รถคืบ", "brake-lock", "hold"];
  return nearStopTarget() ? ["เบรกเมื่อถึงกรอบ", "brake", "down", true] : ["แตะคันเร่งสั้น ๆ", "gas", "up", true];
}
function turnAction(side) {
  const s = training.step, label = side === "left" ? "ซ้าย" : "ขวา";
  if (s === 0) return inputs().brake ? scanAction(["rear", side, "shoulder-" + side]) : ["ค้างเบรกก่อนตรวจทาง", "brake-lock", "hold"];
  if (car.hazards) return ["ปิดไฟฉุกเฉิน", "hazards", "hazard"];
  if (s < 5 && car.signal !== side) return ["เปิดไฟเลี้ยว" + label, "signal-" + side, side];
  if (s <= 2) return approachStopAction();
  if (s === 3) {
    if (!inputs().brake) return ["ค้างเบรกเพื่อตรวจทาง", "brake-lock", "hold"];
    if (training.traffic && !training.crossClear) return ["มองรถสวนทาง", "view-front", "eye"];
    return scanAction(side === "left" ? ["road-right", "shoulder-left"] : ["road-left", "shoulder-right"]);
  }
  if (s === 4) {
    if (brakeLock) return ["ปล่อยเบรกให้รถคืบ", "brake-lock", "hold"];
    if (training.frame.toLocal(car).z > (side === "left" ? -34 : -39)) return ["คืบเข้าหาจุดเลี้ยว", "gas", "up", true];
    return ["หมุนพวงมาลัย" + label, side, "turn", true];
  }
  if (car.signal) return ["ปิดไฟเลี้ยวเมื่อรถตั้งตรง", "signal-" + car.signal, side];
  return approachStopAction();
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
    return approachStopAction();
  }
  if (training.lesson.turn) return turnAction(training.lesson.turn);
  if (training.lesson.crossing) {
    if (s === 0 || s === 3) return approachStopAction();
    if (!braking) return ["ค้างเบรกให้คนข้าม", "brake-lock", "hold"];
    return s === 1 ? ["มองคนข้ามทาง", "view-front", "eye"] : scanAction(["road-left", "road-right"]);
  }
  if (index === 3) {
    if (s === 0 || s === 3)
      return brakeLock
        ? ["ปล่อยเบรกเท้า", "brake-lock", "hold"]
        : ["กดคันเร่งค้าง", "gas", "up", true];
    if (s === 1) return approachStopAction();
    if (!training.crossClear)
      return [
        "ดูรถที่กำลังผ่าน",
        "view-shoulder-" + (training.trafficLocal.x < training.frame.toLocal(car).x ? "left" : "right"),
        "eye",
      ];
    return scanAction(["shoulder-left", "shoulder-right"]);
  }
  if (index === 5) {
    if (s === 0) return scanAction(["rear"]);
    if (brakeLock) return ["ปล่อยเบรกเท้า", "brake-lock", "hold"];
    if (s === 1) return ["แตะคันเร่งแล้วผ่อน", "gas", "up", true];
    return ["กดเบรกเพื่อหยุดในกรอบ", "brake", "down", true];
  }
  if (index === 6) {
    if (s === 0) {
      return approachStopAction();
    }
    if (s === 1 && !braking) return ["เหยียบเบรกค้าง", "brake-lock", "hold"];
    if (s === 1 || !car.hazards) return ["เปิดไฟฉุกเฉิน", "hazards", "hazard"];
    if (s === 3) return ["ดับเครื่องยนต์", "engine", "power"];
    if (!braking) return ["เหยียบเบรกค้าง", "brake-lock", "hold"];
    return car.parking ? ["เข้าเกียร์ P", "gear-P", "gear"] : ["ดึงเบรกมือ", "parking", "parking"];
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
  if (walking()) return ["กลับขึ้นรถ", "interact", "car"];
  if (!car.belt) return ["คาดเข็มขัด", "belt", "belt"];
  if (!car.engine) return inputs().brake ? ["สตาร์ตเครื่องยนต์", "engine", "power"] : ["เหยียบเบรกค้าง", "brake-lock", "hold"];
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
  if (mode === "city") {
    const destination = navigation.destination;
    $("#lesson-panel").innerHTML = cityLessonContent({ district: currentArea, atmosphere, walking: walking(), navigation, nearbyLesson });
    $("#field-coach").innerHTML = '<div class="field-copy"><small>กรุงเทพฯ · ' + atmospheres[atmosphere].name + '</small><b>' + (walking() ? "เดินสำรวจ · กลับมาข้างประตูเพื่อขึ้นรถ" : destination ? "กำลังนำทางไป" + destination.name : "สำรวจเมืองตามเส้นทางที่คุณเลือก") + '</b></div><div class="field-actions">' +
      (phase === "paused" ? actionButton("สำรวจต่อ", "start", "play") : navigation.arrived && destination?.lessonIndex != null ? '<button class="primary" data-start-lesson="' + destination.lessonIndex + '">เริ่มบทเรียน</button>' : actionButton(...freeTouchAction())) + tool("city-map", "pin", "แผนที่เมือง") + '</div>';
    $("#field-coach").classList.remove("coach-expanded");
    return;
  }
  const lesson = lessons[index],
    s = training.step;
  const head =
    '<div class="lesson-head"><div><span class="head-icon">' +
    icon("book", 18) +
    "</span><strong>บทเรียนในเมือง" +
    '</strong></div><button class="square-tool" data-nav="lessons" title="เลือกบทเรียน" aria-label="เลือกบทเรียน">' +
    icon("layers", 15) +
    "</button></div>";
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
  let content =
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
    '</p><button class="lesson-location" data-act="city-map">' + icon("pin", 14) + districtName(lesson.site.districtId) + " · " + lesson.site.name + '</button></div><div class="progress-line"><span>ความคืบหน้า</span><span><b>' +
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
      "ใช้จอกลางช่วยกะระยะถอย และสลับมองกระจกกับรอบรถ",
      "ผ่อนคันเร่งเมื่อความเร็วใกล้ 10 กม./ชม. แล้วแตะเพิ่มเมื่อรถเริ่มช้าลง",
      "ปุ่มไฟฉุกเฉินอยู่ระหว่างช่องแอร์ เหนือจอกลางรถ",
      "รอให้รถสวนผ่านก่อนเลี้ยวขวาข้ามแนวรถสวน แล้วมองช่องซ้ายของถนนที่จะเข้า",
      "มองริมทางทั้งสองฝั่ง คนที่เดินตามมาอาจถูกคนข้างหน้าบัง",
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
  let buttons = "";
  if (phase === "ready") {
    buttons =
      '<button class="primary" data-act="start" ' +
      (!ready ? "disabled" : "") +
      ">" +
      icon("play", 15) +
      " " +
      "เริ่มบทเรียน" +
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
    buttons = actionButton(...currentAction());
    buttons += tool("reset", "reset", "เริ่มการฝึกใหม่");
  }
  $("#lesson-panel").innerHTML =
    head + content + '<div class="lesson-bottom">' + buttons + "</div>";
  const objective = phase === "complete" ? "ผ่านบทเรียนแล้ว" : phase === "running" ? lesson.steps[s].title : lesson.title;
  const hint = phase === "retry" ? training.violation : phase === "running" ? lesson.steps[s].tip : phase === "ready" ? lesson.intro : "";
  const progress = districtName(lesson.site.districtId) + " · บทที่ " + (index + 1) + " / " + lessons.length +
    (phase === "running" ? " · ขั้น " + (s + 1) + " / " + lesson.steps.length : "");
  $("#field-coach").innerHTML =
    '<div class="field-copy"><small>' +
    progress +
    "</small><b>" +
    objective +
    "</b>" +
    (hint ? '<p class="touch-hint" id="coach-detail"' + (coachExpanded ? "" : " hidden") + '>' + hint + "</p>" : "") +
    (phase === "running" && lesson.target
      ? '<span class="field-distance" data-goal-distance></span>'
      : "") +
    '</div><div class="field-actions">' +
    buttons +
    (hint ? '<button class="square-tool coach-detail-button" data-act="coach-details" aria-label="รายละเอียดบทเรียน" aria-controls="coach-detail" aria-expanded="' + coachExpanded + '">' + icon("help", 17) + "</button>" : "") +
    "</div>";
  $("#field-coach").classList.toggle("coach-expanded", coachExpanded);
}
function updateUI(force = false) {
  const position = currentPosition();
  if (!roadSample || Math.hypot(position.x - roadSample.x, position.z - roadSample.z) > 1) {
    currentArea = districtAt(position.x, position.z);
    currentRoad = nearestRoad(position.x, position.z, position.yaw);
    nearbyLesson = atlasPlaces.lesson.find(p => Math.hypot(p.x-position.x,p.z-position.z) < 16);
    roadSample = { x: position.x, z: position.z };
  }
  navigation.update(position);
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
    training.trafficLocal && training.trafficLocal.x < training.frame.toLocal(car).x,
    (training.lesson.turn || training.lesson.crossing) && nearStopTarget(),
    training.lesson.turn && training.frame.toLocal(car).z > (training.lesson.turn === "left" ? -34 : -39),
    view,
    car.gear,
    car.parking,
    car.signal,
    car.hazards,
    brakeLock,
    i.brake,
    explorer.mode, currentArea.id, atmosphere, navigation.destination?.id, navigation.arrived, nearbyLesson?.id, car.belt, car.engine,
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
  const target = mode === "lesson" && training.goal;
  if (target && phase === "running") {
    let status = "ห่างเป้าหมาย " + Math.round(Math.hypot(car.x - target.x, car.z - target.z)) + " ม.";
    if (index === 5 && training.step === 1) status = "เวลาในช่วง " + Math.min(3, training.paceTime).toFixed(1) + " / 3 วินาที";
    if (index === 3 && training.step === 2) status = training.crossClear ? "ทางว่างแล้ว" : "รถกำลังผ่าน";
    if (training.lesson.turn === "right" && training.step === 3) status = training.crossClear ? "รถสวนผ่านแล้ว · ตรวจทางอีกครั้ง" : "รอรถสวนผ่าน";
    if (training.lesson.crossing && training.step === 1) status = "คนกำลังข้าม · ค้างเบรก";
    $$("[data-goal-distance]").forEach((el) => {
      el.textContent = status;
    });
  }
  if (touchLayout.matches) {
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
    $("#touch-signal-left").setAttribute("aria-pressed", String(car.indicating("left")));
    $("#touch-signal-right").setAttribute("aria-pressed", String(car.indicating("right")));
    $("#touch-hazards").setAttribute("aria-pressed", String(car.hazards));
  }
  for (const [action, on] of Object.entries({ engine: car.engine, parking: car.parking, belt: car.belt, hazards: car.hazards })) {
    $("#cabin-controls [data-act=" + action + "]").setAttribute("aria-pressed", String(on));
  }
  const display = $("#dash-console");
  display.dataset.camera = car.gear === "R" ? "rear" : "map";
  display.setAttribute("aria-label", car.gear === "R" ? "ดูกล้องถอยหลังที่จอกลาง" : "ดูแผนที่กรุงเทพฯ ที่จอกลาง");
  $("#system-status").textContent = ready ? statusText[phase] : "กำลังโหลด";
  if (ready && phase === "running" && walking()) $("#system-status").textContent = "กำลังเดินสำรวจ";
  else if (ready && phase === "running" && mode === "city") $("#system-status").textContent = "ขับรถในกรุงเทพฯ";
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
      (["lessons", "guide", "map"].includes(modal) ? modal : mode === "city" ? "map" : "field");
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
  updateExplorationUI();
  updateDiagnostics();
}

function updateExplorationUI() {
  const onFoot = walking(), position = currentPosition();
  panel.classList.toggle("walking", onFoot);
  document.documentElement.classList.toggle("lesson-mode", mode === "lesson");
  document.documentElement.classList.toggle("on-foot", onFoot);
  viewport.dataset.map = "bangkok";
  viewport.dataset.session = mode;
  viewport.dataset.playerMode = explorer.mode;
  viewport.dataset.atmosphere = atmosphere;
  const title = $(".page-lead .title-block");
  if (title.dataset.mode !== mode) {
    title.dataset.mode = mode;
    title.querySelector("h1").firstChild.textContent = mode === "city" ? "ขับอิสระในกรุงเทพฯ" : "ฝึกขับในกรุงเทพฯ";
    title.querySelector("p").textContent = mode === "city" ? "เลือกจุดหมาย ขับข้ามย่าน แล้วลงเดินสำรวจ" : "เลือกบทเรียนบนแผนที่ แล้วฝึกบนถนนของแต่ละย่าน";
  }
  $("#explore-action").hidden = mode === "lesson" || !ready;
  $("#explore-action span").textContent = onFoot ? "กลับขึ้นรถ" : "ลงรถเดิน";
  $("#explore-action").title = onFoot ? "เดินเข้ามาข้างประตูหน้าแล้วกด F" : "จอดสนิท เข้า P และดึงเบรกมือ แล้วกด F";
  $("#walk-car-distance").hidden = !onFoot;
  if (onFoot) $("#walk-car-distance").textContent = explorer.canEnter(car) ? "อยู่ข้างประตู · กด F ขึ้นรถ" : "รถของคุณ · " + Math.round(Math.hypot(car.x - position.x, car.z - position.z)) + " ม.";
  $("#city-hud").hidden = isCloseup(view) && !onFoot;
  $("#city-map-mini").hidden = isCloseup(view) && !onFoot;
  $("#city-rain").hidden = atmosphere !== "rain";
  $("#city-location").textContent = currentArea.name;
  const street = mode === "lesson" && Math.hypot(car.x - training.lesson.setup.x, car.z - training.lesson.setup.z) < 8
    ? training.lesson.site.name : currentRoad.name;
  const dest = navigation.destination;
  const remaining = navigation.progress ? " · " + distanceText(navigation.progress.remaining) : "";
  const guidance = dest ? directionText(navigation) + (navigation.arrived ? "" : remaining) : "";
  $("#city-street").textContent = guidance || street;
  const goal = mode === "lesson" && !training.done ? training.goal : null;
  const key = [Math.round(position.x), Math.round(position.z), position.yaw.toFixed(2), onFoot, goal?.x, goal?.z,
    dest?.id, navigation.progress?.path.length].join("|");
  if (key !== minimapKey) {
    drawMinimap($("#city-minimap"), position, car, navigation.progress?.path || [], onFoot, goal, mode === "city");
    minimapKey = key;
  }
  const distance = $("#city-distance");
  if (distance && dest) distance.textContent = navigation.arrived && dest.lessonIndex != null
    ? "ถึงจุดฝึกแล้ว · เริ่มบทเรียนได้ที่นี่" : guidance;

}

function interact() {
  if (!ready || mode === "lesson" || !canOperate()) return;
  const result = walking() ? explorer.enter(car, cityCanWalk) : explorer.exit(car, cityCanWalk);
  if (result.ok) {
    clearInputs();
    brakeLock = false;
    view = "front"; look.x = look.y = 0;
    Object.assign(head, viewTarget(view, look));
    dirty = true; poseKey = ""; cabinKey = "";
    updateView();
    updateUI(true);
  }
  message(result.message);
}

function cityMapContent() {
  return mapContent({ layer: atlasLayer, selectedId: selectedPlace, zoom: atlasZoom,
    atmosphere, position: currentPosition(), navigation, completed, inLesson: mode === "lesson" });

}

const instructions = {
  keys: [
    ["ลงรถ / ขึ้นรถในโหมดขับอิสระ", "F"],
    ["แผนที่เมือง / เลือกบรรยากาศ", "N"],
    ["เมื่อเดิน: เดิน / วิ่ง", "W A S D / Shift"],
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
    ["เปิด / ปิดไฟฉุกเฉิน", "V"],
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
  junctions: [
    ["ก่อนถึงทางเลี้ยว", "เลือกช่องตามลูกศรและป้าย ทางแยกในบทเรียนนี้มีป้ายหยุด ให้สัญญาณล่วงหน้า ผ่อนคันเร่ง แล้วหยุดให้หน้ารถอยู่ก่อนเส้นขาว"],
    ["รถสองล้อข้างคัน", "ตรวจกระจกหลัง กระจกข้าง และจุดอับด้านที่จะเลี้ยว หากมีรถสองล้ออยู่ข้างรถ ให้รอจนพ้นแนวเลี้ยว"],
    ["ตอนเลี้ยวขวา", "มองรถสวนที่อาจถูกคันหน้าบัง ให้รถสวนผ่านแยกก่อน ตรวจทั้งสองทิศอีกครั้ง แล้วมองไปยังช่องซ้ายของถนนปลายทาง"],
    ["ขณะออกจากโค้ง", "ใช้ความเร็วที่ประคองรถในช่องได้ มองไกลไปตามแนวถนน ค่อย ๆ คืนพวงมาลัยให้สัมพันธ์กับแนวรถ แล้วตรวจว่าไฟเลี้ยวดับ"],
    ["ทางม้าลาย", "ชะลอเมื่อเข้าใกล้ทางข้าม มองทั้งริมทางและด้านหน้ารถที่จอดบัง เมื่อมีคนข้ามให้หยุดก่อนทางม้าลาย แล้วตรวจทุกด้านก่อนออกรถ"],
  ],
  mirrors: [
    [
      "กระจกมองหลัง",
      "มองรถและทางที่อยู่ตรงด้านหลัง แตะบานกระจกเพื่อโน้มดูใกล้ ๆ แตะภาพอีกครั้งเพื่อกลับมองหน้า",
    ],
    [
      "กระจกข้างซ้ายและขวา",
      "ดูพื้นที่ด้านข้างค่อนไปทางหลัง ภาพเปลี่ยนตามตำแหน่งและทิศทางจริงของรถ แตะบานที่ต้องการดู หรือกด M เพื่อสลับบาน",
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
      "BANGKOK",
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
          "</b><p>" + districtName(l.site.districtId) + " · " + l.site.name + "</p><small>" +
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
    ["junctions", "เลี้ยวและให้ทาง"],
  ];
  const gestures = [
    ["หันมองรอบรถ", "ลากบนกระจกหน้าเพื่อหันมองซ้าย ขวา ก้ม หรือเงย แตะภาพเพื่อกลับมองหน้า"],
    ["เลี้ยว", "จับขอบพวงมาลัยแล้วลากเป็นวง หรือแตะกลางพวงมาลัยแล้วลากไปด้านข้าง ปล่อยมือเพื่อคืนพวงมาลัย"],
    ["ถอยหลัง", "เมื่อเลือก R จอกลางจะเปิดกล้องท้ายรถพร้อมแนวกะระยะ แตะจอเพื่อมองใกล้ขึ้น"],
    ["ไฟฉุกเฉิน", "แตะปุ่มสามเหลี่ยมระหว่างช่องแอร์ เพื่อเปิดหรือปิดไฟกะพริบสองข้าง"],
    ["เร่งและเบรก", "กดแป้นค้างด้วยนิ้วขวา พร้อมลากพวงมาลัยด้วยนิ้วซ้ายได้"],
    [
      "เข้าเกียร์",
      "เมื่อจอดสนิท แตะค้างเบรก เลือก P R N หรือ D แล้วแตะปล่อยเบรกเมื่อพร้อม",
    ],
    [
      "ดูกระจกและจุดอับ",
      "แตะกระจกเพื่อโน้มดู แตะภาพอีกครั้งเพื่อกลับ หรือเลือกมองจุดอับในอุปกรณ์ในรถ",
    ],
    [
      "เข็มขัด เครื่องยนต์ และเบรกมือ",
      "แตะสวิตช์ใต้จอกลางรถ หรือใช้ปุ่มอุปกรณ์ในรถ",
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
    ["hazards", "hazard", "ไฟฉุกเฉิน", car.hazards, "V"],
    ["signal-left", "left", "ไฟเลี้ยวซ้าย", car.indicating("left"), "Z"],
    ["signal-right", "right", "ไฟเลี้ยวขวา", car.indicating("right"), "X"],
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
  if (type === "map") {
    atlasLayer = mode === "lesson" ? "lesson" : "district";
    selectedPlace = mode === "lesson" ? training.lesson.site.id : currentArea.id;
    if (navigation.destination) {
      atlasLayer = Object.keys(atlasPlaces).find(k => atlasPlaces[k].includes(navigation.destination));
      selectedPlace = navigation.destination.id;
    }
    atlasZoom = false;
    resumeAfterMap = phase === "running";
  }
  dialog.classList.toggle("city-dialog", type === "map");
  clearInputs();
  if (type !== "equipment" && phase === "running") pause();
  if (type === "equipment" && phase === "running") holdDriveBrake();
  modal = type;
  $("#dialog-inner").innerHTML =
    type === "map" ? cityMapContent() : type === "lessons"
      ? catalogContent()
      : type === "guide"
        ? guideContent()
        : equipmentContent();
  if (!dialog.open) dialog.showModal();
  updateUI(true);
}
function closeModal() {
  const resume = modal === "map" && resumeAfterMap;
  resumeAfterMap = false;
  if (dialog.open) dialog.close();
  modal = "";
  dialog.classList.remove("city-dialog");
  if (resume && phase === "paused") begin();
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
    case "interact":
      interact();
      break;
    case "atlas-zoom":
      atlasZoom = !atlasZoom;
      refreshAtlas("[data-act=atlas-zoom]");
      break;
    case "clear-route":
      navigation.clear();
      updateUI(true);
      if (modal === "map") refreshAtlas("[data-act=close]");
      break;
    case "city-map":
      openModal("map");
      break;
    case "start":
      begin();
      break;
    case "pause":
      pause();
      break;
    case "reset": {
      const retry = phase === "retry";
      resetSession();
      if (retry) begin();
      break;
    }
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
    case "performance":
      diagnostics = !diagnostics;
      updateDiagnostics();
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
function refreshAtlas(focusSelector) {
  const list = $("#dialog .district-list");
  const scroll = list?.scrollTop || 0;
  $("#dialog-inner").innerHTML = cityMapContent();
  $("#dialog .district-list").scrollTop = scroll;
  const focused = focusSelector && $("#dialog").querySelector(focusSelector);
  if (focused) focused.focus({ preventScroll: true });
}
function exploreHere() {
  if (mode === "city") return;
  resetSession("city", index, car);
  begin();
}
function activateButton(el) {
  if (!el || el.disabled) return;
  if (el.dataset.atlasLayer) {
    atlasLayer = el.dataset.atlasLayer;
    const places = atlasPlaces[atlasLayer];
    const here = currentPosition();
    const nearest = places.reduce((best,p) => Math.hypot(p.x-here.x,p.z-here.z) < Math.hypot(best.x-here.x,best.z-here.z) ? p : best);
    selectedPlace = mode === "lesson" && atlasLayer === "lesson" ? training.lesson.site.id : nearest.id;
    refreshAtlas('[data-atlas-layer="' + atlasLayer + '"]');
    $("#dialog .district-list .selected")?.scrollIntoView({ block: "nearest" });
    return;
  }
  const selected = el.dataset.selectDistrict || el.dataset.selectPlace || el.dataset.atlasPin;
  if (selected) {
    if (!atlasPlaces[atlasLayer].some(p => p.id === selected)) return;
    selectedPlace = selected;
    refreshAtlas(".district-option.selected");
    $("#dialog .district-list .selected")?.scrollIntoView({block:"nearest"});
    return;
  }
  if (el.dataset.startLesson !== undefined) {
    const i = Number(el.dataset.startLesson);
    if (!lessons[i]) return;
    closeModal(); resetSession("lesson", i); begin();
    return;
  }
  if (el.dataset.atmosphere) {
    if (!Object.hasOwn(atmospheres, el.dataset.atmosphere)) return;
    atmosphere = el.dataset.atmosphere;
    world?.setAtmosphere(atmosphere);
    dirty = true; persist(); updateUI(true);
    refreshAtlas('[data-atmosphere="' + atmosphere + '"]');
    return;
  }
  if (el.dataset.startDistrict) {
    if (!cityMap.districts.some(d => d.id === el.dataset.startDistrict)) return;
    cityDistrict = el.dataset.startDistrict;
    closeModal(); resetSession("city"); begin();
    message("ถึง" + cityMap.districts.find(d => d.id === cityDistrict).name + "แล้ว · ค้างเบรก เข้า D แล้วปลดเบรกมือเพื่อออกตัว");
    return;
  }
  if (el.dataset.destination) {
    const goal = atlasPlaces[atlasLayer].find(p => p.id === el.dataset.destination);
    if (!goal) return;
    closeModal(); exploreHere();
    navigation.select(goal, currentPosition());
    updateUI(true); message("นำทางไป" + goal.name + " · ตามเส้นสีเขียวบนแผนที่");
    return;
  }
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
    if (dialog.open) closeModal();
    if (el.dataset.mode === "city") exploreHere();
    else if (mode !== "lesson") resetSession("lesson");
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
    setView(isCloseup(view) && view === el.dataset.view ? "front" : el.dataset.view);
  }
}
document.addEventListener("click", (e) => {
  // The secondary finger may not produce a native click on iOS. A touch
  // action is handled on pointerup; suppress its possible compatibility click.
  const now = performance.now();
  while (handledTouches.length && now - handledTouches[0].time > 750) handledTouches.shift();
  if (e.pointerType === "touch" || e.sourceCapabilities?.firesTouchEvents || e.detail) {
    const match = handledTouches.findIndex(t =>
      Math.hypot(t.x - e.clientX, t.y - e.clientY) < 28 &&
      (e.pointerType !== "touch" || e.pointerId <= 0 || t.id === e.pointerId));
    if (match !== -1) {
      handledTouches.splice(match, 1);
      e.preventDefault();
      return;
    }
  }
  activateButton(e.target.closest("button, [data-atlas-pin]"));
});
function captureControl(e) {
  if (e.pointerType === "touch") {
    touchPointers.set(e.pointerId, { x: e.clientX, y: e.clientY, contact: null });
  }
  // The panel survives coach rerenders, gear changes and dragging off a control.
  try { panel.setPointerCapture(e.pointerId); } catch {}
}

function wheelPoint(e, box) {
  const x = 2 * (e.clientX - box.left) / box.width - 1;
  const y = 2 * (e.clientY - box.top) / box.height - 1;
  return { angle: Math.atan2(y, x), radius: Math.hypot(x, y) };
}

function moveWheel(e) {
  const drag = wheelDrag;
  if (drag.hub) {
    touchSteering = clamp(drag.start + (e.clientX - drag.x) / (drag.box.width * 0.46), -1, 1);
    return;
  }
  const point = wheelPoint(e, drag.box);
  if (point.radius < 0.22) {
    drag.angle = null;
    return;
  }
  if (drag.angle !== null) {
    const difference = point.angle - drag.angle;
    const turn = Math.atan2(Math.sin(difference), Math.cos(difference));
    touchSteering = clamp(touchSteering + turn / (maxRoadSteer * steeringRatio), -1, 1);
  }
  drag.angle = point.angle;
}

function releasePointer(e) {
  const id = e.pointerId;
  touchPointers.delete(id);
  let changed = pointers.delete(id);
  if (wheelDrag?.id === id) {
    wheelDrag = null;
    touchSteering = 0;
    changed = true;
  }
  if (headDrag?.id === id) {
    const tapped = e.type === "pointerup" && !headDrag.moved;
    const button = headDrag.button;
    const moved = headDrag.moved;
    viewport.classList.remove("looking");
    headDrag = null;
    if (e.type === "pointerup" && (button || moved)) handledTouches.push({ id, x:e.clientX, y:e.clientY, time:performance.now() });
    if (tapped && button) activateButton(button);
    else if (tapped && !walking() && (look.x || look.y)) setView("front");
  }
  const action = touchActions.get(id);
  if (action) {
    touchActions.delete(id);
    const r = action.bounds;
    if (e.type === "pointerup" && e.clientX >= r.left - 10 && e.clientX <= r.right + 10 &&
        e.clientY >= r.top - 10 && e.clientY <= r.bottom + 10) {
      handledTouches.push({ id, x: e.clientX, y: e.clientY, time: performance.now() });
      activateButton(action);
    }
  }
  if (changed) updateUI();
}

window.addEventListener("pointermove", (e) => {
  if (e.pointerType === "mouse" && e.buttons === 0) {
    releasePointer(e);
    return;
  }
  // A steering contact owns its gesture until release, even outside the wheel.
  if (wheelDrag?.id === e.pointerId) {
    moveWheel(e);
    return;
  }
  if (headDrag?.id !== e.pointerId) return;
  const dx = e.clientX - headDrag.x, dy = e.clientY - headDrag.y;
  if (!headDrag.moved && Math.hypot(dx, dy) < 5) return;
  headDrag.moved = true;
  view = "front";
  viewport.classList.add("looking");
  if (walking()) {
    explorer.look(headDrag.startYaw - dx / headDrag.width * 3.4, headDrag.startPitch + dy / headDrag.height * 2.2);
  } else {
    look.x = clamp(headDrag.startX - dx / (headDrag.width * 0.44), -1, 1);
    look.y = clamp(headDrag.startY - dy / (headDrag.height * 0.48), -1, 1);
  }
  dirty = true;
  updateView();
}, true);

document.addEventListener("pointerdown", (e) => {
  if (e.button !== 0) return;
  if (e.pointerType === "touch") {
    // A fresh tap must work immediately even when WebKit reuses an identifier.
    for (let n = handledTouches.length - 1; n >= 0; n--) {
      const tap = handledTouches[n];
      if (tap.id === e.pointerId || performance.now() - tap.time > 750 ||
          Math.hypot(tap.x - e.clientX, tap.y - e.clientY) < 28) handledTouches.splice(n, 1);
    }
  }
  const wheel = e.target.closest("#steering-pad, #cabin-wheel");
  const steeringZone = touchLayout.matches && e.target.closest(".wheel-control");
  if (wheel || steeringZone) {
    // The entire left-hand pad (including the padding around the rim) is
    // steering-only. Never fall through to head-look, including extra fingers.
    e.preventDefault();
    if (wheelDrag || !canOperate()) return;
    const box = (wheel || wheelPad).getBoundingClientRect();
    const point = wheelPoint(e, box);
    touchSteering = car.steer / maxRoadSteer;
    // The rim keeps its angular motion. Starting in the enlarged surround
    // uses a relative horizontal drag, avoiding sudden jumps to full lock.
    wheelDrag = { id: e.pointerId, box, angle: point.angle,
      hub: !wheel || point.radius < 0.43, start: touchSteering, x: e.clientX };
    captureControl(e);
    return;
  }
  const button = e.target.closest("button");
  const cabinButton = button?.closest("#cabin-controls, #mirror-hotspots");
  if (!button || (cabinButton && !isCloseup(view))) {
    if (ready && !isCloseup(view) && phase !== "paused" && !dialog.open && !headDrag && viewport.contains(e.target)) {
      e.preventDefault();
      const box = viewport.getBoundingClientRect();
      headDrag = { id: e.pointerId, x: e.clientX, y: e.clientY, startX: look.x, startY: look.y,
        startYaw: explorer.yaw, startPitch: explorer.pitch,
        button: cabinButton ? { dataset: { ...button.dataset } } : null,
        width: box.width, height: box.height, moved: false };
      captureControl(e);
    }
    return;
  }
  if (!button.dataset.hold) {
    // WebKit may omit a native click for a second finger while a pedal is held.
    if (e.pointerType === "touch" && (!e.isPrimary || pointers.size || wheelDrag || headDrag) &&
        !button.disabled && panel.contains(button) && (button.dataset.act || button.dataset.view || button.dataset.nav)) {
      e.preventDefault();
      touchActions.set(e.pointerId, { dataset: { ...button.dataset }, bounds: button.getBoundingClientRect() });
      captureControl(e);
    }
    return;
  }
  if (!canOperate()) return;
  e.preventDefault();
  const which = button.dataset.hold;
  if (which === "brake") brakeLock = false;
  pointers.set(e.pointerId, which);
  captureControl(e);
  if (!walking() && which === "gas" && brakeLock) message("ปล่อยเบรกเท้าที่ค้างไว้ก่อนเร่งรถ");
  updateUI();
});
for (const type of ["pointerup", "pointercancel"]) window.addEventListener(type, releasePointer, true);
panel.addEventListener("lostpointercapture", (e) => {
  // Ignore the old element relinquishing implicit capture to this stable panel.
  if (e.target === panel) releasePointer(e);
});
// Touch identifiers and pointer IDs are different on WebKit. Associate them at
// contact so an interrupted pedal can release while a second finger still steers.
window.addEventListener("touchstart", (e) => {
  for (const touch of e.changedTouches) {
    let closest, distance = 8;
    for (const point of touchPointers.values()) {
      const gap = Math.hypot(point.x - touch.clientX, point.y - touch.clientY);
      if (point.contact === null && gap < distance) { closest = point; distance = gap; }
    }
    if (closest) closest.contact = touch.identifier;
  }
}, { capture: true, passive: true });
function releaseEndedTouches(e) {
  for (const [id, point] of touchPointers) {
    const ended = Array.from(e.changedTouches).find(touch => touch.identifier === point.contact);
    if (ended || e.touches.length === 0) {
      releasePointer({ pointerId: id, type: ended && e.type === "touchend" ? "pointerup" : "touchcancel",
        clientX: ended?.clientX, clientY: ended?.clientY });
    }
  }
}
for (const type of ["touchend", "touchcancel"]) {
  window.addEventListener(type, releaseEndedTouches, { capture: true, passive: true });
}
for (const type of ["contextmenu", "selectstart", "dragstart"]) {
  document.addEventListener(type, (e) => {
    if (e.target.closest("[data-hold], #steering-pad, .wheel-control") ||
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
  "ShiftLeft", "ShiftRight",
]);
const shortcut = {
  KeyF: "interact",
  KeyN: "city-map",
  KeyB: "belt",
  KeyE: "engine",
  KeyH: "parking",
  KeyG: "gear-next",
  Digit1: "gear-P",
  Digit2: "gear-R",
  Digit3: "gear-N",
  Digit4: "gear-D",
  KeyV: "hazards",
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
    if (!walking() && (view !== "front" || look.x || look.y)) setView("front");
    else pause();
    return;
  }
  // Let the standard Space key activate a focused button.
  if (e.code === "Space" && e.target.closest("button")) return;
  if (motionKeys.has(e.code)) {
    if (e.code.startsWith("Shift") && !walking()) return;
    e.preventDefault();
    if (!e.repeat && canOperate()) {
      if (["KeyS", "ArrowDown", "Space"].includes(e.code)) brakeLock = false;
      if (!walking() && ["KeyW", "ArrowUp"].includes(e.code) && brakeLock)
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
window.addEventListener("pagehide", backgroundPause);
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
  $("#mirror-hotspots").innerHTML = ["rear", "left", "right"]
    .map(
      (name) =>
        `<button class="mirror-hotspot" data-surface="${name}" data-view="${name}" aria-label="ดู${viewNames[name]}" title="${viewNames[name]}"></button>`,
    )
    .join("");
  $("#cabin-controls").innerHTML =
    '<div id="cabin-wheel" data-surface="wheel" class="cabin-wheel" role="slider" tabindex="0" aria-label="พวงมาลัยรถ" aria-valuemin="-100" aria-valuemax="100" aria-valuenow="0"></div>' +
    '<button id="dash-console" data-surface="console" class="cabin-control" data-view="console" aria-label="ดูจอกลางรถ"></button>' +
    switches
      .map(
        ([action, label]) =>
          `<button data-act="${action}" data-surface="${action}" class="cabin-control" aria-label="${label}" title="${label}" aria-pressed="false"></button>`,
      )
      .join("");
  for (const el of $$("[data-surface]")) hotspots.set(el.dataset.surface, el);
}
function placeHotspots(projection) {
  for (const [name, el] of hotspots) {
    if (!projection || walking()) { el.hidden = true; continue; }
    const points = projectSurface(surfaces[name], projection);
    el.hidden = !points || (isCloseup(view) && name === "wheel");
    if (el.hidden) continue;
    const xs = points.map((p) => p[0]),
      ys = points.map((p) => p[1]);
    const x = Math.min(...xs),
      y = Math.min(...ys),
      w = Math.max(...xs) - x,
      h = Math.max(...ys) - y;
    el.style.left = 100 * x + "%";
    el.style.top = 100 * y + "%";
    el.style.width = 100 * w + "%";
    el.style.height = 100 * h + "%";
    if (name !== "wheel")
      el.style.clipPath =
        "polygon(" +
        points.map(([a, b]) => (100 * (a - x)) / w + "% " + (100 * (b - y)) / h + "%").join(",") +
        ")";
  }
}
function updateDiagnostics() {
  const line = $("#frame-stats");
  line.hidden = !diagnostics;
  $("#performance").setAttribute("aria-pressed", String(diagnostics));
  if (!diagnostics || !world) return;
  const { fps, ms, tier, calls, lastDraw } = world.stats;
  const idle = performance.now() / 1000 - lastDraw > 0.55;
  line.textContent =
    (idle ? "พักการเรนเดอร์" : fps ? fps.toFixed(1) + " FPS · " + ms.toFixed(1) + " ms" : "รอเฟรมต่อเนื่อง") +
    " · " +
    (viewport.dataset.renderer === "canvas" ? "Canvas" : ["Low", "Medium", "High"][tier]) +
    " · " +
    calls +
    (viewport.dataset.renderer === "canvas" ? " meshes" : " draws");
  for (const [name, value] of Object.entries({
    headYaw: head.yaw,
    headPitch: head.pitch,
    headZoom: head.zoom,
    carYaw: car.yaw,
    carX: car.x,
    carZ: car.z,
    steer: car.steer,
    frameMs: ms,
    fps,
    walkerX: explorer.x, walkerZ: explorer.z, walkerYaw: explorer.yaw, walkerPitch: explorer.pitch,
  }))
    viewport.dataset[name] = value.toFixed(5);
}
function resize() {
  if (!world) return;
  const rect = viewport.getBoundingClientRect();
  world.resize(Math.max(1, Math.round(rect.width)), Math.max(1, Math.round(rect.height)));
  dirty = true;
}
let lastFrame = 0;
function animate(ms) {
  requestAnimationFrame(animate);
  const time = ms / 1000,
    dt = lastFrame ? Math.min(0.32, time - lastFrame) : 0;
  lastFrame = time;
  if (!ready || document.hidden) return;
  if (dialog.open && modal !== "equipment" && !dirty) { world.idle(); return; }
  const driving = phase === "running";
  const advance = driving && (!dialog.open || modal === "equipment");
  const i = inputs();
  const target = viewTarget(view, look);
  easeHead(head, target, dt, reducedMotion.matches);
  const aimed = !isCloseup(view) || (Math.abs(head.yaw-target.yaw)<0.09 && Math.abs(head.pitch-target.pitch)<0.08);
  const observedView = aimed ? observedDirection(view, head) : "looking";
  if (advance) {
    let left = dt;
    while (left > 0 && phase === "running") {
      const step = Math.min(left, 1 / 60);
      left -= step;
      sessionTime += step;
      const oldBlocked = car.blocked;
      if (walking()) explorer.tick(step, {
        forward: i["walk-forward"], backward: i["walk-backward"], left:i["walk-left"], right:i["walk-right"], run:i["walk-run"],
      }, cityCanWalk, car);
      else car.tick(step, i);
      if (car.blocked && !oldBlocked && sessionTime - lastAdvice > 2.5) {
        message(mode === "city" ? "ถึงขอบถนนแล้ว · หยุดแล้วถอยกลับเข้าสู่ช่องทาง" : "ถึงขอบทางหรือกรวยแล้ว · หยุดรถและถอยออกอย่างช้า ๆ");
        lastAdvice = sessionTime;
      }
      if (mode === "lesson" && training.tick(step, car, i, observedView)) {
        dirty = true;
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
    if (mode !== "city" && car.kmh > 20.5 && sessionTime - lastAdvice > 5) {
      message("จำกัดความเร็ว 20 กม./ชม. · ถอนคันเร่งแล้วค่อย ๆ เบรก");
      lastAdvice = sessionTime;
    }
  }
  const traffic = mode === "lesson" ? training.traffic : null;
  const pedestrian = mode === "lesson" ? training.pedestrian : null;
  const pose = [
    view,
    explorer.mode, walking() && explorer.x.toFixed(3), walking() && explorer.z.toFixed(3), walking() && explorer.yaw.toFixed(4), walking() && explorer.pitch.toFixed(4),
    head.yaw.toFixed(4), head.pitch.toFixed(4), head.x.toFixed(4), head.y.toFixed(4), head.z.toFixed(4), head.zoom.toFixed(4), car.gear,
    (car.signal || car.hazards) && flashOn(time),
    traffic?.x.toFixed(2), traffic?.z.toFixed(2), pedestrian?.x.toFixed(2), pedestrian?.z.toFixed(2),
    car.x.toFixed(3),
    car.z.toFixed(3),
    car.yaw.toFixed(5),
  ].join("|");
  const dash = [
    view,
    car.steer.toFixed(3),
    Math.round(car.kmh),
    Math.round(car.rpm / 40),
    car.gear,
    car.engine,
    car.signal,
    car.hazards, car.parking, car.belt,
    car.signal || car.hazards ? flashOn(time) : false,
    car.x.toFixed(1), car.z.toFixed(1), car.yaw.toFixed(2),
  ].join("|");
  if (dirty || world.needsFrame(time) || pose !== poseKey || dash !== cabinKey) {
    const projection = world.render(car, view, time, dirty, head, pose, renderOptions());
    if (dirty || pose !== poseKey) placeHotspots(projection);
    poseKey = pose;
    if (!triedSoftware && viewport.dataset.renderer === "webgl" && world.stats.slowAtMinimum >= 4000 &&
        query.get("graphics") !== "webgl") {
      triedSoftware = true;
      void compareRenderers(world);
    }
  } else world.idle();
  if (dirty || dash !== cabinKey) {
    panel.classList.toggle("indicators-lit", Boolean(car.signal || car.hazards) && flashOn(time));
    const wheelValue = String(Math.round(100 * car.steer / maxRoadSteer));
    wheelPad.setAttribute("aria-valuenow", wheelValue);
    $("#cabin-wheel").setAttribute("aria-valuenow", wheelValue);
    wheelRim.style.transform = "rotate(" + car.wheelAngle + "rad)";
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
  world.setLesson(mode === "lesson" ? training : null);
  world.setAtmosphere(atmosphere);
  resize();
  placeHotspots(world.render(car, view, 0, true, head, "", renderOptions()));
}
async function compareRenderers(current) {
  // Prepare the replacement offscreen. Captured pointers, the active lesson and
  // the simulation live on the panel and continue during asynchronous loading.
  let candidate;
  try {
    const canvas = document.createElement("canvas");
    canvas.id = "world";
    canvas.setAttribute("aria-hidden", "true");
    const { createFallback } = await import("./fallback.js");
    candidate = await withLoadTimeout(createFallback(canvas), "Canvas comparison");
    if (document.hidden || current !== world || current.stats.slowAtMinimum < 4000) {
      triedSoftware = false;
      return;
    }
    const rect = viewport.getBoundingClientRect();
    candidate.resize(Math.max(1, Math.round(rect.width)), Math.max(1, Math.round(rect.height)));
    candidate.setLesson(mode === "lesson" ? training : null);
    candidate.setAtmosphere(atmosphere);
    candidate.render(car, view, performance.now() / 1000, true, head, poseKey, renderOptions());
    const start = performance.now();
    const projection = candidate.render(car, view, start / 1000, true, head, poseKey, renderOptions());
    // Include the cost of a fully refreshed set of mirrors in the trial.
    if (performance.now() - start > current.stats.ms * 0.72) return;
    $("#world").replaceWith(canvas);
    world = candidate;
    viewport.dataset.renderer = "canvas";
    placeHotspots(projection);
    current.dispose();
    dirty = true;
  } catch (error) {
    console.warn("DriveLab: could not compare renderers", error);
  } finally {
    if (candidate && candidate !== world) candidate.dispose?.();
  }
}
async function init() {
  buildHotspots();
  resetSession(query.get("map") === "bangkok" ? "city" : mode);
  const manager = new LoadingManager();
  const loaded = new Promise((resolve) => {
    manager.onLoad = resolve;
  });
  try {
    if (query.get("graphics") === "canvas") {
      const { createFallback } = await import("./fallback.js");
      world = await withLoadTimeout(createFallback($("#world")), "Canvas");
      firstFrame();
      viewport.dataset.renderer = "canvas";
    } else {
      world = createWorld($("#world"), manager);
      await withLoadTimeout(loaded, "WebGL assets");
      firstFrame();
      viewport.dataset.renderer = "webgl";
    }
  } catch (error) {
    world?.dispose?.();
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
  if (mode === "city") begin();
  viewport.classList.add("scene-ready");
  $("#startup-status").hidden = true;
  $("#world").addEventListener("webglcontextlost", (event) => {
    if (event.target !== $("#world")) return;
    event.preventDefault();
    backgroundPause();
    message("การแสดงผลหยุดชั่วคราว กำลังคืนภาพเมือง");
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
  $("#startup-title").textContent = "โหลดเมืองไม่สำเร็จ";
  $("#startup-detail").textContent = "ลองโหลดหน้าใหม่ หรือตรวจสอบการเชื่อมต่ออินเทอร์เน็ต";
  $("#startup-retry").hidden = false;
  $("#system-status").textContent = "โหลดไม่สำเร็จ";
});
