import test from "node:test";
import assert from "node:assert/strict";
import { Vehicle } from "../src/vehicle.js";
import { Explorer, driverDoor, overlapsParkedCar, walkingSpeed, runningSpeed, walkingRadius } from "../src/exploration.js";

const open = () => true;
const parked = (setup = {}) => new Vehicle({ x: 0, z: 0, yaw: 0, engine: true, belt: true, ...setup });
const near = (a, b, epsilon = 1e-8) => assert.ok(Math.abs(a - b) < epsilon, `${a} ≠ ${b}`);
function walk(explorer, seconds, input, canWalk = open, car) {
  for (let i = 0; i < Math.round(seconds * 60); i++) explorer.tick(1 / 60, input, canWalk, car);
}

test("exiting requires a full stop, P and the parking brake without changing a rejected car", () => {
  for (const setup of [{ speed: 1 }, { gear: "D" }, { parking: false }]) {
    const car = parked(setup), explorer = new Explorer(), before = { ...car };
    assert.equal(explorer.exit(car).ok, false);
    assert.equal(explorer.mode, "driving");
    assert.deepEqual({ ...car }, before);
  }
});

test("exit is relative to the right front door even when the car faces east", () => {
  const car = parked({ x: 20, z: 40, yaw: Math.PI / 2 }), before = [car.x, car.z, car.yaw];
  const explorer = new Explorer();
  assert.equal(explorer.exit(car).ok, true);
  near(explorer.x, 20.15);
  near(explorer.z, 41.62);
  assert.equal(explorer.mode, "walking");
  assert.equal(explorer.observer.height, 1.67);
  assert.equal(car.belt, false);
  assert.equal(car.engine, true);
  assert.deepEqual([car.x, car.z, car.yaw], before);
  const door = driverDoor(car);
  near(door.x, 20.15);
  near(door.z, 40.96);
  assert.equal(overlapsParkedCar(explorer.x, explorer.z, car), false);
});

test("a blocked driver's door uses a clear passenger door; fully blocked exits fail", () => {
  const car = parked(), explorer = new Explorer();
  assert.equal(explorer.exit(car, (x) => x < 0).ok, true);
  assert.ok(explorer.x < -1.5);
  assert.equal(explorer.canEnter(car), true);
  const another = new Explorer(), before = { ...car };
  assert.equal(another.exit(car, () => false).ok, false);
  assert.equal(another.mode, "driving");
  assert.deepEqual({ ...car }, before);
});

test("exit path sampling cannot place the person beyond an impassable wall", () => {
  const explorer = new Explorer(), car = parked();
  // Both final spawn positions are clear, but a very thin wall borders each door.
  const canWalk = (x, _z, radius) => Math.abs(Math.abs(x) - 1.25) > radius;
  assert.equal(canWalk(1.62, 0, walkingRadius), true);
  assert.equal(explorer.exit(car, canWalk).ok, false);
});

test("entering requires a nearby unobstructed front door and preserves the parked vehicle", () => {
  const car = parked(), explorer = new Explorer();
  explorer.exit(car);
  explorer.x = 0; explorer.z = 3;
  assert.equal(explorer.enter(car).ok, false, "the boot is not a door");
  explorer.x = 1.62; explorer.z = 0;
  assert.equal(explorer.canEnter(car), true);
  assert.equal(explorer.enter(car, (x) => x > 1.5).ok, false, "an obstacle blocks the approach");
  explorer.x = 8;
  assert.equal(explorer.enter(car).ok, false, "remote entry must fail");
  explorer.x = 1.62;
  car.gas = 0.8; car.steer = 0.4; car.brake = 0.6;
  const identity = car, pose = [car.x, car.z, car.yaw];
  assert.equal(explorer.enter(car).ok, true);
  assert.equal(explorer.mode, "driving");
  assert.equal(car, identity);
  assert.deepEqual([car.x, car.z, car.yaw], pose);
  assert.equal(car.engine, true);
  assert.equal(car.gas + car.brake + car.steer + car.speed, 0);
});

test("walking forward and strafing rotate with the view without operating the vehicle", () => {
  const car = parked(), explorer = new Explorer();
  explorer.exit(car);
  explorer.x = 10; explorer.z = 20;
  explorer.look(Math.PI / 2, 0);
  const before = { ...car };
  walk(explorer, 1, { forward: true }, open, car);
  near(explorer.x, 10 + walkingSpeed);
  near(explorer.z, 20);
  walk(explorer, 1, { right: true }, open, car);
  near(explorer.z, 20 + walkingSpeed);
  near(explorer.distance, 2 * walkingSpeed);
  assert.deepEqual({ ...car }, before);
});

test("diagonal walking is normalized and running uses the declared speed", () => {
  const car = parked(), explorer = new Explorer();
  explorer.exit(car);
  explorer.x = explorer.z = 10;
  explorer.look(0);
  walk(explorer, 2, { forward: true, right: true });
  near(Math.hypot(explorer.x - 10, explorer.z - 10), walkingSpeed * 2);
  const before = explorer.distance;
  walk(explorer, 1, { forward: true, run: true });
  near(explorer.distance - before, runningSpeed);
});

