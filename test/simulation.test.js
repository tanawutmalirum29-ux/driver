import test from "node:test";
import assert from "node:assert/strict";
import { Vehicle } from "../src/vehicle.js";
import { Training, lessons } from "../src/lessons.js";
import { targets } from "../src/course.js";

const dt = 1 / 60;
function session(index) {
  const training = new Training(index);
  const car = new Vehicle(lessons[index].setup, training.canDrive.bind(training));
  const local = () => training.frame.toLocal(car);
  function tick(input = {}, view = "front") {
    car.tick(dt, input);
    training.tick(dt, car, input, view);
  }
  function wait(sec, input = {}, view = "front") {
    for (let f = 0; f < Math.ceil(sec / dt); f++) tick(input, view);
  }
  function until(condition, controls, view = "front", timeout = 45) {
    for (let f = 0; f < timeout / dt; f++) {
      if (condition()) return;
      tick(typeof controls === "function" ? controls() : controls, view);
    }
    assert.fail(
      "Target not reached: " +
        JSON.stringify({
          x: car.x,
          z: car.z,
          yaw: car.yaw,
          gear: car.gear,
          step: training.step,
          violation: training.violation,
        }),
    );
  }
  function scan(views) {
    for (const view of views) wait(0.38, { brake: true }, view);
    wait(0.08, { brake: true });
  }
  return { car, local, training, tick, wait, until, scan };
}

test("automatic transmission interlocks, creep, service brake and neutral", () => {
  const c = new Vehicle();
  assert.ok(c.ignition(false));
  c.seatbelt();
  assert.equal(c.ignition(true), undefined);
  assert.ok(c.shift("D", false));
  assert.equal(c.gear, "P");
  assert.equal(c.shift("D", true), undefined);
  for (let i = 0; i < 120; i++) c.tick(dt, { gas: true });
  assert.equal(c.speed, 0);
  c.handbrake(true);
  for (let i = 0; i < 180; i++) c.tick(dt, {});
  assert.ok(c.speed > 0.6 && c.speed < 1.8);
  assert.ok(c.shift("R", true));
  assert.equal(c.gear, "D");
  for (let i = 0; i < 100; i++) c.tick(dt, { brake: true });
  assert.equal(c.speed, 0);
  assert.equal(c.shift("R", true), undefined);
  for (let i = 0; i < 120; i++) c.tick(dt, {});
  assert.ok(c.speed < 0);
  for (let i = 0; i < 90; i++) c.tick(dt, { brake: true });
  c.shift("N", true);
  for (let i = 0; i < 90; i++) c.tick(dt, { gas: true });
  assert.equal(c.speed, 0);
});

test("the city cone corridor stops the body before penetration", () => {
  const { car, training, until } = session(5);
  assert.ok(training.canDrive(car.x, car.z, car.yaw));
  const cone = training.cones[0];
  assert.equal(training.canDrive(cone.x, cone.z, car.yaw), false);
  const start = training.frame.toWorld({ x: -2.7, z: -5, yaw: -Math.PI / 2 });
  Object.assign(car, start);
  until(() => car.blocked, { gas: true });
  assert.ok(training.canDrive(car.x, car.z, car.yaw));
  assert.equal(car.speed, 0);
});

test("prepare the cabin, inspect all three mirrors, hold brake and start", () => {
  const { car, training, tick, scan, wait } = session(0);
  car.seatbelt();
  tick();
  assert.equal(training.step, 1);
  scan(["rear", "left"]);
  assert.equal(training.step, 1);
  scan(["right"]);
  assert.equal(training.step, 2);
  wait(0.7, { brake: true });
  assert.equal(training.step, 3);
  car.ignition(true);
  tick({ brake: true });
  assert.ok(training.done);
});

test("drive forward and stop in the marked zone using pedal inputs", () => {
  const { car, local, training, tick, until, wait } = session(1);
  car.shift("D", true);
  tick({ brake: true });
  car.handbrake(true);
  tick({ brake: true });
  until(
    () => local().z < -33,
    () => ({ gas: car.kmh < 13 }),
  );
  assert.equal(training.step, 3);
  wait(2, { brake: true });
  assert.ok(training.done);
  assert.ok(car.stopped);
});

