// A person moves in the same metre coordinates as Vehicle: north is -Z,
// positive yaw turns right. This model has no browser or renderer dependencies.
export const walkingRadius = 0.28;
export const walkingSpeed = 1.65;
export const runningSpeed = 3.4;
export const entryRange = 2.6;
const carHalfWidth = 0.96;
const carHalfLength = 2.3;
const doorAhead = 0.15;
const tau = Math.PI * 2;
const clamp = (n, a, b) => Math.max(a, Math.min(b, n));
const freeSpace = () => true;
const levelGround = (_x, _z, y = 0) => y;
const finitePose = (p) => p && [p.x, p.z, p.yaw].every(Number.isFinite);

function toWorld(car, side, ahead) {
  const sin = Math.sin(car.yaw), cos = Math.cos(car.yaw);
  return { x: car.x + cos * side + sin * ahead, y: (car.y || 0) + Math.sin(car.pitch || 0) * ahead,
    z: car.z + sin * side - cos * ahead };
}

function toLocal(car, x, z) {
  const dx = x - car.x, dz = z - car.z;
  const sin = Math.sin(car.yaw), cos = Math.cos(car.yaw);
  return { side: dx * cos + dz * sin, ahead: dx * sin - dz * cos };
}

/** The right front door by default; side=-1 selects the passenger door. */
export function driverDoor(car, side = 1) {
  return toWorld(car, Math.sign(side || 1) * carHalfWidth, doorAhead);
}

/** Circular person versus the oriented body of the parked vehicle. */
export function overlapsParkedCar(x, z, car, radius = walkingRadius, y = car?.y || 0) {
  if (!finitePose(car)) return false;
  if (y >= (car.y || 0) + 1.8 || y + 1.8 <= (car.y || 0)) return false;
  const local = toLocal(car, x, z);
  const dx = Math.max(0, Math.abs(local.side) - carHalfWidth);
  const dz = Math.max(0, Math.abs(local.ahead) - carHalfLength);
  return dx * dx + dz * dz < radius * radius;
}

// Sampling is finer than the player's radius, so a frame hitch cannot skip a
// thin obstacle. canWalk must test the supplied circular footprint, not a point.
function clearSegment(a, b, canWalk, radius = walkingRadius, car = null, groundHeight = levelGround) {
  const distance = Math.hypot(b.x - a.x, b.z - a.z);
  const count = Math.max(1, Math.ceil(distance / 0.08));
  let y = a.y || 0;
  for (let i = 0; i <= count; i++) {
    const fraction = i / count;
    const x = a.x + (b.x - a.x) * fraction;
    const z = a.z + (b.z - a.z) * fraction;
    const nextY = groundHeight(x, z, y);
    if (!Number.isFinite(nextY) || Math.abs(nextY - y) > 0.18 || !canWalk(x, z, radius, nextY) ||
        (car && overlapsParkedCar(x, z, car, radius, nextY))) return null;
    y = nextY;
  }
  return { y };
}

/**
 * Separate walking state leaves the parked Vehicle object in place.
 *
 * canWalk(x, z, radius, currentY) is supplied by the active map. Input amounts accept
 * booleans or values from 0 to 1 for a touch joystick. turn() uses radians.
 */
export class Explorer {
  constructor(groundHeight = levelGround) {
    this.mode = "driving";
    this.x = 0;
    this.y = 0;
    this.z = 0;
    this.yaw = 0;
    this.pitch = 0;
    this.height = 1.67;
    this.radius = walkingRadius;
    this.distance = 0;
    this.speed = 0;
    this.moving = false;
    this.blocked = false;
    this.surfaceTest = freeSpace;
    this.groundHeight = groundHeight;
  }

  get observer() {
    return { x: this.x, y: this.y, z: this.z, yaw: this.yaw, pitch: this.pitch, height: this.height };
  }

  get kmh() { return this.speed * 3.6; }

  setGroundHeight(groundHeight = levelGround) {
    this.groundHeight = groundHeight;
  }

  reset(car) {
    this.mode = "driving";
    this.moving = this.blocked = false;
    this.distance = this.speed = 0;
    this.pitch = 0;
    this.surfaceTest = freeSpace;
    if (finitePose(car)) {
      this.x = car.x;
      this.y = car.y || 0;
      this.z = car.z;
      this.yaw = car.yaw;
    }
  }

  exit(car, canWalk = freeSpace) {
    if (this.mode === "walking") return { ok: false, message: "คุณอยู่นอกรถแล้ว" };
    if (!finitePose(car)) return { ok: false, message: "ยังไม่พร้อมลงจากรถ" };
    if (!car.stopped) return { ok: false, message: "หยุดรถให้สนิทก่อนลงจากรถ" };
    if (car.gear !== "P" || !car.parking)
      return { ok: false, message: "เข้าเกียร์ P และดึงเบรกมือก่อนลงจากรถ" };

    // Prefer the driver's door; a blocked side may use the front passenger
    // door. Check the whole exit path, so this cannot jump through a wall.
    let position;
    for (const side of [1, -1]) {
      const door = driverDoor(car, side);
      for (const offset of [0, 0.48, -0.48]) {
        const candidate = toWorld(car, side * 1.62, doorAhead + offset);
        const trace = clearSegment(door, candidate, canWalk, this.radius, null, this.groundHeight);
        if (trace && !overlapsParkedCar(candidate.x, candidate.z, car, this.radius, trace.y)) {
          position = { ...candidate, y: trace.y };
          break;
        }
      }
      if (position) break;
    }
    if (!position)
      return { ok: false, message: "พื้นที่ข้างประตูถูกกีดขวาง ย้ายรถไปจุดที่มีที่ว่างก่อนลง" };

    this.x = position.x;
    this.y = position.y;
    this.z = position.z;
    this.yaw = Math.atan2(car.x - this.x, this.z - car.z);
    this.pitch = -0.1;
    this.mode = "walking";
    this.speed = 0;
    this.moving = this.blocked = false;
    this.surfaceTest = canWalk;
    car.releaseControls?.();
    car.gas = car.brake = car.steer = car.speed = 0;
    car.belt = false;
    return { ok: true, message: "ลงรถแล้ว เดินสำรวจได้ กลับมาข้างประตูแล้วกดขึ้นรถ" };
  }

