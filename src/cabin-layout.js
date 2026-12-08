import { Group, MathUtils, Matrix4, PerspectiveCamera, Quaternion, Vector3, Vector4 } from "three";

export const clamp = MathUtils.clamp;
const rad = MathUtils.degToRad;
export const headYawLimit = rad(133);
export const headPitchUp = rad(54),
  headPitchDown = rad(63);
export const glanceDirections = {
  "shoulder-left": -1,
  "shoulder-right": 1,
  "road-left": -65 / 133,
  "road-right": 65 / 133,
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
export const isCloseup = (view) => view === "console" || Object.hasOwn(mirrors, view);
export function observedDirection(view, eyes) {
  if (isCloseup(view)) return view;
  const side = eyes.yaw < 0 ? "left" : "right";
  if (Math.abs(eyes.pitch - restingPitch) < 0.32) {
    if (Math.abs(eyes.yaw) > rad(101)) return "shoulder-" + side;
    if (Math.abs(eyes.yaw) > rad(25)) return "road-" + side;
  }
  return Math.abs(eyes.yaw) < 0.045 && Math.abs(eyes.pitch - restingPitch) < 0.025 ? "front" : "looking";
}

// Metres in the vehicle frame. +X is the driver's right and -Z is forward.
const neck = new Vector3(0.395, 1.178, 0.225);
const eyeOffset = new Vector3(0, 0.092, -0.088);
const restingPitch = rad(-9);
const up = new Vector3(0, 1, 0);
function mirror(position, width, height, rearward) {
  const centre = new Vector3(...position);
  const toDriver = neck.clone().add(eyeOffset).sub(centre).normalize();
  const normal = toDriver.add(new Vector3(...rearward).normalize()).normalize();
  const right = up.clone().cross(normal).normalize();
  const vertical = normal.clone().cross(right);
  return {
    centre,
    width,
    height,
    normal,
    right,
    vertical,
    rotation: new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(right, vertical, normal)),
  };
}
export const mirrors = {
  rear: mirror([0.012, 1.425, -0.655], 0.247, 0.073, [-0.04, -0.003, 1]),
  left: mirror([-0.995, 1.066, -0.715], 0.179, 0.106, [-0.22, -0.025, 1]),
  right: mirror([0.995, 1.066, -0.715], 0.179, 0.106, [0.22, -0.025, 1]),
};
export const monitor = {
  centre: new Vector3(-0.035, 0.951, -0.677),
  width: 0.326,
  height: 0.152,
  tilt: -0.19,
};
export const wheel = { centre: new Vector3(0.395, 0.874, -0.421), radius: 0.182, tilt: -0.37 };
export const switches = [
  ["hazards", "ไฟฉุกเฉิน"],
  ["engine", "สตาร์ตหรือดับเครื่อง"],
  ["parking", "เบรกมือไฟฟ้า"],
  ["belt", "เข็มขัดนิรภัย"],
];
export const switchPanel = { x: -0.035, y: 0.814, z: -0.63, width: 0.344, height: 0.056, tilt: -0.34 };
export const backup = { x: 0, y: 0.77, z: 2.23, pitch: rad(-19), fov: 104 };

// A short lean remains inside the seat's head clearance even at the door mirror.
const leans = {
  left: [-0.13, 0.012, -0.1],
  rear: [-0.074, 0.016, -0.085],
  right: [0.079, 0.008, -0.078],
  console: [-0.115, -0.033, -0.09],
};
export function viewTarget(view, look) {
  const lean = leans[view];
  if (!lean)
    return {
      yaw: look.x * headYawLimit,
      pitch: restingPitch - look.y * (look.y > 0 ? headPitchDown : headPitchUp),
      x: 0,
      y: 0,
      z: 0,
      zoom: 1,
    };
  const target = view === "console" ? monitor.centre : mirrors[view].centre;
  const delta = target
    .clone()
    .sub(neck)
    .sub(new Vector3(...lean));
  delta.y -= eyeOffset.y;
  return {
    yaw: Math.atan2(delta.x, -delta.z),
    pitch: Math.atan2(delta.y, Math.hypot(delta.x, delta.z)),
    x: lean[0],
    y: lean[1],
    z: lean[2],
    zoom: view === "console" ? 1.26 : 1.31,
  };
}
export function easeHead(head, target, dt, immediate = false) {
  const blend = immediate ? 1 : 1 - Math.exp(-Math.max(0, dt) * 16);
  for (const key of Object.keys(target)) {
    const diff = target[key] - head[key];
    head[key] = Math.abs(diff) < 0.00012 ? target[key] : head[key] + diff * blend;
  }
}
export function createRig() {
  const vehicle = new Group(),
    pivot = new Group();
  vehicle.name = "Vehicle";
  pivot.name = "Driver Head Pivot";
  vehicle.add(pivot);
  const camera = new PerspectiveCamera(64, 1, 0.025, 450);
  camera.position.copy(eyeOffset);
  pivot.add(camera);
  const eye = new Vector3();
  return {
    vehicle,
    pivot,
    camera,
    eye,
    update(car, head, aspect) {
      vehicle.position.set(car.x, car.y || 0, car.z);
      vehicle.rotation.set(car.pitch || 0, -car.yaw, 0, "YXZ");
      pivot.position.set(neck.x + head.x, neck.y + head.y, neck.z + head.z);
      pivot.rotation.set(head.pitch, -head.yaw, 0, "YXZ");
      // Limit vertical distortion on tall screens and keep useful vertical sight on ultrawide screens.
      const fov = clamp(2 * Math.atan(Math.tan(rad(51)) / aspect), rad(52), rad(78));
      if (camera.aspect !== aspect || camera.zoom !== head.zoom || camera.fov !== MathUtils.radToDeg(fov)) {
        camera.aspect = aspect;
        camera.fov = MathUtils.radToDeg(fov);
        camera.zoom = head.zoom;
        camera.updateProjectionMatrix();
      }
      vehicle.updateMatrixWorld(true);
      eye.copy(camera.position).applyMatrix4(pivot.matrix);
    },
  };
}

