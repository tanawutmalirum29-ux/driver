import { inBox, targets } from "./course.js";

const mirrors = ["rear", "left", "right"];
const checked = (state, views) => views.every((view) => state.seen.has(view));
const lane = (car) => car.x < -0.5 && car.x > -4.9;
const step = (title, keys, tip, pass) => ({ title, keys, tip, pass });
const ready = { engine: true, belt: true };
const rolling = { ...ready, gear: "D", parking: false };
const stoppedIn = (car, target) =>
  car.stopped && car.brake > 0.65 && inBox(car.x, car.z, targets[target]);

export const lessons = [
  {
    title: "เตรียมพร้อมก่อนออกรถ",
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
  {
    title: "เลี้ยวซ้ายเข้าทางแยก",
    icon: "turn",
    minutes: 4,
    setup: { ...rolling, z: -15 },
    target: "turn",
    intro:
      "รถอยู่ในเกียร์ D ฝึกตรวจจุดอับสายตา ให้สัญญาณ และบังคับรถเลี้ยวซ้ายเข้าช่องทาง",
    steps: [
      step(
        "เช็กกระจกและจุดอับซ้าย",
        "M / J",
        "ค้างเบรก ตรวจทั้งกระจกหลังและกระจกซ้าย แล้วหันมองจุดอับด้านซ้าย กลับมองหน้าก่อนออกตัว",
        (c, s) =>
          checked(s, ["rear", "left", "shoulder-left"]) && s.view === "front",
      ),
      step(
        "เปิดไฟเลี้ยวซ้าย",
        "Z",
        "เมื่อแน่ใจว่าปลอดภัย เปิดไฟเลี้ยวซ้ายให้สัญญาณล่วงหน้าก่อนถึงทางแยก",
        (c) => !c.hazards && c.signal === "left" && c.z > -36,
      ),
      step(
        "เลี้ยวซ้ายด้วยความเร็วต่ำ",
        "A",
        "เข้าใกล้แยกด้วยความเร็วต่ำกว่า 15 กม./ชม. หมุนพวงมาลัยซ้ายเมื่อถึงปากทาง แล้วค่อย ๆ คืนพวงมาลัย",
        (c) =>
          c.x < -7 &&
          Math.sin(c.yaw) < -0.77 &&
          c.kmh < 15 &&
          !c.hazards && c.signal === "left",
      ),
      step(
        "คืนไฟเลี้ยวและจอดในช่อง",
        "Z / S",
        "ปิดไฟเลี้ยวเมื่อรถตั้งตรงตามเลนซ้าย แล้วหยุดในกรอบสีส้มบนถนนที่เลี้ยวเข้ามา",
        (c) => stoppedIn(c, "turn") && !c.signal && !c.hazards && Math.sin(c.yaw) < -0.85,
      ),
    ],
  },
  {
    title: "หยุดและตรวจทางที่ทางแยก",
    icon: "stop",
    minutes: 3,
    setup: { ...rolling, z: -6 },
    target: "line",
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
    icon: "parking",
    minutes: 4,
    setup: { ...ready, x: 16, z: 27 },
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
          Math.abs(c.x - 16) < 0.89 &&
          Math.abs(c.z - 40.9) < 1.3 &&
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
    icon: "gauge",
    minutes: 3,
    setup: { ...rolling, z: 55 },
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
    icon: "hazard",
    minutes: 3,
    setup: { ...rolling, x: 16, z: 34 },
    target: "refuge",
    intro: "จำลองรถขัดข้องในลานฝึก เคลื่อนรถเข้าพื้นที่พักรถ เปิดไฟฉุกเฉิน และจอดให้มั่นคง",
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
];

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
    this.traffic = index === 3 ? { x: -24, z: -44.7, yaw: Math.PI / 2 } : null;
    this.crossClear = false;
    this.violation = "";
  }
  get lesson() {
    return lessons[this.index];
  }
  get done() {
    return this.step >= this.lesson.steps.length;
  }
  observe(view, car, dt = 0) {
    if (this.view !== view) {
      this.view = view;
      this.viewHold = 0;
    }
    if (!mirrors.includes(view) && !view.startsWith("shoulder-")) return;
    this.viewHold += dt;
    // A tap through a mirror is not a meaningful observation.
    if (this.viewHold < 0.3) return;
    this.seen.add(view);
    if (
      this.index === 4 &&
      this.step === 2 &&
      mirrors.includes(view) &&
      car.gear === "R"
    )
      this.reverseScan = true;
  }
  tick(dt, car, inputs, view) {
    if (this.done || this.violation) return false;
    if (this.traffic && this.step >= 2) {
      this.traffic.x = Math.min(23, this.traffic.x + dt * 4.7);
      if (!this.crossClear && this.traffic.x >= 6.7) {
        this.crossClear = true;
        this.seen.clear();
        this.viewHold = 0;
      }
    }
    if (this.index === 3 && this.step < 3 && car.z - 2.17 < -35.92) {
      this.violation =
        this.step < 2
          ? "หน้ารถข้ามเส้นหยุดแล้ว ลองเบรกให้เร็วขึ้นและหยุดหลังเส้นสีขาว"
          : "รถออกจากจุดหยุดก่อนตรวจทางครบ ให้รถตัดผ่านไปก่อนแล้วมองซ้ายขวาอีกครั้ง";
      return false;
    }
    if (this.index === 5 && this.step === 1) {
      const onPace = car.gear === "D" && car.kmh >= 6 && car.kmh <= 10 && Math.abs(car.x + 2.7) < 1.15;
      this.paceTime = onPace ? this.paceTime + dt : 0;
    }
    if (this.index === 5 || this.index === 6) {
      const goal = targets[this.lesson.target];
      if (car.z < goal.z - goal.d / 2) {
        this.violation = "รถเลยกรอบจอดแล้ว ลองฝึกอีกครั้งและเริ่มเบรกให้เร็วขึ้น";
        return false;
      }
    }
    this.braking = inputs.brake;
    this.hold = inputs.brake && car.brake > 0.6 ? this.hold + dt : 0;
    this.atLine = stoppedIn(car, "line") ? this.atLine + dt : 0;
    this.observe(view, car, dt);
    if (this.index === 3 && this.step === 2 && !stoppedIn(car, "line")) {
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
