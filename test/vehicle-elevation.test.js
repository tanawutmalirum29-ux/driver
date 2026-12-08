import test from "node:test";
import assert from "node:assert/strict";
import { Vehicle } from "../src/vehicle.js";

const open = () => true;
const moving = (setup = {}, collision = open, height) => new Vehicle({
  x: 0, y: 0, z: 0, yaw: 0, gear: "D", parking: false, engine: true,
  belt: true, speed: 4, ...setup,
}, collision, height);

test("a vehicle climbs and descends a continuous road without changing levels at crossings", () => {
  const height = (_x, z, currentY) => {
    // A ground road crosses the elevated deck. Only the current level is returned.
    const deck = Math.max(0, Math.min(6, -z * 0.12, (z + 140) * 0.12));
    return Math.abs(deck - currentY) < 0.85 ? deck : null;
  };
  const seen = [];
  const car = moving({}, (_x, _z, _yaw, y) => { seen.push(y); return true; }, height);
  let climbed = false, descended = false;
  for (let frame = 0; frame < 2400; frame++) {
    const oldY = car.y;
    car.tick(1 / 60, { gas: car.speed < 5 });
    assert.equal(car.blocked, false);
    assert.ok(Math.abs(car.y - oldY) < 0.1);
    if (car.z < -20 && car.z > -40) assert.ok(car.pitch > 0.1);
    if (car.z < -60 && car.z > -75) { climbed = true; assert.equal(car.y, 6); }
    if (car.z < -100 && car.z > -120) { descended = true; assert.ok(car.pitch < -0.1); }
    if (car.z < -145) break;
  }
  assert.ok(climbed && descended);
  assert.ok(car.z < -140);
  assert.equal(car.y, 0);
  assert.ok(seen.some(y => y === 6), "collision checks receive the elevated road height");
});

test("a deck edge stops motion instead of dropping or teleporting to the lower road", () => {
  for (const unsupported of [null, 0, 12]) {
    const car = moving({ y: 6, speed: 12 }, open,
      (_x, z) => z > -1 ? 6 : unsupported);
    car.tick(0.25, { gas: true });
    assert.equal(car.blocked, true);
    assert.equal(car.y, 6);
    assert.equal(car.speed, 0);
    assert.ok(car.z > -1 && car.z <= 0);
  }
});

test("substeps stop a vehicle at a thin obstacle even after a long frame", () => {
  const car = moving({ speed: 13 }, (_x, z) => z > -1 || z < -1.2);
  car.tick(60, { gas: true });
  assert.equal(car.blocked, true);
  assert.ok(car.z > -1);
  assert.equal(car.speed, 0);
  const pose = [car.x, car.y, car.z, car.yaw];
  car.tick(NaN, { gas: true });
  assert.deepEqual([car.x, car.y, car.z, car.yaw], pose);
});

test("driving below another road retains the current height and level collision", () => {
  const calls = [];
  const car = moving({ y: 0 }, (_x, _z, _yaw, y) => { calls.push(y); return y === 0; },
    (_x, _z, currentY) => currentY > 4 ? 6 : 0);
  for (let i = 0; i < 120; i++) car.tick(1 / 60, { gas: true });
  assert.equal(car.y, 0);
  assert.equal(car.pitch, 0);
  assert.ok(car.z < -5);
  assert.ok(calls.length > 100 && calls.every(y => y === 0));
});
