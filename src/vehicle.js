import { canDrive } from "./course.js";

export const maxRoadSteer = 0.57;
export const steeringRatio = 15;
export const wheelbase = 2.65;
export const flashOn = (time) => Math.floor(time / 0.34) % 2 === 0;

const levelGround = (_x, _z, y = 0) => y;

export const gears = ["P", "R", "N", "D"];
export const gearNames = {
  P: "จอด",
  R: "ถอยหลัง",
  N: "เกียร์ว่าง",
  D: "เดินหน้า",
};
const toward = (value, target, amount) =>
  value +
  Math.sign(target - value) * Math.min(Math.abs(target - value), amount);

export class Vehicle {
  constructor(setup = {}, collision = canDrive, groundHeight = levelGround) {
    this.collision = collision;
    this.groundHeight = groundHeight;
    Object.assign(
      this,
      {
        x: -2.7,
        y: 0,
        z: 55,
        yaw: 0,
        pitch: 0,
        speed: 0,
        steer: 0,
        gas: 0,
        brake: 0,
        engine: false,
        gear: "P",
        parking: true,
        belt: false,
        signal: "",
        hazards: false,
        rpm: 0,
        blocked: false,
        parkedSecurely: false,
      },
      setup,
    );
    this.rpm = this.engine ? 800 : 0;
  }

  get kmh() {
    return Math.abs(this.speed) * 3.6;
  }
  get stopped() {
    return Math.abs(this.speed) < 0.06;
  }

  get wheelAngle() {
    return this.steer * steeringRatio;
  }
  indicating(side) {
    return this.hazards || this.signal === side;
  }
  releaseControls() {
    this.steer = 0;
    this.gas = 0;
    this.brake = 0;
  }

  shift(gear, brakeDown) {
    if (!gears.includes(gear) || gear === this.gear) return;
    if (!this.stopped) return "หยุดรถให้สนิทก่อนเปลี่ยนตำแหน่งเกียร์";
    if (!brakeDown) return "เหยียบเบรกค้างไว้ แล้วจึงเลือกเกียร์";
    if (["D", "R"].includes(gear) && !this.belt)
      return "คาดเข็มขัดนิรภัยก่อนเข้าเกียร์ขับเคลื่อน";
    if (["D", "R"].includes(gear) && !this.engine)
      return "สตาร์ตเครื่องยนต์ก่อนเข้าเกียร์ขับเคลื่อน";
    this.parkedSecurely = gear === "P" && this.parking && brakeDown;
    this.gear = gear;
    this.speed = 0;
  }

  ignition(brakeDown) {
    if (this.engine) {
      if (!this.stopped || this.gear !== "P" || !this.parking)
        return "หยุดรถ ดึงเบรกมือ และเข้าเกียร์ P ก่อนดับเครื่อง";
    } else {
      if (!["P", "N"].includes(this.gear))
        return "เลือกเกียร์ P หรือ N ก่อนสตาร์ตเครื่อง";
      if (!brakeDown) return "เหยียบเบรกค้างไว้ขณะสตาร์ตเครื่อง";
    }
    this.engine = !this.engine;
    this.rpm = this.engine ? 950 : 0;
  }

  handbrake(brakeDown) {
    if (!this.stopped) return "หยุดรถให้สนิทก่อนใช้เบรกมือ";
    if (!brakeDown) return "เหยียบเบรกเท้าค้างไว้ก่อนเปลี่ยนสถานะเบรกมือ";
    this.parking = !this.parking;
    this.speed = 0;
  }

  seatbelt() {
    if (!this.stopped || (!this.parking && this.gear !== "P"))
      return "จอดรถให้ปลอดภัยก่อนปรับเข็มขัดนิรภัย";
    this.belt = !this.belt;
  }

  tick(dt, inputs = {}) {
    if (!Number.isFinite(dt) || dt <= 0) return;
    // Background-tab stalls must not jump over a barrier or a bridge ramp.
    dt = Math.min(dt, 0.25);
    this.brake = toward(this.brake, inputs.brake ? 1 : 0, dt * 6);
    this.gas = toward(this.gas, inputs.gas && !inputs.brake ? 1 : 0, dt * 2.6);
    const steerLimit = maxRoadSteer / (1 + Math.abs(this.speed) * 0.034);
    const steering =
      inputs.steering ?? (inputs.right ? 1 : 0) - (inputs.left ? 1 : 0);
    const returnRate = 0.88 + Math.min(0.95, Math.abs(this.speed) * 0.14);
    this.steer = toward(
      this.steer,
      Math.max(-steerLimit, Math.min(steerLimit, steering * maxRoadSteer)),
      dt * (steering === 0 ? returnRate : 1.35),
    );
    const direction = this.gear === "D" ? 1 : this.gear === "R" ? -1 : 0;
    let speed = this.speed;
    if (this.parking || this.gear === "P") speed = 0;
    else {
      if (this.engine && direction) {
        const limit = direction > 0 ? 13.9 : 3.4;
        const creep = Math.max(
          0,
          1 - Math.abs(speed) / (direction > 0 ? 1.18 : 0.85),
        );
        const drive =
          creep * 0.98 +
          this.gas *
            (direction > 0 ? 3.15 : 1.65) *
            Math.max(0, 1 - Math.abs(speed) / limit);
        speed += direction * drive * dt;
      }
      const resistance =
        0.115 + Math.abs(speed) ** 2 * 0.0022 + this.brake * 6.6;
      speed = toward(speed, 0, resistance * dt);
      if (this.brake > 0.8 && Math.abs(speed) < 0.065) speed = 0;
    }
    const yawChange = (speed * Math.tan(this.steer) * dt) / wheelbase;
    // Check the swept motion at a finer spacing than the narrowest barrier.
    // Retain the last supported level when roads cross above or below us.
    const steps = Math.max(1, Math.ceil(Math.abs(speed * dt) / 0.15), Math.ceil(Math.abs(yawChange) / 0.035));
    const stepYaw = yawChange / steps, distance = speed * dt / steps;
    this.blocked = false;
    for (let i = 0; i < steps && speed !== 0; i++) {
      const middleYaw = this.yaw + stepYaw * 0.5;
      const x = this.x + Math.sin(middleYaw) * distance;
      const z = this.z - Math.cos(middleYaw) * distance;
      const y = this.groundHeight(x, z, this.y);
      // A road may slope but cannot raise/lower the car discontinuously.
      const continuous = Number.isFinite(y) && Math.abs(y - this.y) <= 0.08 + Math.abs(distance) * 0.5;
      if (!continuous || !this.collision(x, z, this.yaw + stepYaw, y)) {
        this.blocked = true;
        speed = 0;
        break;
      }
      this.x = x;
      this.y = y;
      this.z = z;
      this.yaw += stepYaw;
    }
    const halfAxle = wheelbase / 2, sx = Math.sin(this.yaw) * halfAxle, sz = -Math.cos(this.yaw) * halfAxle;
    const front = this.groundHeight(this.x + sx, this.z + sz, this.y);
    const rear = this.groundHeight(this.x - sx, this.z - sz, this.y);
    if (Number.isFinite(front) && Number.isFinite(rear) && Math.abs(front - rear) < wheelbase * 0.5) {
      const pitch = Math.atan2(front - rear, wheelbase);
      this.pitch += (pitch - this.pitch) * (1 - Math.exp(-dt * 12));
    }
    this.speed = speed;
    const rpm = this.engine
      ? 780 + Math.min(2500, Math.abs(speed) * 103 + this.gas * 1450)
      : 0;
    this.rpm = toward(this.rpm, rpm, dt * 4000);
  }
}
