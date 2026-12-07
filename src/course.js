// Coordinates are metres. North is negative Z and the course uses left-hand traffic.
export const roads = [
  { x: 0, z: -18, w: 11.4, d: 236 },
  { x: -58, z: -18, w: 10, d: 228 },
  { x: -26, z: -126, w: 74, d: 12 },
  { x: -26, z: 88, w: 74, d: 12 },
  { x: -17, z: -42, w: 91, d: 11.4 },
  { x: 19, z: 37, w: 39, d: 56 },
  { x: 12, z: -12, w: 9.4, d: 56 },
];

export const cones = [];
for (const z of [49, 41, 31, 17, 4, -10, -23]) {
  cones.push({ x: -5.06, z }, { x: 0.25, z: z - 1 });
}
for (let i = 0; i < 8; i++)
  cones.push({ x: 24 + (i % 2) * 2, z: 14 + i * 5.8 });
for (const x of [-17, -27, -37, -47]) cones.push({ x, z: -46.9 });
for (const x of [13.6, 18.4]) cones.push({ x, z: 45.2 });

// The west loop has its own crossing, away from the cone and junction exercises.
export const crosswalk = { x: -58, z: 10, stopZ: 15.1, startX: -64, endX: -52 };
export function pedestrianStride(x) {
  const distance = x - crosswalk.startX;
  const remaining = crosswalk.endX - x;
  return Math.sin(distance * Math.PI / 0.72) * Math.max(0, Math.min(1, distance * 3, remaining * 3));
}
export const crosswalkPaint = Array.from({ length: 10 }, (_, i) => ({
  x: crosswalk.x - 4.5 + i, z: crosswalk.z, w: 0.48, d: 3.4,
}));
crosswalkPaint.push({ x: -60.5, z: crosswalk.stopZ, w: 4.7, d: 0.32 });

export const targets = {
  stop: { x: -2.7, z: 20, w: 4, d: 9, label: "STOP" },
  turn: { x: -28, z: -39.3, w: 11, d: 4.3, label: "STOP" },
  turnRight: { x: 17, z: -44.7, w: 9, d: 4.2, label: "STOP" },
  crossWait: { x: -60.5, z: 18.8, w: 4, d: 2.4, label: "STOP" },
  crossExit: { x: -60.5, z: 0, w: 4, d: 5, label: "STOP" },
  line: { x: -2.7, z: -32.4, w: 4.8, d: 2.65, label: "STOP" },
  refuge: { x: 16, z: 17, w: 4, d: 7, label: "STOP" },
  bay: { x: 16, z: 40.9, w: 3.6, d: 7, label: "P" },
};

export function inBox(x, z, box, tolerance = 0) {
  return (
    Math.abs(x - box.x) <= box.w / 2 + tolerance &&
    Math.abs(z - box.z) <= box.d / 2 + tolerance
  );
}

export function canDrive(x, z, yaw) {
  const sin = Math.sin(yaw),
    cos = Math.cos(yaw);
  for (const side of [-0.82, 0.82]) {
    for (const end of [-1.85, 1.85]) {
      const px = x + side * cos + end * sin;
      const pz = z + side * sin - end * cos;
      if (!roads.some((road) => inBox(px, pz, road, 0.45))) return false;
    }
  }
  for (const [px, pz] of [
    [8.2, 36],
    [9.5, 23],
    [9.8, 12.5],
  ]) {
    const dx = px - x,
      dz = pz - z;
    const side = Math.max(0, Math.abs(dx * cos + dz * sin) - 0.87);
    const end = Math.max(0, Math.abs(dx * sin - dz * cos) - 1.95);
    if (side * side + end * end < 0.95 * 0.95) return false;
  }
  for (const cone of cones) {
    const dx = cone.x - x,
      dz = cone.z - z;
    if (
      Math.abs(dx * cos + dz * sin) < 1.07 &&
      Math.abs(dx * sin - dz * cos) < 2.12
    )
      return false;
  }
  return true;
}