function stopForTurn(side) {
  const drive = session(side === "left" ? 2 : 7);
  const { car, local, training, scan, tick, until, wait } = drive;
  scan(["rear", side, "shoulder-" + side]);
  assert.equal(training.step, 1);
  car.signal = side;
  tick({ brake: true });
  assert.equal(training.step, 2);
  until(() => local().z <= -31.6, () => ({ gas: car.kmh < 9.2 }));
  wait(1.7, { brake: true });
  assert.equal(training.step, 3);
  assert.equal(training.target, "line");
  return drive;
}

for (const side of ["left", "right"]) {
  test("stop, scan, turn " + side + " and straighten in the receiving lane", () => {
    const { car, local, training, scan, tick, until, wait } = stopForTurn(side);
    const direction = side === "left" ? -1 : 1;
    if (side === "right") {
      scan(["road-left", "road-right"]);
      assert.equal(training.step, 3);
      const approachZ = training.frame.toLocal(training.traffic).z;
      until(() => training.crossClear, { brake: true });
      assert.ok(training.frame.toLocal(training.traffic).z > approachZ);
      assert.equal(training.seen.size, 0);
    }
    scan([side === "left" ? "road-right" : "road-left"]);
    assert.equal(training.step, 3);
    scan(["shoulder-" + side]);
    assert.equal(training.step, 4);
    const goal = targets[training.target];
    until(() => local().z <= (side === "left" ? -34.2 : -39.6), () => ({ gas: car.kmh < 9.2 }));
    until(() => direction * local().yaw >= Math.PI / 2 - 0.12, () => ({ gas: car.kmh < 9.2, [side]: true }));
    until(() => direction * (local().x - goal.x) > -2.1, () => {
      const desired = direction * (Math.PI / 2 + (goal.z - local().z) * 0.19);
      const error = desired - local().yaw;
      return { gas: car.kmh < 9, left: error < -0.04, right: error > 0.04 };
    });
    assert.equal(training.step, 5);
    wait(1.5, { brake: true });
    assert.equal(training.done, false, "cancel the indicator before finishing");
    car.signal = "";
    tick({ brake: true });
    assert.ok(training.done && car.stopped);
    assert.ok(Math.abs(car.steer) < 0.08);
  });
}

test("turning across an oncoming car or running the stop sign requires a retry", () => {
  const early = stopForTurn("right");
  early.until(() => Boolean(early.training.violation), { gas: true });
  assert.equal(early.training.crossClear, false);
  const left = session(2);
  left.scan(["rear", "left", "shoulder-left"]);
  left.car.signal = "left";
  left.tick({ brake: true });
  left.until(() => Boolean(left.training.violation), { gas: true });
  assert.equal(left.training.step, 2);
});

test("stop at the line, yield to a crossing sedan and inspect again before crossing", () => {
  const { car, local, training, until, wait, scan } = session(3);
  until(
    () => local().z <= -31.6,
    () => ({ gas: car.kmh < 10 }),
  );
  wait(1.8, { brake: true });
  assert.equal(training.step, 2);
  scan(["shoulder-left", "shoulder-right"]);
  assert.equal(training.step, 2);
  until(() => training.crossClear, { brake: true });
  assert.equal(training.step, 2);
  scan(["shoulder-left", "shoulder-right"]);
  assert.equal(training.step, 3);
  until(
    () => training.done,
    () => ({ gas: car.kmh < 12 }),
  );
});

test("running the stop line requires a retry", () => {
  const { training, until } = session(3);
  until(() => Boolean(training.violation), { gas: true });
  assert.equal(training.done, false);
});

test("reverse using mirrors, stop within the bay and secure the parked car", () => {
  const { car, local, training, scan, tick, until, wait } = session(4);
  scan(["rear", "left", "right", "shoulder-left", "shoulder-right"]);
  assert.equal(training.step, 1);
  car.shift("R", true);
  car.handbrake(true);
  tick({ brake: true });
  assert.equal(training.step, 2);
  until(() => local().z >= 13.6, {}, "rear");
  wait(1, { brake: true }, "rear");
  assert.equal(training.step, 3);
  car.handbrake(true);
  tick({ brake: true });
  car.shift("P", true);
  tick({ brake: true });
  assert.ok(training.done);
  assert.ok(car.parking && car.gear === "P");
});

test("touch steering follows drag distance, clamps at full lock and centres on release", () => {
  const car = new Vehicle();
  const hold = (steering) => {
    for (let frame = 0; frame < 60; frame++) car.tick(dt, { steering });
  };
  hold(-1);
  const fullTurn = -car.steer;
  assert.ok(fullTurn > 0);
  hold(0.4);
  assert.ok(Math.abs(car.steer - 0.4 * fullTurn) < 1e-7);
  hold(1.4);
  assert.equal(car.steer, fullTurn);
  hold(undefined);
  assert.equal(car.steer, 0);
});