// Construct an off-axis frustum through the actual edges of a planar mirror.
// The virtual eye is behind the glass. The mirror plane is also the near clip
// plane, so geometry between the virtual eye and the mirror cannot intrude.
export function positionFeed(camera, name, rig) {
  if (name === "backup") {
    camera.position.set(backup.x, backup.y, backup.z);
    camera.rotation.set(backup.pitch, Math.PI, 0, "YXZ");
    camera.near = 0.08;
    camera.aspect = monitor.width / monitor.height;
    camera.fov = MathUtils.radToDeg(2 * Math.atan(Math.tan(rad(backup.fov / 2)) / camera.aspect));
    camera.updateProjectionMatrix();
  } else {
    const { centre, normal, right, vertical, width, height } = mirrors[name];
    const delta = rig.eye.clone().sub(centre);
    const distance = Math.max(0.01, delta.dot(normal));
    camera.position.copy(rig.eye).addScaledVector(normal, -2 * distance);
    camera.quaternion.setFromRotationMatrix(
      new Matrix4().makeBasis(right.clone().negate(), vertical, normal.clone().negate()),
    );
    const x = delta.dot(right),
      y = -delta.dot(vertical);
    camera.near = distance;
    camera.projectionMatrix.makePerspective(
      x - width / 2,
      x + width / 2,
      y + height / 2,
      y - height / 2,
      distance,
      camera.far,
    );
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
  }
  camera.updateMatrix();
  camera.matrixWorld.multiplyMatrices(rig.vehicle.matrixWorld, camera.matrix);
  camera.matrixWorldInverse.copy(camera.matrixWorld).invert();
  // The feed cameras are positioned in vehicle space and rendered without a scene parent.
  camera.matrixWorldAutoUpdate = false;
}

// Clip the face in homogeneous space before the perspective divide. A control
// crossing the near plane or an edge remains attached to its visible surface,
// without enormous off-screen DOM hit targets or buttons on a back-facing face.
export function projectSurface(surface, projection) {
  const { centre, right, vertical, width, height } = surface;
  let polygon = [[-1, 1], [1, 1], [1, -1], [-1, -1]].map(([x, y]) => {
    const p = centre.clone().addScaledVector(right, x * width / 2)
      .addScaledVector(vertical, y * height / 2);
    return new Vector4(p.x, p.y, p.z, 1).applyMatrix4(projection);
  });
  const planes = [p => p.z + p.w, p => p.w - p.z,
    p => p.x + p.w, p => p.w - p.x, p => p.y + p.w, p => p.w - p.y];
  for (const distance of planes) {
    if (polygon.length < 3) return null;
    const clipped = [];
    for (let i = 0; i < polygon.length; i++) {
      const a = polygon[i], b = polygon[(i + 1) % polygon.length];
      const da = distance(a), db = distance(b);
      if (da >= 0) clipped.push(a);
      if ((da >= 0) !== (db >= 0)) clipped.push(a.clone().lerp(b, da / (da - db)));
    }
    polygon = clipped;
  }
  if (polygon.length < 3 || polygon.some(p => !Number.isFinite(p.w) || p.w <= 0)) return null;
  const ndc = polygon.map(p => [p.x / p.w, p.y / p.w]);
  const winding = ndc.reduce((sum, a, i) => {
    const b = ndc[(i + 1) % ndc.length];
    return sum + a[0] * b[1] - b[0] * a[1];
  }, 0);
  if (!Number.isFinite(winding) || winding >= -1e-10) return null;
  return ndc.map(([x, y]) => [clamp((x + 1) / 2, 0, 1), clamp((1 - y) / 2, 0, 1)]);
}

function face(centre, width, height, tilt) {
  return {
    centre,
    width,
    height,
    right: new Vector3(1, 0, 0),
    vertical: new Vector3(0, Math.cos(tilt), Math.sin(tilt)),
  };
}
export const surfaces = {
  ...mirrors,
  console: face(monitor.centre, monitor.width, monitor.height, monitor.tilt),
  wheel: face(wheel.centre, wheel.radius * 2, wheel.radius * 2, wheel.tilt),
};
switches.forEach(([id], i) => {
  const p = switchPanel;
  surfaces[id] = face(
    new Vector3(p.x + ((i - 1.5) * p.width) / 4, p.y, p.z),
    (p.width / 4) * 0.97,
    p.height,
    p.tilt,
  );
});
export function localProjection(rig) {
  return new Matrix4()
    .multiplyMatrices(rig.camera.projectionMatrix, rig.camera.matrixWorldInverse)
    .multiply(rig.vehicle.matrixWorld);
}
