import test from "node:test";
import assert from "node:assert/strict";
import { PerspectiveCamera, Raycaster, Vector3 } from "three";
import {
  createRig,
  easeHead,
  viewTarget,
  mirrors,
  localProjection,
  positionFeed,
  projectSurface,
  surfaces,
  observedDirection,
} from "../src/cabin-layout.js";
import { createCockpit } from "../src/cockpit.js";
import { guidancePoint } from "../src/instruments.js";
import { frameMeter } from "../src/render-quality.js";
import { Vehicle } from "../src/vehicle.js";

const front = viewTarget("front", { x: 0, y: 0 });
const close = (a, b, tolerance = 1e-6) => assert.ok(Math.abs(a - b) < tolerance, a + " differs from " + b);
test("the seated eye turns past the B pillar while the parked and moving body keep their heading", () => {
  const car = new Vehicle({ x: 2.3, z: 8.1, yaw: 0.4, belt: true, parking: false, gear: "D", engine: true }),
    rig = createRig();
  for (const moving of [false, true]) {
    if (moving) for (let i = 0; i < 60; i++) car.tick(1 / 60, { gas: true });
    const pose = [car.x, car.z, car.yaw];
    rig.update(car, front, 1.85);
    assert.equal(observedDirection("front", front), "front");
    const local = localProjection(rig);
    const dashboard = surfaces.console.centre.clone().applyMatrix4(local);
    assert.ok(Math.abs(dashboard.x) < 1 && Math.abs(dashboard.y) < 1);
    for (const sign of [-1, 1]) {
      const head = viewTarget("front", { x: sign, y: 0 });
      rig.update(car, head, 1.85);
      assert.equal(observedDirection("front", head), sign < 0 ? "shoulder-left" : "shoulder-right");
      assert.equal(projectSurface(surfaces.console, localProjection(rig)), null);
      assert.ok(
        rig.camera.getWorldDirection(new Vector3()).applyAxisAngle(new Vector3(0, 1, 0), car.yaw).z > 0.5,
      );
      close(rig.vehicle.rotation.y, -car.yaw);
      assert.deepEqual([car.x, car.z, car.yaw], pose);
    }
    rig.update(car, front, 1.85);
    close(dashboard.distanceTo(surfaces.console.centre.clone().applyMatrix4(localProjection(rig))), 0);
  }
});
test("lean and neck rotation stay within head clearance; smoothing is independent of refresh rate", () => {
  const rig = createRig(),
    car = new Vehicle();
  for (const aspect of [0.55, 1.6, 2.7])
    for (const v of ["front", "left", "right", "rear", "console"])
      for (const x of [-1, 0, 1])
        for (const y of [-1, 0, 1]) {
          const h = viewTarget(v, { x, y });
          rig.update(car, h, aspect);
          assert.ok(
            rig.eye.x > 0.17 &&
              rig.eye.x < 0.66 &&
              rig.eye.y > 1.11 &&
              rig.eye.y < 1.4 &&
              rig.eye.z > -0.06 &&
              rig.eye.z < 0.4,
          );
          if (v !== "front") {
            const points = projectSurface(surfaces[v], localProjection(rig));
            assert.ok(points);
            assert.ok(
              points.every(([x, y]) => x > 0.06 && x < 0.94 && y > 0.06 && y < 0.94),
              "mirror housing must remain in frame",
            );
          }
        }
  const a = { ...front },
    b = { ...front },
    target = viewTarget("left", { x: 0, y: 0 });
  for (let i = 0; i < 6; i++) easeHead(a, target, 1 / 30);
  for (let i = 0; i < 24; i++) easeHead(b, target, 1 / 120);
  for (const key of Object.keys(a)) close(a[key], b[key]);
  assert.ok(a.yaw < 0 && a.yaw > target.yaw);
});
test("each mirror maps its glass corners through a reflected eye, including after a turn or lean", () => {
  const rig = createRig(),
    car = new Vehicle({ x: 12, z: -31, yaw: 0.91 }),
    camera = new PerspectiveCamera(50, 1, 0.03, 450);
  for (const id of Object.keys(mirrors))
    for (const v of ["front", id]) {
      const m = mirrors[id];
      rig.update(car, viewTarget(v, { x: 0, y: 0 }), 1.8);
      positionFeed(camera, id, rig);
      for (const x of [-1, 1])
        for (const y of [-1, 1]) {
          const edge = m.centre
            .clone()
            .addScaledVector(m.right, (x * m.width) / 2)
            .addScaledVector(m.vertical, (y * m.height) / 2);
          const projected = edge.applyMatrix4(rig.vehicle.matrixWorld).project(camera);
          close(projected.x, -x);
          close(projected.y, y);
          close(projected.z, -1);
        }
      const virtual = camera.position.clone(),
        mid = virtual.clone().lerp(rig.eye, 0.5);
      close(mid.sub(m.centre).dot(m.normal), 0);
      const incoming = m.centre.clone().sub(rig.eye).normalize();
      close(incoming.reflect(m.normal).distanceTo(m.centre.clone().sub(virtual).normalize()), 0);
    }
});
test("ramp elevation moves the vehicle, head and mirror cameras together without moving controls", () => {
  const rig = createRig(), car = new Vehicle({ x: 20, z: -30, yaw: 0.9 });
  rig.update(car, front, 1.8);
  const baseline = surfaces.console.centre.clone().applyMatrix4(localProjection(rig));
  const levelLookY = rig.camera.getWorldDirection(new Vector3()).y;
  car.y = 11.8; car.pitch = 0.12;
  rig.update(car, front, 1.8);
  close(rig.vehicle.position.y, 11.8);
  close(rig.vehicle.rotation.x, 0.12);
  close(baseline.distanceTo(surfaces.console.centre.clone().applyMatrix4(localProjection(rig))), 0);
  const eye = rig.camera.getWorldPosition(new Vector3());
  assert.ok(eye.y > 12.8 && eye.y < 13.4);
  assert.ok(rig.camera.getWorldDirection(new Vector3()).y > levelLookY + 0.11);
  const feed = new PerspectiveCamera(50, 1, 0.03, 450);
  for (const id of Object.keys(mirrors)) {
    positionFeed(feed, id, rig);
    const m = mirrors[id];
    const corner = m.centre.clone().addScaledVector(m.right, m.width / 2)
      .addScaledVector(m.vertical, m.height / 2).applyMatrix4(rig.vehicle.matrixWorld).project(feed);
    close(corner.x, -1); close(corner.y, 1); close(corner.z, -1);
    assert.ok(new Vector3().setFromMatrixPosition(feed.matrixWorld).y > 11.8);
  }
  positionFeed(feed, "backup", rig);
  assert.ok(new Vector3().setFromMatrixPosition(feed.matrixWorld).y > 11.8);
});
test("reverse guidelines use the same lens and curve with the steered rear bumper", () => {
  for (const d of [1.3, 2.3, 4.5]) {
    const straight = guidancePoint(d, 1, 0),
      left = guidancePoint(d, -1, 0);
    close(left[0] + straight[0], 1);
    close(left[1], straight[1]);
    const rightTurn = guidancePoint(d, 1, 0.24),
      leftTurn = guidancePoint(d, -1, -0.24);
    assert.ok(rightTurn[0] > straight[0]);
    close(rightTurn[0] + leftTurn[0], 1);
    close(rightTurn[1], leftTurn[1]);
  }
});
test("quality responds to sustained rendered frame time, ignores idle gaps and uses hysteresis", () => {
  const m = frameMeter(1);
  let seconds = 0;
  for (let i = 0; i < 85; i++) {
    seconds += 1 / 35;
    m.sample(seconds, 43);
  }
  assert.equal(m.stats.tier, 0);
  close(m.stats.fps, 35);
  assert.equal(m.stats.calls, 43);
  m.idle();
  seconds += 100;
  m.sample(seconds, 32);
  close(m.stats.fps, 35);
  for (let i = 0; i < 590; i++) {
    seconds += 1 / 65;
    m.sample(seconds, 40);
  }
  assert.equal(m.stats.tier, 1);
  close(m.stats.fps, 65);
});

