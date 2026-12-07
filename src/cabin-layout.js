// Locations are measured on the 800 × 450 reference image of the cabin.
function roundedGlass(points) {
  return points.flatMap(([x, y], i) => {
    const [nextX, nextY] = points[(i + 1) % points.length];
    return [[x * 0.78 + nextX * 0.22, y * 0.78 + nextY * 0.22],
      [x * 0.22 + nextX * 0.78, y * 0.22 + nextY * 0.78]];
  });
}
export const glass = {
  rear: [
    [195, 52],
    [198, 43],
    [205, 40],
    [334, 39],
    [342, 42],
    [346, 50],
    [349, 68],
    [346, 74],
    [340, 76],
    [203, 76],
    [195, 73],
    [193, 68],
  ],
  left: roundedGlass([
    [0, 206],
    [17, 202],
    [27, 202],
    [32, 206],
    [35, 214],
    [32, 235],
    [27, 241],
    [19, 243],
    [0, 240], [-18, 237], [-32, 235], [-38, 232], [-40, 226],
    [-40, 218], [-36, 214], [-25, 211], [-12, 208],
  ]),
  right: roundedGlass([
    [751, 205],
    [755, 199],
    [764, 197],
    [780, 199],
    [800, 204], [820, 209], [834, 213], [841, 218], [841, 226],
    [836, 231], [821, 235], [800, 240],
    [774, 246],
    [759, 246],
    [752, 242],
    [749, 234],
    [749, 216],
  ]),
};
export const sideMargin = 96;
export const cabinHeight = 1.115;
export const cabinTop = -0.015;

// Camera axes are measured from the vehicle centre. Positive ahead faces the windscreen.
export const screen = { x: 243, y: 295, width: 124, height: 63 };
export const displaySurfaces = {
  ...glass,
  backup: [
    [screen.x, screen.y], [screen.x + screen.width, screen.y],
    [screen.x + screen.width, screen.y + screen.height], [screen.x, screen.y + screen.height],
  ],
};

export const cameraMounts = {
  front: { side: 0.4, ahead: 0.32, height: 1.28, yaw: 0, pitch: 0, fov: 79, shift: 0.42 },
  rear: { side: 0, ahead: -1.65, height: 1.18, yaw: Math.PI, pitch: 0, fov: 76, shift: 0.16 },
  left: { side: -0.94, ahead: 0.45, height: 1.18, yaw: -Math.PI + 0.34, pitch: 0, fov: 56, shift: 0.16 },
  right: { side: 0.94, ahead: 0.45, height: 1.18, yaw: Math.PI - 0.34, pitch: 0, fov: 56, shift: 0.16 },
  backup: { side: 0, ahead: -2.26, height: 0.78, yaw: Math.PI, pitch: -0.29, fov: 108, shift: 0 },
  "shoulder-left": { side: 0.39, ahead: 0.32, height: 1.28, yaw: -1.38, pitch: 0, fov: 85, shift: 0.04 },
  "shoulder-right": { side: 0.39, ahead: 0.32, height: 1.28, yaw: 1.38, pitch: 0, fov: 85, shift: 0.04 },
};

export const inCabin = (view) => !view.startsWith("shoulder-");
export const cabinY = (y) => cabinTop + cabinHeight * y / 450;
export const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

// Translate and scale the complete cabin, including its live glass and hit targets.
const focusPoints = {
  rear: [271, 58, 2.55],
  left: [0, 221, 3.3],
  right: [799, 221, 2.95],
  console: [305, 326, 2.65],
};
export function seatFrame(view, look) {
  const focus = focusPoints[view];
  if (focus) {
    const [x, y, scale] = focus;
    const edge = (scale - 1) / 2;
    const sideEdge = edge + sideMargin / 800 * scale;
    return {
      x: clamp((0.5 - x / 800) * scale, -sideEdge, sideEdge),
      y: clamp((0.5 - cabinY(y)) * scale, -edge, edge),
      scale,
    };
  }
  if (view !== "front") return { x: 0, y: 0, scale: 1 };
  const edge = Math.max(Math.abs(look.x), Math.abs(look.y)) * 0.16;
  return { x: -look.x * 0.16, y: -look.y * 0.16, scale: 1 + 2 * edge };
}