  entryDistance(car) {
    if (!finitePose(car)) return Infinity;
    const { side } = toLocal(car, this.x, this.z);
    const door = driverDoor(car, side < 0 ? -1 : 1);
    return Math.hypot(this.x - door.x, this.y - door.y, this.z - door.z);
  }

  canEnter(car, canWalk = this.surfaceTest) {
    if (this.mode !== "walking" || !finitePose(car) || !car.stopped || car.gear !== "P" || !car.parking)
      return false;
    if (Math.abs(this.y - (car.y || 0)) > 0.65) return false;
    const local = toLocal(car, this.x, this.z);
    // A radial distance from the car centre alone would admit entry through
    // its boot, bonnet or opposite side. Only the front-door approach counts.
    if (Math.abs(local.side) < carHalfWidth || Math.abs(local.ahead - doorAhead) > 1.45 ||
        this.entryDistance(car) > entryRange) return false;
    const approach = toWorld(car, Math.sign(local.side) * (carHalfWidth + this.radius + 0.025), doorAhead);
    const trace = clearSegment(this, approach, canWalk, this.radius, car, this.groundHeight);
    return !!trace && Math.abs(trace.y - approach.y) < 0.4;
  }

  enter(car, canWalk = this.surfaceTest) {
    if (this.mode !== "walking") return { ok: false, message: "คุณอยู่ในรถแล้ว" };
    if (!this.canEnter(car, canWalk))
      return { ok: false, message: "เดินเข้ามาข้างประตูหน้าของรถที่จอดไว้ก่อนขึ้นรถ" };
    this.mode = "driving";
    this.moving = this.blocked = false;
    this.speed = 0;
    car.releaseControls?.();
    car.gas = car.brake = car.steer = car.speed = 0;
    return { ok: true, message: "ขึ้นรถแล้ว คาดเข็มขัด เหยียบเบรก แล้วเข้าเกียร์เพื่อออกตัว" };
  }

  look(yaw, pitch = this.pitch) {
    if (Number.isFinite(yaw)) this.yaw = ((yaw + Math.PI) % tau + tau) % tau - Math.PI;
    if (Number.isFinite(pitch)) this.pitch = clamp(pitch, -1.35, 1.35);
  }

  turn(deltaYaw, deltaPitch = 0) {
    this.look(this.yaw + deltaYaw, this.pitch + deltaPitch);
  }

  tick(dt, input = {}, canWalk = this.surfaceTest, car) {
    this.moving = this.blocked = false;
    this.speed = 0;
    if (this.mode !== "walking" || !Number.isFinite(dt) || dt <= 0) return false;
    this.surfaceTest = canWalk;
    // Drop elapsed background time; do not sprint across a neighbourhood
    // when a suspended tab resumes. Normal frames integrate the full delta.
    const duration = Math.min(dt, 0.25);
    const amount = (name) => Number.isFinite(Number(input[name])) ? clamp(Number(input[name]), 0, 1) : 0;
    let forward = amount("forward") - amount("backward");
    let side = amount("right") - amount("left");
    const length = Math.hypot(forward, side);
    if (!length) return false;
    if (length > 1) { forward /= length; side /= length; }
    const velocity = input.run ? runningSpeed : walkingSpeed;
    const sin = Math.sin(this.yaw), cos = Math.cos(this.yaw);
    const dx = (sin * forward + cos * side) * velocity * duration;
    const dz = (-cos * forward + sin * side) * velocity * duration;
    const steps = Math.max(1, Math.ceil(Math.hypot(dx, dz) / 0.08));
    const sx = dx / steps, sz = dz / steps;
    const move = (x, z) => {
      const y = this.groundHeight(x, z, this.y);
      if (!Number.isFinite(y) || Math.abs(y - this.y) > 0.18 ||
          !canWalk(x, z, this.radius, y) || overlapsParkedCar(x, z, car, this.radius, y)) return false;
      this.x = x;
      this.y = y;
      this.z = z;
      return true;
    };
    let travelled = 0;
    for (let i = 0; i < steps; i++) {
      const beforeX = this.x, beforeZ = this.z;
      if (!move(this.x + sx, this.z + sz)) {
        this.blocked = true;
        // Slide along an available wall axis; preserve the intended component
        // lengths so pressing diagonally cannot produce a speed boost.
        if (Math.abs(sx) > Math.abs(sz)) {
          move(this.x + sx, this.z);
          move(this.x, this.z + sz);
        } else {
          move(this.x, this.z + sz);
          move(this.x + sx, this.z);
        }
      }
      travelled += Math.hypot(this.x - beforeX, this.z - beforeZ);
    }
    this.distance += travelled;
    this.speed = travelled / duration;
    this.moving = travelled > 0.00001;
    return this.moving;
  }
}
