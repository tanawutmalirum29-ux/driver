import test from "node:test";
import assert from "node:assert/strict";
import { Object3D, PerspectiveCamera, Vector3 } from "three";
import {
  createDriverRig,
  headTarget,
  mounts,
  observedDirection,
  projectedFace,
  reflectCamera,
  setBackupCamera,
} from "../src/cabin-layout.js";
import { guidePoint } from "../src/instruments.js";
import { FrameMeter } from "../src/render-quality.js";
import { Vehicle } from "../src/vehicle.js";

function surface(rig, name) {
  const face = new Object3D(),
    mount = mounts[name];
  face.position.copy(mount.position);
  if (mount.orientation) face.quaternion.copy(mount.orientation);
  face.userData = { width: mount.width, height: mount.height };
  rig.body.add(face);
  return face;
}
const front = () => headTarget("front", { x: 0, y: 0 });
test("head rotates at the right seat independently of a parked or moving chassis", () => {
  const rig = createDriverRig(),
    car = new Vehicle({ yaw: 0.8 }),
    glass = surface(rig, "right");
  for (const moving of [false, true]) {
    if (moving) {
      car.x += 1.2;
      car.z -= 2;
      car.yaw -= 0.22;
    }
    rig.update(car, front(), 1.8);
    const body = rig.body.matrixWorld.clone(),
      glassWorld = glass.matrixWorld.clone();
    const initial = projectedFace(glass, rig.camera);
    assert.ok(initial);
    for (const x of [-1, 1])
      for (const y of [-1, 0, 1]) {
        const pose = headTarget("front", { x, y });
        rig.update(car, pose, 1.8);
        assert.ok(body.equals(rig.body.matrixWorld) && glassWorld.equals(glass.matrixWorld));
        if (y === 0) assert.equal(observedDirection("front", pose), x < 0 ? "shoulder-left" : "shoulder-right");
        const eye = rig.body.worldToLocal(rig.camera.getWorldPosition(new Vector3()));
        assert.ok(eye.x > 0.2 && eye.x < 0.6 && eye.y > 1.14 && eye.y < 1.39 && eye.z > 0.16 && eye.z < 0.45);
      }
    rig.update(car, front(), 1.8);
    assert.deepEqual(projectedFace(glass, rig.camera), initial);
  }
});
test("lean keeps each physical mirror centred and visible with room around its housing", () => {
  for (const name of ["rear", "left", "right"]) {
    const rig = createDriverRig(),
      face = surface(rig, name),
      pose = headTarget(name);
    rig.update(new Vehicle({ x: 4, yaw: 1.4 }), pose, 1.55);
    const xy = projectedFace(face, rig.camera);
    assert.equal(xy.length, 4);
    const centre = face.getWorldPosition(new Vector3()).project(rig.camera);
    assert.ok(Math.hypot(centre.x, centre.y) < 0.01);
    assert.ok(xy.every(([x, y]) => x > 0.12 && x < 0.88 && y > 0.12 && y < 0.88));
    assert.equal(observedDirection(name, front()), "looking");
    assert.equal(observedDirection(name, pose), name);
  }
});
test("oblique mirror frustum fits the physical glass for a displaced eye and a rotated car", () => {
  const rig = createDriverRig(),
    virtual = new PerspectiveCamera(60, 1, 0.04, 450);
  for (const name of ["rear", "left", "right"]) {
    const face = surface(rig, name),
      { width, height } = face.userData;
    for (const pose of [front(), headTarget(name)]) {
      rig.update(new Vehicle({ x: 21, z: -32, yaw: 1.74 }), pose, 1.8);
      assert.ok(reflectCamera(virtual, rig.camera, face));
      for (const sx of [-1, 1])
        for (const sy of [-1, 1]) {
          const p = face.localToWorld(new Vector3((sx * width) / 2, (sy * height) / 2, 0)).project(virtual);
          assert.ok(Math.abs(p.x + sx) < 1e-6 && Math.abs(p.y - sy) < 1e-6);
        }
    }
  }
});
test("reverse projection matches physical camera and guides bend toward the turned wheels", () => {
  const rig = createDriverRig(),
    cam = new PerspectiveCamera();
  rig.update(new Vehicle({ yaw: 1.25 }), front(), 2);
  setBackupCamera(cam, rig.body, 2);
  const p = rig.body.localToWorld(new Vector3(0.87, 0, 2.24 + 2.4)).project(cam);
  const straight = guidePoint(2.4, 1, 0);
  assert.ok(Math.abs(straight[0] - (1 - p.x) * 192) < 1e-6);
  assert.ok(Math.abs(straight[1] - (1 - p.y) * 96) < 1e-6);
  for (const s of [-1, 1]) {
    assert.ok(guidePoint(3, s, 0.45)[0] > guidePoint(3, s, 0)[0]);
    assert.ok(guidePoint(3, s, -0.45)[0] < guidePoint(3, s, 0)[0]);
  }
});
test("quality uses consecutive presented frames and ignores idle waits", () => {
  const meter = new FrameMeter(2);
  for (let t = 100; t < 2500; t += 100) meter.sample(t, t % 200 === 0);
  assert.equal(meter.ms, null);
  for (let t = 3000; t < 6500; t += 40) meter.sample(t, true);
  assert.equal(meter.level, 0);
  assert.equal(meter.ms, 40);
  for (let t = 6500; t < 24000; t += 16) meter.sample(t, true);
  assert.equal(meter.level, 2);
});
