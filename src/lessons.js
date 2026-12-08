import { clearsCones, crosswalk, inBox, paceCones, pedestrianStride, stopLineZ, targets } from "./course.js";
import { cityCanDrive, cityMap } from "./city-map.js";

const mirrors = ["rear", "left", "right"];
const checked = (state, views) => views.every((view) => state.seen.has(view));
const lane = (car) => car.x < -0.5 && car.x > -4.9;
const step = (title, keys, tip, pass) => ({ title, keys, tip, pass });
const ready = { engine: true, belt: true };
const rolling = { ...ready, gear: "D", parking: false };
const stoppedIn = (car, target) =>
  car.stopped && car.brake > 0.65 && inBox(car.x, car.z, targets[target]);

const crossingSedan = {
  start: { x: -24, z: -44.7, yaw: Math.PI / 2 }, axis: "x", speed: 4.7, end: 23, clearAt: 6.7, movesAt: 2,
};
const oncomingSedan = {
  start: { x: 2.7, z: -72, yaw: Math.PI }, axis: "z", speed: 6.1, end: 12, clearAt: -32, movesAt: 3,
};

function turningLesson(side) {
  const right = side === "right";
  const direction = right ? 1 : -1;
  const label = right ? "ขวา" : "ซ้าย";
  const target = right ? "turnRight" : "turn";
  const signalKey = right ? "X" : "Z";
  const signalling = car => car.signal === side && !car.hazards;
  return {
    title: right ? "เลี้ยวขวาให้ทางรถสวน" : "เลี้ยวซ้ายเข้าทางแยก",
    site: right ? "right-turn" : "left-turn", icon: "turn", minutes: right ? 5 : 4,
    setup: { ...rolling, z: 0 }, target, turn: side,
    trafficRoute: right ? oncomingSedan : null,
    intro: right
      ? "เข้าหาป้ายหยุด รอให้รถสวนผ่านทางแยก แล้วเลี้ยวขวาเข้าช่องซ้ายของถนนปลายทาง"
      : "ตรวจด้านซ้ายเผื่อรถสองล้อ ชะลอก่อนถึงป้ายหยุด มองทางออก แล้วเลี้ยวเข้าช่องซ้าย",
    steps: [
      step("ตรวจกระจกและจุดอับ" + label, right ? "M / L" : "M / J",
        "ค้างเบรก ตรวจกระจกหลังและกระจก" + label + " เหลือบดูจุดอับด้าน" + label + " เผื่อมีรถสองล้ออยู่ข้างคัน แล้วกลับมองหน้า",
        (c, s) => s.braking && checked(s, ["rear", side, "shoulder-" + side]) && s.view === "front"),
      step("เปิดไฟเลี้ยว" + label + "ล่วงหน้า", signalKey,
        "ให้สัญญาณตั้งแต่จุดเตรียมรถก่อนเคลื่อนเข้าใกล้แยก",
        c => signalling(c) && c.gear === "D"),
      step("ชะลอและหยุดก่อนเส้นสีขาว", "W / S",
        "รักษาเลนซ้าย ผ่อนคันเร่งก่อนถึงป้ายหยุด แล้วเบรกให้รถนิ่งโดยหน้ารถอยู่ก่อนเส้น",
        (c, s) => signalling(c) && s.atLine >= 1),
      step(right ? "รอรถสวนผ่าน แล้วตรวจทางอีกครั้ง" : "ตรวจทางแยกและมองทางออกซ้าย", "J / L / K",
        right ? "ค้างเบรกให้รถสีเงินผ่านไปก่อน มองทางซ้าย ตรวจจุดอับขวาซ้ำ แล้วมองช่องที่จะเข้าก่อนกลับมองหน้า"
          : "ค้างเบรก มองขวาหารถตัดผ่าน ตรวจจุดอับซ้ายซ้ำ เผื่อรถสองล้อเข้ามาขณะรอ แล้วมองช่องปลายทางก่อนกลับมองหน้า",
        (c, s) => stoppedIn(c, "line") && signalling(c) && (!right || s.crossClear) &&
          checked(s, [right ? "road-left" : "road-right", "shoulder-" + side]) && s.view === "front"),
      step("เลี้ยว" + label + "เข้าช่องซ้าย", right ? "D" : "A",
        "เมื่อทางว่าง ปล่อยเบรก มองแนวช่องปลายทางแล้วค่อย ๆ หมุนพวงมาลัย" + label +
        " แบบฝึกนี้กำหนดความเร็วในโค้งไม่เกิน 15 กม./ชม.",
        c => c.gear === "D" && signalling(c) && c.kmh <= 15 && direction * c.x > 7 &&
          direction * Math.sin(c.yaw) > 0.8 && Math.abs(c.z - targets[target].z) <= 2.1),
      step("คืนพวงมาลัย ปิดไฟเลี้ยว และจอดในกรอบ", signalKey + " / S",
        "เมื่อรถเริ่มตรง ให้ประคองพวงมาลัยกลับกึ่งกลาง ยกเลิกไฟเลี้ยว แล้วใช้เบรกเท้าหยุดในกรอบฝึก",
        c => stoppedIn(c, target) && !c.signal && !c.hazards && Math.abs(c.steer) < 0.08 &&
          direction * Math.sin(c.yaw) > 0.95),
    ],
  };
}