test("solid meshes leave clearance around the eye and the entire near plane across the head sweep", () => {
  const rig = createRig(),
    car = new Vehicle();
  const cabin = createCockpit({
    software: true,
    instruments: { cluster: null, display: null, controls: null, climate: null },
  });
  rig.vehicle.add(cabin.body);
  const solids = [];
  cabin.body.traverse((part) => {
    if (part.isMesh && !part.material.transparent) solids.push(part);
  });
  const ray = new Raycaster(),
    direction = new Vector3(),
    origin = new Vector3();
  ray.far = 0.055; // wider than the diagonal of the near plane at the driverview FOV
  const targets = ["rear", "left", "right", "console"].map((v) => viewTarget(v, { x: 0, y: 0 }));
  for (let x = -1; x <= 1; x += 0.25)
    for (const y of [-1, -0.4, 0, 0.4, 1]) targets.push(viewTarget("front", { x, y }));
  for (const head of targets) {
    rig.update(car, head, 2);
    rig.camera.getWorldPosition(origin);
    for (const x of [-1, 0, 1])
      for (const y of [-1, 0, 1])
        for (const z of [-1, 0, 1]) {
          if (!(x || y || z)) continue;
          ray.set(origin, direction.set(x, y, z).normalize());
          assert.equal(
            ray.intersectObjects(solids, false).length,
            0,
            "Camera touches interior at " + JSON.stringify(head),
          );
        }
  }
});

test("short stalls or idle scenes never trigger the automatic software renderer trial", () => {
  const meter = frameMeter(0);
  for (let i = 1; i <= 20; i++) meter.sample(i / 8, 70);
  assert.ok(meter.stats.slowAtMinimum < 4000);
  meter.idle();
  assert.equal(meter.stats.slowAtMinimum, 0);
  for (let i = 1; i <= 52; i++) meter.sample(4 + i / 8, 70);
  assert.ok(meter.stats.slowAtMinimum >= 4000);
});


test("projected controls clip at the near plane and viewport without exposing their backs", () => {
  const camera = new PerspectiveCamera(70, 1.6, 0.1, 100);
  camera.updateMatrixWorld();
  const projection = camera.projectionMatrix.clone().multiply(camera.matrixWorldInverse);
  const face = { centre: new Vector3(0, 0, -0.13), right: new Vector3(1, 0, 0),
    vertical: new Vector3(0, Math.cos(0.8), Math.sin(0.8)), width: 0.3, height: 0.25 };
  const clipped = projectSurface(face, projection);
  assert.ok(clipped && clipped.length >= 3, "a partially visible control must remain interactive");
  assert.ok(clipped.flat().every(n => Number.isFinite(n) && n >= 0 && n <= 1));
  assert.equal(projectSurface({ ...face, right: face.right.clone().negate() }, projection), null);
  assert.equal(projectSurface({ ...face, centre: new Vector3(0, 0, 1) }, projection), null);
  assert.equal(projectSurface({ ...face, centre: new Vector3(100, 0, -1) }, projection), null);
});