test("a quick tap through all mirrors does not complete the observation step", () => {
  const { car, training, tick, scan } = session(0);
  car.seatbelt();
  tick();
  for (const view of ["rear", "left", "right"]) {
    training.observe(view, car);
    tick({ brake: true }, view);
  }
  tick({ brake: true });
  assert.equal(training.step, 1);
  assert.equal(training.seen.size, 0);
  scan(["rear", "left", "right"]);
  assert.equal(training.step, 2);
});

test("mirror observation must be continuous rather than accumulated from brief taps", () => {
  const { car, training, tick, wait } = session(0);
  car.seatbelt();
  tick();
  for (let i = 0; i < 4; i++) {
    wait(0.1, { brake: true }, "rear");
    wait(0.1, { brake: true }, "front");
  }
  assert.equal(training.seen.has("rear"), false);
  wait(0.35, { brake: true }, "rear");
  assert.equal(training.seen.has("rear"), true);
});

test("hazards flash both sides independently of ignition and preserve the selected stalk", () => {
  const car = new Vehicle({ signal: "left" });
  assert.ok(car.indicating("left"));
  assert.equal(car.indicating("right"), false);
  car.hazards = true;
  assert.equal(car.engine, false);
  assert.ok(car.indicating("left") && car.indicating("right"));
  car.hazards = false;
  assert.ok(car.indicating("left") && !car.indicating("right"));
});

test("sustained pace resets outside the speed band and finishes with a real stop", () => {
  const { car, local, training, scan, wait, until } = session(5);
  scan(["rear"]);
  assert.equal(training.step, 1);
  until(() => car.kmh > 7.5, { gas: true });
  wait(0.5);
  assert.ok(training.paceTime > 0);
  wait(1, { brake: true });
  assert.equal(training.paceTime, 0);
  until(() => training.step === 2, () => ({ gas: car.kmh < 7.5 }));
  until(() => local().z < -33, () => ({ gas: car.kmh < 8 }));
  wait(1, { brake: true });
  assert.ok(training.done && car.stopped);
});

test("breakdown exercise requires a stop in the refuge, hazards and secure parking", () => {
  const { car, local, training, until, wait, tick } = session(6);
  wait(0.5, { brake: true });
  assert.equal(training.step, 0);
  until(() => local().z < -15.7, () => ({ gas: car.kmh < 8 }));
  wait(1, { brake: true });
  assert.equal(training.step, 1);
  car.signal = "left";
  tick({ brake: true });
  assert.equal(training.step, 1);
  car.hazards = true;
  tick({ brake: true });
  assert.equal(training.step, 2);
  car.handbrake(true);
  car.shift("P", true);
  tick({ brake: true });
  assert.equal(training.step, 3);
  car.ignition(true);
  car.hazards = false;
  tick();
  assert.equal(training.done, false);
  car.hazards = true;
  tick();
  assert.ok(training.done);
});

test("yield to a moving pedestrian, rescan both sides and stop beyond the crossing", () => {
  const { car, local, training, until, wait, scan } = session(8);
  until(() => local().z <= -23.4, () => ({ gas: car.kmh < 8 }));
  wait(1.7, { brake: true });
  assert.equal(training.target, "crossWait");
  assert.equal(training.step, 1);
  const start = training.frame.toLocal(training.pedestrian).x;
  scan(["shoulder-left", "shoulder-right"]);
  assert.ok(training.frame.toLocal(training.pedestrian).x > start && !training.crossClear);
  until(() => training.step === 2, { brake: true });
  assert.equal(training.seen.size, 0);
  scan(["road-right"]);
  assert.equal(training.step, 2);
  scan(["road-left"]);
  assert.equal(training.step, 3);
  assert.equal(training.target, "crossExit");
  until(() => local().z < -42.1, () => ({ gas: car.kmh < 8 }));
  wait(1, { brake: true });
  assert.ok(training.done);
});

test("creeping onto the crossing while the pedestrian is in the road fails", () => {
  const { car, local, training, until, wait } = session(8);
  until(() => local().z <= -23.4, () => ({ gas: car.kmh < 8 }));
  wait(1.7, { brake: true });
  until(() => Boolean(training.violation), { gas: true });
  assert.equal(training.crossClear, false);
  assert.equal(training.done, false);
});