export const lessons = [
  {
    title: "เตรียมพร้อมก่อนออกรถ",
    site: "cabin",
    icon: "key",
    minutes: 2,
    setup: {},
    intro: "ทำความคุ้นเคยกับห้องโดยสาร และฝึกลำดับการเตรียมรถก่อนออกตัว",
    steps: [
      step(
        "คาดเข็มขัดนิรภัย",
        "B",
        "คาดเข็มขัดให้แนบตัวก่อนสตาร์ตเครื่อง",
        (c) => c.belt,
      ),
      step(
        "ตรวจดูกระจกทั้ง 3 บาน",
        "M",
        "ตรวจภาพกระจกหลัง กระจกซ้าย และกระจกขวาทีละบาน แล้วกลับมองทางข้างหน้า",
        (c, s) => checked(s, mirrors) && s.view === "front",
      ),
      step(
        "เหยียบเบรกค้างไว้",
        "S",
        "ใช้เท้าขวาเหยียบเบรกค้างไว้ บนหน้าจอเลือกค้างเบรกเพื่อให้เลือกเกียร์หรือสตาร์ตเครื่องได้ด้วยนิ้วเดียว",
        (c, s) => s.hold >= 0.45,
      ),
      step(
        "สตาร์ตเครื่องยนต์",
        "E",
        "ตรวจว่าอยู่เกียร์ P เหยียบเบรกค้างไว้ แล้วสตาร์ตเครื่องยนต์",
        (c, s) => c.engine && c.gear === "P" && c.belt && s.braking,
      ),
    ],
  },
  {
    title: "ออกตัวและหยุดรถ",
    site: "start-stop",
    icon: "gauge",
    minutes: 3,
    setup: { ...ready },
    target: "stop",
    intro:
      "เริ่มในเกียร์ P พร้อมเบรกมือ ฝึกให้รถคืบ เร่งอย่างนุ่มนวล แล้วเบรกจอดในกรอบสีส้ม",
    steps: [
      step(
        "เหยียบเบรกแล้วเข้าเกียร์ D",
        "S + 4",
        "รถสตาร์ตแล้ว ใช้เท้าขวาเหยียบเบรกค้าง จากนั้นเลือก D เพื่อเดินหน้า",
        (c, s) => c.gear === "D" && s.braking,
      ),
      step(
        "ปลดเบรกมือ",
        "H",
        "เหยียบเบรกเท้าค้างไว้ แล้วปลดเบรกมือ",
        (c, s) => !c.parking && s.braking,
      ),
      step(
        "ออกตัวให้ถึง 10 กม./ชม.",
        "W",
        "ตรวจทางข้างหน้า ค่อย ๆ ปล่อยเบรกให้รถคืบ แล้วใช้เท้าขวาแตะคันเร่ง รักษาเลนซ้าย",
        (c) => c.gear === "D" && c.kmh >= 10 && c.kmh <= 20 && lane(c),
      ),
      step(
        "เบรกจอดในกรอบสีส้ม",
        "S",
        "ถอนคันเร่งแล้วเลื่อนเท้าขวามาเหยียบเบรก ให้รถหยุดนิ่งในกรอบสีส้มกลางเลน",
        (c) => stoppedIn(c, "stop"),
      ),
    ],
  },
  turningLesson("left"),
  {
    title: "หยุดและตรวจทางที่ทางแยก",
    site: "junction",
    icon: "stop",
    minutes: 3,
    setup: { ...rolling, z: -6 },
    target: "line",
    trafficRoute: crossingSedan,
    intro:
      "หยุดก่อนเส้นที่ป้ายหยุด ให้ทางรถที่ขับตัดผ่าน แล้วตรวจซ้ายขวาก่อนขับตรงผ่านแยก",
    steps: [
      step(
        "เข้าใกล้ป้ายหยุดในเลนซ้าย",
        "W",
        "ประคองรถในเลนซ้าย ไปทางป้าย STOP ด้วยความเร็วไม่เกิน 15 กม./ชม.",
        (c) => c.z < -18 && c.z > -30 && c.kmh <= 15 && lane(c),
      ),
      step(
        "หยุดนิ่งก่อนเส้นหยุด",
        "S",
        "ถอนคันเร่งและเหยียบเบรก ให้หน้ารถอยู่ก่อนเส้นสีขาว แล้วหยุดนิ่งอย่างน้อย 1 วินาที",
        (c, s) => s.atLine >= 1,
      ),
      step(
        "ให้ทางและตรวจซ้ายขวา",
        "J / L",
        "ค้างเบรกให้รถสีเงินผ่านไปก่อน เมื่อทางว่าง หันตรวจซ้ายและขวาอีกครั้ง แล้วกลับมองทางข้างหน้า",
        (c, s) =>
          s.crossClear &&
          stoppedIn(c, "line") &&
          checked(s, ["shoulder-left", "shoulder-right"]) &&
          s.view === "front",
      ),
      step(
        "ขับตรงผ่านทางแยก",
        "W",
        "เมื่อทางว่าง กลับมองหน้า ปล่อยเบรกแล้วขับตรงผ่านแยกโดยรักษาเลนซ้าย",
        (c) => c.z < -52 && lane(c) && c.gear === "D",
      ),
    ],
  },
  {
    title: "ถอยเข้าช่องและจอดรถ",
    site: "parking",
    icon: "parking",
    minutes: 4,
    setup: { ...ready, x: 0 },
    target: "bay",
    intro:
      "ช่องจอดอยู่ตรงด้านหลังรถ ตรวจรอบคัน ถอยช้า ๆ เข้าช่อง แล้วจอดรถให้มั่นคง",
    steps: [
      step(
        "ตรวจด้านหลังและรอบรถ",
        "M / J / L",
        "ตรวจทั้งสามกระจกและหันมองทั้งสองข้างก่อนถอย กลับมองทางข้างหน้าเมื่อพร้อม",
        (c, s) =>
          checked(s, [...mirrors, "shoulder-left", "shoulder-right"]) &&
          s.view === "front",
      ),
      step(
        "เลือก R และปลดเบรกมือ",
        "S + 2 / H",
        "เหยียบเบรกค้าง เลือก R แล้วปลดเบรกมือ ตรวจทิศทางอีกครั้งก่อนปล่อยเบรก",
        (c, s) => c.gear === "R" && !c.parking && s.braking,
      ),
      step(
        "ถอยช้า ๆ แล้วหยุดในช่อง",
        "M / S",
        "ใช้จอกลางช่วยกะระยะ สลับดูกระจกและรอบรถ ค่อย ๆ ปล่อยเบรกให้รถถอยตรงด้วยความเร็วเดินเท้า แล้วเหยียบเบรกเมื่อทั้งคันอยู่ในกรอบ",
        (c, s) =>
          stoppedIn(c, "bay") &&
          Math.abs(c.x - targets.bay.x) < 0.89 &&
          Math.abs(c.z - targets.bay.z) < 1.3 &&
          Math.cos(c.yaw) > 0.97 &&
          s.reverseScan,
      ),
      step(
        "ดึงเบรกมือแล้วเข้าเกียร์ P",
        "H / 1",
        "ค้างเบรกเท้า ดึงเบรกมือ แล้วเข้าเกียร์ P ก่อนปล่อยเท้าออกจากแป้นเบรก",
        (c, s) =>
          c.gear === "P" &&
          c.parking &&
          c.parkedSecurely &&
          c.stopped &&
          inBox(c.x, c.z, targets.bay),
      ),
    ],
  },
  {
    title: "รักษาความเร็วในช่องกรวย",
    site: "pace",
    icon: "gauge",
    minutes: 3,
    setup: { ...rolling },
    target: "stop",
    intro: "ประคองรถกลางช่องกรวย รักษาความเร็ว 6–10 กม./ชม. ให้ต่อเนื่อง แล้วหยุดในกรอบปลายทาง",
    steps: [
      step("ตรวจกระจกหลังก่อนปล่อยเบรก", "M / K",
        "เหยียบเบรก ดูกระจกหลัง แล้วแตะภาพเพื่อกลับมองหน้า",
        (c, s) => s.braking && checked(s, ["rear"]) && s.view === "front"),
      step("รักษา 6–10 กม./ชม. นาน 3 วินาที", "W / S",
        "ปล่อยเบรก แตะคันเร่งสั้น ๆ แล้วผ่อน รักษารถให้อยู่กลางช่องกรวย หากออกนอกช่วงให้เริ่มจับเวลาใหม่",
        (c, s) => s.paceTime >= 3),
      step("เบรกหยุดในกรอบปลายทาง", "S",
        "มองกรอบสีส้มข้างหน้า ถอนคันเร่งแล้วเบรกจนรถหยุดในกรอบ",
        (c) => c.gear === "D" && lane(c) && stoppedIn(c, "stop")),
    ],
  },
  {
    title: "จอดรถเมื่อรถขัดข้อง",
    site: "refuge",
    icon: "hazard",
    minutes: 3,
    setup: { ...rolling, x: 0 },
    target: "refuge",
    intro: "คืบเข้าจุดพักรถริมถนนสีลม เปิดไฟฉุกเฉิน และจอดให้มั่นคง",
    steps: [
      step("หยุดในกรอบพื้นที่พักรถ", "W / S",
        "ปล่อยเบรกแล้วคืบเข้ากรอบสีส้มด้านหน้า ใช้เบรกเท้าหยุดรถในกรอบ",
        (c) => c.gear === "D" && stoppedIn(c, "refuge")),
      step("เปิดไฟฉุกเฉิน", "V",
        "ค้างเบรก แตะปุ่มสามเหลี่ยมระหว่างช่องแอร์ ตรวจลูกศรเขียวกะพริบทั้งสองข้างบนหน้าปัด",
        (c) => c.hazards && stoppedIn(c, "refuge")),
      step("ดึงเบรกมือแล้วเข้าเกียร์ P", "H / 1",
        "เหยียบเบรก ดึงเบรกมือ แล้วเลือก P โดยเปิดไฟฉุกเฉินไว้",
        (c) => c.hazards && c.parking && c.gear === "P" && c.parkedSecurely && inBox(c.x, c.z, targets.refuge)),
      step("ดับเครื่องโดยเปิดไฟฉุกเฉินไว้", "E",
        "แตะปุ่ม START / STOP ใต้จอกลางหลังจอดเรียบร้อย ไฟฉุกเฉินยังทำงานได้เมื่อดับเครื่อง",
        (c) => !c.engine && c.hazards && c.parking && c.gear === "P" && inBox(c.x, c.z, targets.refuge)),
    ],
  },
  turningLesson("right"),
  {
    title: "ให้ทางคนข้ามทางม้าลาย",
    site: "zebra",
    icon: "eye", minutes: 3,
    setup: { ...rolling, x: -2.5 }, target: "crossExit", crossing: true,
    intro: "มีคนรอข้ามถนนตรงทางเข้าตลาดจตุจักร ฝึกชะลอ หยุดเว้นทางให้คนข้าม และตรวจสองฝั่งก่อนออกตัว",
    steps: [
      step("ชะลอและหยุดก่อนทางม้าลาย", "W / S",
        "มองคนที่รอริมทาง ผ่อนคันเร่ง ค่อย ๆ เบรกให้หน้ารถหยุดก่อนเส้นสีขาวในช่องของเรา",
        (c, s) => c.gear === "D" && s.atLine >= 1),
      step("ค้างเบรกให้คนข้ามพ้นถนน", "S",
        "สังเกตคนเดินจากซ้ายไปขวา ค้างเบรกอยู่หลังเส้นจนคนเดินถึงฝั่งตรงข้าม",
        (c, s) => s.crossClear && stoppedIn(c, "crossWait")),
      step("ตรวจทั้งสองฝั่งก่อนออกตัว", "J / L / K",
        "ตรวจริมทางทั้งซ้ายและขวาอีกครั้ง เผื่อมีคนตามมา กลับมองข้างหน้าก่อนปล่อยเบรก",
        (c, s) => stoppedIn(c, "crossWait") && checked(s, ["road-left", "road-right"]) && s.view === "front"),
      step("ผ่านทางม้าลายแล้วจอดในกรอบฝึก", "W / S",
        "เมื่อทางว่าง ปล่อยเบรก ขับตรงในเลนซ้ายให้พ้นทางข้าม แล้วหยุดในกรอบปลายทาง",
        c => c.gear === "D" && stoppedIn(c, "crossExit") && Math.cos(c.yaw) > 0.95),
    ],
  },
].map(lesson => {
  const site = cityMap.lessonSites[lesson.site];
  const start = site.frame.toWorld({ x: -2.7, z: 0, ...lesson.setup });
  return { ...lesson, site, setup: { ...lesson.setup, ...start } };
});

