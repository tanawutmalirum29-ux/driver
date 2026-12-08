import { Euler, Group, MathUtils, Matrix4, PerspectiveCamera, Quaternion, Vector3 } from "three";

export const clamp = MathUtils.clamp;
const rad = MathUtils.degToRad;
export const headYawLimit = rad(128);
export const headPitchUp = rad(58);
export const headPitchDown = rad(62);
const neutralPitch = rad(-11);
export const glanceDirections = {
  "shoulder-left": -1,
  "shoulder-right": 1,
  "road-left": -0.38,
  "road-right": 0.38,
};
export const viewNames = {
  front: "มุมมองคนขับ",
  console: "จอกลางรถ",
  rear: "กระจกมองหลัง",
  left: "กระจกข้างซ้าย",
  right: "กระจกข้างขวา",
  "road-left": "มองทางด้านซ้าย",
  "road-right": "มองทางด้านขวา",
  "shoulder-left": "มองจุดอับด้านซ้าย",
  "shoulder-right": "มองจุดอับด้านขวา",
};
export const mirrorViews = ["front", "rear", "left", "right"];
// Car-local metres. +X is the driver's side and -Z is the front bumper.
export const neck = new Vector3(0.385, 1.235, 0.35);
const eyeOffset = new Vector3(0, 0.085, -0.085);
const neutralEye = neck.clone().add(eyeOffset);
const up = new Vector3(0, 1, 0);

function mirror(x, y, z, width, height, rearward) {
  const position = new Vector3(x, y, z);
  const normal = neutralEye
    .clone()
    .sub(position)
    .normalize()
    .add(new Vector3(...rearward).normalize())
    .normalize();
  const right = new Vector3().crossVectors(up, normal).normalize();
  const orientation = new Quaternion().setFromRotationMatrix(
    new Matrix4().makeBasis(right, normal.clone().cross(right), normal),
  );
  return { position, orientation, width, height };
}
export const mounts = {
  rear: mirror(0.008, 1.435, -0.59, 0.266, 0.077, [-0.015, -0.075, 1]),
  left: mirror(-0.994, 1.045, -0.59, 0.209, 0.128, [-0.18, -0.085, 1]),
  right: mirror(0.994, 1.045, -0.59, 0.209, 0.128, [0.18, -0.085, 1]),
  console: { position: new Vector3(-0.075, 0.916, -0.515), width: 0.287, height: 0.142 },
};
export const backupMount = { position: new Vector3(0, 0.74, 2.24), pitch: -0.31, fov: 106 };
export const isCloseup = (view) => Object.hasOwn(mounts, view);

export function headTarget(view, look) {
  const lean = new Vector3();
  if (isCloseup(view)) {
    const delta = mounts[view].position.clone().sub(neutralEye);
    lean.copy(delta).multiplyScalar(0.2).clampLength(0, 0.145);
    let yaw = 0,
      pitch = 0;
    for (let i = 0; i < 4; i++) {
      const eye = eyeOffset
        .clone()
        .applyEuler(new Euler(pitch, -yaw, 0, "YXZ"))
        .add(neck)
        .add(lean);
      delta.copy(mounts[view].position).sub(eye);
      yaw = Math.atan2(delta.x, -delta.z);
      pitch = Math.atan2(delta.y, Math.hypot(delta.x, delta.z));
    }
    return { yaw, pitch, lean, zoom: view === "console" ? 1.42 : 1.36 };
  }
  const shoulder = MathUtils.smoothstep(Math.abs(look.x), 0.55, 1);
  lean.set(Math.sign(look.x) * 0.074 * shoulder, 0, -0.061 * shoulder);
  return {
    yaw: look.x * headYawLimit,
    pitch: neutralPitch - look.y * (look.y > 0 ? headPitchDown : headPitchUp),
    lean,
    zoom: 1,
  };
}
export function observedDirection(view, eyes) {
  if (isCloseup(view)) {
    const target = headTarget(view);
    return Math.hypot(eyes.yaw - target.yaw, eyes.pitch - target.pitch) < 0.14 ? view : "looking";
  }
  const side = eyes.yaw < 0 ? "left" : "right";
  if (Math.abs(eyes.pitch - neutralPitch) < 0.36) {
    if (Math.abs(eyes.yaw) > rad(97)) return "shoulder-" + side;
    if (Math.abs(eyes.yaw) > rad(23)) return "road-" + side;
  }
  return Math.abs(eyes.yaw) < 0.06 && Math.abs(eyes.pitch - neutralPitch) < 0.05 ? "front" : "looking";
}