test("walking slides along a wall while respecting the circular footprint", () => {
  const explorer = new Explorer();
  explorer.exit(parked());
  explorer.x = 4; explorer.z = 10;
  explorer.look(0);
  const wall = (x, _z, radius) => x + radius <= 5;
  walk(explorer, 3, { forward: true, right: true }, wall);
  assert.ok(explorer.x <= 5 - walkingRadius);
  assert.ok(explorer.x > 4.65);
  assert.ok(explorer.z < 7);
  assert.equal(explorer.blocked, true);
});

test("a long frame neither crosses a thin barrier nor applies background-tab travel", () => {
  const explorer = new Explorer();
  explorer.exit(parked());
  explorer.x = 10; explorer.z = 2;
  explorer.look(0);
  const barrier = (_x, z, radius) => z - radius >= 1.5 || z + radius <= 1.49;
  explorer.tick(60, { forward: true, run: true }, barrier);
  assert.ok(explorer.z >= 1.5 + walkingRadius);
  assert.ok(explorer.distance < 0.25, "collision substeps should stop in front of the wall");
  explorer.tick(60, { backward: true, run: true }, open);
  near(explorer.speed, runningSpeed);
  assert.ok(explorer.distance < 1.1, "resuming a suspended tab does not integrate a full minute");
});

test("the parked car blocks walking through its body in either orientation", () => {
  for (const yaw of [0, Math.PI / 2, 0.75]) {
    const car = parked({ yaw }), explorer = new Explorer();
    explorer.exit(car);
    // exit() points directly toward the car, so this walks into its near side.
    for (let frame = 0; frame < 180; frame++) {
      explorer.tick(1 / 60, { forward: true }, open, car);
      assert.equal(overlapsParkedCar(explorer.x, explorer.z, car), false);
      const side = explorer.x * Math.cos(yaw) + explorer.z * Math.sin(yaw);
      assert.ok(side > 1.2, "movement must stay on the starting side of the car");
    }
    assert.ok(explorer.distance < 1, "collision prevents unrestricted forward travel");
    assert.equal(explorer.blocked, true);
    near(car.x, 0); near(car.z, 0);
  }
});

test("walking view clamps pitch, wraps yaw and ignores invalid deltas", () => {
  const explorer = new Explorer();
  explorer.look(10 * Math.PI + 0.25, 9);
  near(explorer.yaw, 0.25);
  near(explorer.pitch, 1.35);
  explorer.turn(0.5, -9);
  near(explorer.yaw, 0.75);
  near(explorer.pitch, -1.35);
  explorer.look(NaN, Infinity);
  near(explorer.yaw, 0.75);
  near(explorer.pitch, -1.35);
});

test("driving mode ignores walking controls and reset releases walking motion", () => {
  const explorer = new Explorer(), car = parked();
  assert.equal(explorer.tick(1, { forward: true }, open, car), false);
  explorer.exit(car);
  explorer.look(0);
  explorer.tick(1 / 60, { right: true }, open, car);
  assert.equal(explorer.moving, true);
  explorer.reset(car);
  assert.equal(explorer.mode, "driving");
  assert.equal(explorer.moving, false);
  assert.equal(explorer.distance, 0);
  assert.equal(explorer.speed, 0);
});

test("walking and exiting on a ramp preserve height, and entry rejects a different deck", () => {
  const height = (_x, z, y) => {
    const surface = 6 - z * 0.12;
    return Math.abs(surface - y) < 0.85 ? surface : null;
  };
  const car = parked({ y: 6, pitch: Math.atan(0.12) }), explorer = new Explorer(height);
  assert.equal(explorer.exit(car, open).ok, true);
  near(explorer.y, 6 - explorer.z * 0.12);
  explorer.look(0);
  walk(explorer, 2, { forward: true }, (_x, _z, _r, y) => y > 5, car);
  near(explorer.y, 6 - explorer.z * 0.12);
  near(explorer.observer.y, explorer.y);
  explorer.x = 1.62; explorer.z = -0.15; explorer.y = 0;
  assert.equal(explorer.canEnter(car), false, "a car directly above is not reachable");
  explorer.y = 6.018;
  assert.equal(explorer.canEnter(car), true);
  assert.equal(explorer.enter(car).ok, true);
  near(car.y, 6);
});

test("walking cannot leave an elevated surface and fall onto the ground below", () => {
  const car = parked({ y: 6 }), explorer = new Explorer((_x, z) => z >= -1 ? 6 : 0);
  assert.equal(explorer.exit(car, open).ok, true);
  explorer.x = 10;
  explorer.look(0);
  walk(explorer, 3, { forward: true }, open, car);
  assert.equal(explorer.y, 6);
  assert.ok(explorer.z >= -1);
  assert.equal(explorer.blocked, true);
  assert.equal(overlapsParkedCar(car.x, car.z, car, walkingRadius, 0), false,
    "a parked car on the deck does not block a person beneath it");
});

test("exit refuses unsupported door space and reset copies the car's road height", () => {
  const car = parked({ y: 11.8 }), explorer = new Explorer(() => null);
  assert.equal(explorer.exit(car, open).ok, false);
  explorer.setGroundHeight((_x, _z, y) => y);
  explorer.reset(car);
  assert.equal(explorer.y, 11.8);
  assert.equal(explorer.exit(car, open).ok, true);
  assert.equal(explorer.y, 11.8);
});