export class Training {
  constructor(index) {
    this.index = index;
    this.step = 0;
    this.seen = new Set();
    this.hold = 0;
    this.atLine = 0;
    this.paceTime = 0;
    this.braking = false;
    this.view = "front";
    this.viewHold = 0;
    this.reverseScan = false;
    this.frame = this.lesson.site.frame;
    this.goals = Object.fromEntries(Object.entries(targets).map(([key, box]) =>
      [key, { ...box, ...this.frame.toWorld(box) }]));
    this.cones = this.lesson.site.id === "pace" ? paceCones.map(p => this.frame.toWorld(p)) : [];
    this.trafficLocal = this.lesson.trafficRoute ? { ...this.lesson.trafficRoute.start } : null;
    this.traffic = this.trafficLocal && this.frame.toWorld(this.trafficLocal);
    this.pedestrianX = crosswalk.startX;
    this.pedestrian = this.lesson.crossing ? this.crossingPerson() : null;
    this.crossClear = false;
    this.violation = "";
  }
  get lesson() {
    return lessons[this.index];
  }
  canDrive(x, z, yaw) {
    return cityCanDrive(x, z, yaw) && clearsCones(x, z, yaw, this.cones);
  }
  crossingPerson() {
    return { ...this.frame.toWorld({ x: this.pedestrianX, z: crosswalk.z }),
      stride: pedestrianStride(this.pedestrianX) };
  }
  get goal() { return this.goals[this.target]; }
  get target() {
    if (this.lesson.site.id === "junction" && this.step >= 3) return "through";
    if (this.lesson.turn && this.step <= 3) return "line";
    if (this.lesson.crossing && this.step <= 2) return "crossWait";
    return this.lesson.target;
  }
  get done() {
    return this.step >= this.lesson.steps.length;
  }
  observe(view, car, dt = 0) {
    if (this.view !== view) {
      this.view = view;
      this.viewHold = 0;
    }
    if (!mirrors.includes(view) && !view.startsWith("shoulder-") && !view.startsWith("road-")) return;
    this.viewHold += dt;
    // A tap through a mirror is not a meaningful observation.
    if (this.viewHold < 0.3) return;
    this.seen.add(view);
    if (view.startsWith("shoulder-")) this.seen.add(view.replace("shoulder-", "road-"));
    if (
      this.index === 4 &&
      this.step === 2 &&
      mirrors.includes(view) &&
      car.gear === "R"
    )
      this.reverseScan = true;
  }
  tick(dt, vehicle, inputs, view) {
    if (this.done || this.violation) return false;
    // Read the live transmission and pedal state, but judge lane position and
    // heading relative to this street (including when its heading wraps at π).
    const car = Object.assign(Object.create(vehicle), this.frame.toLocal(vehicle));
    if (Math.hypot(car.x, car.z) > 115) {
      this.violation = "รถออกห่างจากจุดฝึกแล้ว กดฝึกอีกครั้งเพื่อกลับไปเริ่มที่ถนนเดิม";
      return false;
    }
    const { trafficRoute, turn, crossing } = this.lesson;
    if (trafficRoute && this.step >= trafficRoute.movesAt) {
      const axis = trafficRoute.axis;
      this.trafficLocal[axis] = Math.min(trafficRoute.end, this.trafficLocal[axis] + dt * trafficRoute.speed);
      this.traffic = this.frame.toWorld(this.trafficLocal);
      if (!this.crossClear && this.trafficLocal[axis] >= trafficRoute.clearAt) {
        this.crossClear = true;
        this.seen.clear();
        this.viewHold = 0;
      }
    }
    if (crossing && this.step >= 1) {
      this.pedestrianX = Math.min(crosswalk.endX, this.pedestrianX + dt * 1.45);
      this.pedestrian = this.crossingPerson();
      this.crossClear = this.pedestrianX >= crosswalk.endX;
    }
    const frontZ = car.z - 2.17 * Math.cos(car.yaw);
    if (turn) {
      const direction = turn === "left" ? -1 : 1;
      if (this.step <= 1 && car.z < -12) {
        this.violation = "รถเข้าใกล้แยกก่อนเตรียมเลี้ยว ลองตรวจกระจกและให้สัญญาณตั้งแต่จุดเริ่ม";
      } else if (this.step <= 3 && frontZ < stopLineZ) {
        this.violation = this.step < 3 ? "หน้ารถข้ามเส้นหยุดแล้ว ลองผ่อนคันเร่งและเบรกให้เร็วขึ้น"
          : "รถออกจากจุดหยุดก่อนตรวจทางครบ ค้างเบรกให้ทางว่างแล้วตรวจซ้ายขวาอีกครั้ง";
      } else if (this.step === 4 && car.kmh > 15 && frontZ < stopLineZ) {
        this.violation = "เข้าโค้งเร็วเกินเป้าของแบบฝึก ลองลดความเร็วก่อนเริ่มหมุนพวงมาลัย";
      } else if (this.step >= 4 && (direction * car.x < -7 ||
          (direction * car.x > 9 && direction * (car.z + 42) > 0))) {
        this.violation = "รถเข้าผิดช่อง ลองมองช่องซ้ายของถนนปลายทางก่อนเริ่มเลี้ยว";
      } else if (this.step >= 4 && (car.z < -50 || direction * (car.x - targets[this.lesson.target].x) > targets[this.lesson.target].w / 2 + 1)) {
        this.violation = "รถเลยช่องจอดของบทเลี้ยวแล้ว ลองตามแนวโค้งเข้าหากรอบปลายทาง";
      }
    }
    if (crossing && this.step <= 2 && frontZ < crosswalk.stopZ) {
      this.violation = this.step === 0 ? "หน้ารถข้ามเส้นแล้ว ลองเริ่มเบรกตั้งแต่เห็นทางม้าลาย"
        : "รถออกก่อนคนข้ามพ้นหรือตรวจทางครบ ลองค้างเบรกหลังเส้นจนพร้อม";
    }
    if (crossing && this.step === 3 && car.z < targets.crossExit.z - targets.crossExit.d / 2) {
      this.violation = "รถเลยกรอบหลังทางข้ามแล้ว ลองเริ่มเบรกหลังรถพ้นทางม้าลาย";
    }
    if (this.violation) return false;
    if (this.index === 3 && this.step < 3 && frontZ < stopLineZ) {
      this.violation =
        this.step < 2
          ? "หน้ารถข้ามเส้นหยุดแล้ว ลองเบรกให้เร็วขึ้นและหยุดหลังเส้นสีขาว"
          : "รถออกจากจุดหยุดก่อนตรวจทางครบ ให้รถตัดผ่านไปก่อนแล้วมองซ้ายขวาอีกครั้ง";
      return false;
    }
    if (this.index === 5 && this.step === 1) {
      const onPace = car.z <= 0 && car.z >= targets.stop.z && car.gear === "D" && car.kmh >= 6 && car.kmh <= 10 && Math.abs(car.x + 2.7) < 1.15;
      this.paceTime = onPace ? this.paceTime + dt : 0;
    }
    if (this.index === 1 || this.index === 5 || this.index === 6) {
      const goal = targets[this.lesson.target];
      if (car.z < goal.z - goal.d / 2) {
        this.violation = "รถเลยกรอบจอดแล้ว ลองฝึกอีกครั้งและเริ่มเบรกให้เร็วขึ้น";
        return false;
      }
    }
    this.braking = inputs.brake;
    this.hold = inputs.brake && car.brake > 0.6 ? this.hold + dt : 0;
    this.atLine = stoppedIn(car, crossing ? "crossWait" : "line") ? this.atLine + dt : 0;
    this.observe(view, car, dt);
    const scanningAtLine = (this.index === 3 && this.step === 2) || (turn && this.step === 3) || (crossing && this.step === 2);
    if (scanningAtLine && !stoppedIn(car, crossing ? "crossWait" : "line")) {
      this.seen.clear();
      this.viewHold = 0;
    }
    if (!this.lesson.steps[this.step].pass(car, this)) return false;
    this.step++;
    this.hold = 0;
    this.viewHold = 0;
    this.seen.clear();

    return true;
  }
}