export function createDriverRig() {
  const body = new Group(),
    pivot = new Group();
  const camera = new PerspectiveCamera(62, 1, 0.023, 450);
  pivot.name = "Driver Head Pivot";
  pivot.rotation.order = "YXZ";
  camera.position.copy(eyeOffset);
  body.add(pivot);
  pivot.add(camera);
  function update(car, eyes, aspect) {
    body.position.set(car.x, 0, car.z);
    body.rotation.y = -car.yaw;
    pivot.position.copy(neck).add(eyes.lean);
    pivot.rotation.y = -eyes.yaw;
    pivot.rotation.x = eyes.pitch;
    const vertical = clamp(MathUtils.radToDeg(2 * Math.atan(Math.tan(rad(53)) / aspect)), 54, 76);
    if (camera.aspect !== aspect || camera.fov !== vertical || camera.zoom !== eyes.zoom) {
      camera.aspect = aspect;
      camera.fov = vertical;
      camera.zoom = eyes.zoom;
      camera.updateProjectionMatrix();
    }
    body.updateMatrixWorld(true);
  }
  return { body, pivot, camera, update };
}

// The virtual eye is reflected across the real glass plane. Its asymmetric
// frustum passes through the four edges, including when the driver leans.
export function reflectCamera(camera, eye, surface) {
  const origin = new Vector3().setFromMatrixPosition(surface.matrixWorld);
  const orientation = surface.getWorldQuaternion(new Quaternion());
  const right = new Vector3(1, 0, 0).applyQuaternion(orientation);
  const top = new Vector3(0, 1, 0).applyQuaternion(orientation);
  const normal = new Vector3(0, 0, 1).applyQuaternion(orientation);
  const delta = eye.getWorldPosition(new Vector3()).sub(origin);
  const distance = delta.dot(normal);
  if (distance < 0.02) return false;
  camera.position
    .copy(origin)
    .add(delta)
    .addScaledVector(normal, -2 * distance);
  camera.quaternion.setFromRotationMatrix(
    new Matrix4().makeBasis(right.clone().negate(), top, normal.clone().negate()),
  );
  const { width, height } = surface.userData;
  const x = delta.dot(right),
    y = -delta.dot(top);
  camera.near = distance + 0.002;
  const scale = camera.near / distance;
  camera.projectionMatrix.makePerspective(
    (x - width / 2) * scale,
    (x + width / 2) * scale,
    (y + height / 2) * scale,
    (y - height / 2) * scale,
    camera.near,
    camera.far,
  );
  camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
  camera.updateMatrixWorld();
  return true;
}
export function setBackupCamera(camera, body, aspect) {
  camera.position.copy(backupMount.position).applyMatrix4(body.matrixWorld);
  camera.rotation.set(backupMount.pitch, body.rotation.y + Math.PI, 0, "YXZ");
  camera.aspect = aspect;
  camera.near = 0.04;
  camera.fov = MathUtils.radToDeg(2 * Math.atan(Math.tan(rad(backupMount.fov / 2)) / aspect));
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld();
}

// Project the actual control face, including its orientation and near clipping.
export function projectedFace(face, camera) {
  const { width, height } = face.userData;
  const transform = new Matrix4().multiplyMatrices(camera.matrixWorldInverse, face.matrixWorld);
  const corners = [
    [-1, 1],
    [1, 1],
    [1, -1],
    [-1, -1],
  ].map(([x, y]) => new Vector3((x * width) / 2, (y * height) / 2, 0).applyMatrix4(transform));
  if (corners.every((p) => p.z >= -camera.near)) return null;
  if (
    new Vector3()
      .crossVectors(corners[3].clone().sub(corners[0]), corners[1].clone().sub(corners[0]))
      .dot(corners[0]) >= 0
  )
    return null;
  const points = [];
  for (let i = 0; i < corners.length; i++) {
    const a = corners[i],
      b = corners[(i + 1) % corners.length];
    if (a.z <= -camera.near) points.push(a);
    if (a.z < -camera.near !== b.z < -camera.near)
      points.push(a.clone().lerp(b, (-camera.near - a.z) / (b.z - a.z)));
  }
  const xy = points
    .map((p) => p.applyMatrix4(camera.projectionMatrix))
    .map((p) => [(1 + p.x) / 2, (1 - p.y) / 2]);
  if ([0, 1].some((axis) => xy.every((p) => p[axis] < 0) || xy.every((p) => p[axis] > 1))) return null;
  return xy;
}
