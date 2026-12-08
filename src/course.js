// Metres in the active street's frame. The car faces -Z at the start.
export const targets = {
  stop: { x: -2.7, z: -35, w: 4, d: 9 },
  turn: { x: -28, z: -39.3, w: 11, d: 4.3 },
  turnRight: { x: 17, z: -44.7, w: 9, d: 4.2 },
  line: { x: -2.7, z: -32.4, w: 4.8, d: 2.65 },
  through: { x: -2.7, z: -56, w: 4.3, d: 7 },
  refuge: { x: 0, z: -17, w: 3.6, d: 7 },
  bay: { x: 0, z: 13.9, w: 3.6, d: 7 },
  crossWait: { x: -2.5, z: -24.2, w: 4, d: 2.4 },
  crossExit: { x: -2.5, z: -43, w: 4, d: 5 },
};
export const stopLineZ = -35.92;
export const crosswalk = { z: -33, stopZ: -27.9, startX: -6.3, endX: 6.3 };
export const paceCones = [-5, -13, -21, -28].flatMap(z => [{ x: -5.06, z }, { x: 0.25, z }]);

export function pedestrianStride(x) {
  const distance = x - crosswalk.startX;
  const remaining = crosswalk.endX - x;
  return Math.sin(distance * Math.PI / 0.72) * Math.max(0, Math.min(1, distance * 3, remaining * 3));
}

export function inBox(x, z, box) {
  return Math.abs(x - box.x) <= box.w / 2 && Math.abs(z - box.z) <= box.d / 2;
}

export function clearsCones(x, z, yaw, cones) {
  const sin = Math.sin(yaw), cos = Math.cos(yaw);
  return cones.every(cone => {
    const dx = cone.x - x, dz = cone.z - z;
    return Math.abs(dx * cos + dz * sin) >= 1.07 || Math.abs(dx * sin - dz * cos) >= 2.12;
  });
}

// Unit-size target brackets shared by the GPU renderer and the Canvas mirrors.
export const goalBrackets = [];
for (const side of [-1, 1]) {
  for (const end of [-1, 1]) {
    goalBrackets.push({ x: side * .39, z: end * .49, w: .22, d: .035 },
      { x: side * .49, z: end * .42, w: .035, d: .17 });
  }
}
