import { assetUrl } from "./assets.js";
// Perspective renderer for devices that cannot create a WebGL2 context.
import { cones, roads, targets, crosswalkPaint, pedestrianStride } from "./course.js";
import { cameraMounts, displaySurfaces, cabinY } from "./cabin-layout.js";

export async function createFallback(canvas) {
  const ctx = canvas.getContext("2d");
  const pictures = await Promise.all(
    ["sky", "tree"].map(async (name) => {
      const i = new Image();
      i.src = assetUrl(name + ".webp");
      await i.decode();
      return i;
    }),
  );
  const [sky, tree] = pictures;
  let w = 1,
    h = 1,
    target,
    traffic,
    pedestrian;
  const trees = [];
  for (let z = -138; z < 105; z += 12) {
    trees.push([-68, z, 10], [43, z + 4, 9]);
  }
  for (let x = -64; x < 55; x += 12) {
    trees.push([x, -146, 11], [x, 108, 9]);
  }
  trees.push(
    [-10.8, 39, 9.4],
    [-11.9, 28, 8.1],
    [10, 5, 9.2],
    [12, -3, 8],
    [-12, -12, 9.6],
    [10, -32, 8.3],
    [-11, -58, 10],
  );
  function paint(car, view, x, y, vw, vh, mirrored, eyes, frame) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(x, y, vw, vh);
    ctx.clip();
    ctx.translate(x, y);
    if (mirrored) {
      ctx.translate(vw, 0);
      ctx.scale(-1, 1);
    }
    const mount = cameraMounts[view];
    const yaw = car.yaw + mount.yaw + (eyes?.yaw ?? 0);
    const pitch = mount.pitch + (eyes?.pitch ?? 0);
    const sn = Math.sin(yaw), cs = Math.cos(yaw);
    const cp = Math.cos(pitch), sp = Math.sin(pitch);
    const scale = frame?.scale ?? 1;
    const focal = scale * vw / (2 * Math.tan(mount.fov * Math.PI / 360));
    const centreY = vh * (0.5 + (frame?.y ?? 0) - mount.shift * scale / 2);
    const centreX = vw * (0.5 + (frame?.x ?? 0));
    const horizon = centreY + focal * Math.tan(pitch);
    const bodyCos = Math.cos(car.yaw), bodySin = Math.sin(car.yaw);
    const eyeX = car.x + mount.side * bodyCos + mount.ahead * bodySin;
    const eyeZ = car.z + mount.side * bodySin - mount.ahead * bodyCos;
    const panoramaWidth = focal * 2 * Math.PI,
      panoramaHeight = panoramaWidth * 0.5;
    const scroll = (((yaw / (2 * Math.PI) + 0.32) % 1) + 1) % 1;
    const origin = centreX - scroll * panoramaWidth;
    for (let i = -1; i <= 1; i++)
      ctx.drawImage(
        sky,
        origin + i * panoramaWidth,
        horizon - panoramaHeight * 0.5,
        panoramaWidth,
        panoramaHeight,
      );
    const toCamera = ([wx, wy, wz]) => {
      const dx = wx - eyeX,
        dz = wz - eyeZ;
      const forward = dx * sn - dz * cs;
      const up = wy - mount.height;
      return [dx * cs + dz * sn, up * cp - forward * sp, forward * cp + up * sp];
    };
    const project = (p) => [
      centreX + (focal * p[0]) / p[2],
      centreY - (focal * p[1]) / p[2],
    ];
    function poly(points, color) {
      const p = points.map(toCamera),
        out = [];
      p.forEach((v, i) => {
        const u = p[(i + p.length - 1) % p.length],
          hit = v[2] > 0.12 !== u[2] > 0.12;
        if (hit) {
          const t = (0.12 - u[2]) / (v[2] - u[2]);
          out.push([u[0] + (v[0] - u[0]) * t, u[1] + (v[1] - u[1]) * t, 0.12]);
        }
        if (v[2] > 0.12) out.push(v);
      });
      if (out.length < 3) return;
      ctx.fillStyle = color;
      ctx.beginPath();
      out
        .map(project)
        .forEach(([a, b], i) => (i ? ctx.lineTo(a, b) : ctx.moveTo(a, b)));
      ctx.closePath();
      ctx.fill();
    }
    function ground(cx, cz, ww, dd, color) {
      poly(
        [
          [cx - ww / 2, 0, cz - dd / 2],
          [cx + ww / 2, 0, cz - dd / 2],
          [cx + ww / 2, 0, cz + dd / 2],
          [cx - ww / 2, 0, cz + dd / 2],
        ],
        color,
      );
    }
    ground(0, 0, 350, 350, "#85915f");
    roads.forEach((r) => ground(r.x, r.z, r.w, r.d, "#777675"));
    for (let z = -116; z < 84; z += 8) {
      if (Math.abs(z + 42) > 6) ground(0, z, 0.14, 3.7, "#d7ad4d");
    }
    for (const [a, b] of [
      [-118, -48],
      [-36, 82],
    ])
      for (const xx of [-5.1, 5.1])
        ground(xx, (a + b) / 2, 0.12, b - a, "#e3e0d3");
    for (const stripe of crosswalkPaint) ground(stripe.x, stripe.z, stripe.w, stripe.d, "#e8e7e0");
    ground(-2.7, -35.9, 5.1, 0.42, "#e8e7e0");
    if (target) {
      const t = targets[target];
      for (const side of [-1, 1]) {
        ground(t.x + (side * t.w) / 2, t.z, 0.13, t.d, "#ef9147");
        ground(t.x, t.z + (side * t.d) / 2, t.w, 0.13, "#ef9147");
      }
    }
    const objects = [
      ...trees.map(([a, b, hh]) => ({ x: a, z: b, h: hh, kind: "tree" })),
      ...cones.map((c) => ({ ...c, kind: "cone" })),
      { x: -6.55, z: -34.8, kind: "stopSign" },
      { x: -22, z: 11, kind: "school" },
      { x: 23, z: -12, kind: "school" },
    ];
    if (pedestrian) objects.push({ ...pedestrian, kind: "pedestrian" });
    if (traffic) objects.push({ ...traffic, kind: "sedan" });
    objects.forEach((o) => (o.p = toCamera([o.x, 0, o.z])));
    objects.sort((a, b) => b.p[2] - a.p[2]);
    for (const o of objects) {
      if (o.p[2] < 0.4) continue;
      const [xx, yy] = project(o.p),
        scale = focal / o.p[2];
      if (o.kind === "tree")
        ctx.drawImage(
          tree,
          xx - scale * o.h * 0.58,
          yy - scale * o.h,
          scale * o.h * 1.16,
          scale * o.h,
        );
      else if (o.kind === "cone") {
        ctx.fillStyle = "#2e3131";
        ctx.fillRect(
          xx - 0.2 * scale,
          yy - 0.055 * scale,
          0.4 * scale,
          0.08 * scale,
        );
        ctx.beginPath();
        ctx.moveTo(xx - 0.15 * scale, yy);
        ctx.lineTo(xx - 0.025 * scale, yy - 0.7 * scale);
        ctx.lineTo(xx + 0.025 * scale, yy - 0.7 * scale);
        ctx.lineTo(xx + 0.15 * scale, yy);
        ctx.closePath();
        ctx.fillStyle = "#ee7227";
        ctx.fill();
        for (const level of [0.28, 0.49]) {
          ctx.fillStyle = "#f6ecdc";
          const width = (0.32 - level * 0.35) * scale;
          ctx.fillRect(
            xx - width / 2,
            yy - level * scale,
            width,
            0.075 * scale,
          );
        }
      } else if (o.kind === "stopSign") {
        ctx.fillStyle = "#626b69";
        ctx.fillRect(xx - 0.04 * scale, yy - 2.5 * scale, 0.08 * scale, 2.5 * scale);
        ctx.beginPath();
        for (let i = 0; i < 8; i++) {
          const angle = (i + 0.5) * Math.PI / 4;
          const x = xx + Math.cos(angle) * 0.48 * scale;
          const y = yy - 2.52 * scale + Math.sin(angle) * 0.48 * scale;
          if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y);
        }
        ctx.closePath();
        ctx.fillStyle = eyeZ > o.z ? "#be3c32" : "#8a908e";
        ctx.fill();
        if (eyeZ > o.z) {
          ctx.fillStyle = "white";
          ctx.font = "bold " + scale * 0.25 + "px Arial";
          ctx.textAlign = "center";
          ctx.fillText("STOP", xx, yy - scale * 2.43);
        }
      } else if (o.kind === "pedestrian") {
        ctx.save();
        ctx.translate(xx, yy);
        ctx.scale(scale, scale);
        const stride = pedestrianStride(o.x) * cs;
        ctx.lineCap = "round";
        for (const side of [-1, 1]) {
          ctx.strokeStyle = "#365267";
          ctx.lineWidth = 0.16;
          ctx.beginPath();
          ctx.moveTo(0, -0.86);
          ctx.lineTo(side * (0.09 + stride * 0.29), -0.09);
          ctx.stroke();
        }
        ctx.fillStyle = "#c77b40";
        ctx.beginPath(); ctx.ellipse(0, -1.14, 0.20, 0.36, 0, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = "#c78f6c";
        ctx.beginPath(); ctx.arc(0, -1.59, 0.145, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = "#44372e";
        ctx.beginPath(); ctx.arc(0, -1.62, 0.14, Math.PI, Math.PI * 2); ctx.fill();
        ctx.restore();
      } else if (o.kind === "sedan") {
        const sy = Math.sin(o.yaw), cy = Math.cos(o.yaw);
        const side = (eyeX - o.x) * cy + (eyeZ - o.z) * sy >= 0 ? 1 : -1;
        const end = (eyeX - o.x) * sy - (eyeZ - o.z) * cy >= 0 ? 1 : -1;
        const face = (points, color) => poly(points.map(([x, y, ahead]) =>
          [o.x + x * cy + ahead * sy, y, o.z + x * sy - ahead * cy]), color);
        face([[side * 0.86, 0.28, -2.1], [side * 0.86, 0.28, 2.1],
          [side * 0.86, 0.85, 2.1], [side * 0.73, 0.96, 1.08], [side * 0.64, 1.39, 0.43],
          [side * 0.64, 1.39, -0.62], [side * 0.79, 0.93, -1.42], [side * 0.86, 0.83, -2.1]], "#a7adb1");
        face([[-0.86, 0.28, end * 2.1], [0.86, 0.28, end * 2.1], [0.86, 0.85, end * 2.1], [-0.86, 0.85, end * 2.1]], "#c3c8ca");
        face([[-0.77, 0.94, end * 1.13], [0.77, 0.94, end * 1.13],
          [0.64, 1.38, end * 0.46], [-0.64, 1.38, end * 0.46]], "#526b77");
        for (const lamp of [-0.61, 0.61])
          face([[lamp - 0.16, 0.61, end * 2.11], [lamp + 0.16, 0.61, end * 2.11],
            [lamp + 0.16, 0.75, end * 2.11], [lamp - 0.16, 0.75, end * 2.11]], end > 0 ? "#faf0cc" : "#ae4440");
      } else {
        const sx = o.x,
          sz = o.z;
        poly(
          [
            [sx - 6, 0, sz + 14],
            [sx + 6, 0, sz + 14],
            [sx + 6, 6, sz + 14],
            [sx - 6, 6, sz + 14],
          ],
          "#d2cec4",
        );
        const face = sx + (sx < 0 ? 6 : -6);
        poly(
          [
            [face, 0, sz - 14],
            [face, 0, sz + 14],
            [face, 6, sz + 14],
            [face, 6, sz - 14],
          ],
          "#b2b5ad",
        );
        for (let q = -12; q < 13; q += 3.4)
          poly(
            [
              [face, 2.5, sz + q],
              [face, 2.5, sz + q + 2.7],
              [face, 4.9, sz + q + 2.7],
              [face, 4.9, sz + q],
            ],
            "#607a84",
          );
      }
    }
    ctx.restore();
  }
  return {
    resize(width, height) {
      w = width;
      h = height;
      canvas.width = w;
      canvas.height = h;
    },
    setTarget(value) {
      target = value;
    },
    setTraffic(value, walker) {
      traffic = value;
      pedestrian = walker;
    },
    render(car, view, time, force, eyes, frame) {
      paint(car, "front", 0, 0, w, h, false, eyes, frame);
      for (const [name, p] of Object.entries(displaySurfaces)) {
        if (name === "backup" && car.gear !== "R") continue;
        const points = p.map(([a, b]) => [
          (0.5 + frame.x + (a / 800 - 0.5) * frame.scale) * w,
          (0.5 + frame.y + (cabinY(b) - 0.5) * frame.scale) * h,
        ]);
        const xx = points.map((q) => q[0]),
          yy = points.map((q) => q[1]);
        ctx.save();
        ctx.beginPath();
        points.forEach(([a, b], i) =>
          i ? ctx.lineTo(a, b) : ctx.moveTo(a, b),
        );
        ctx.closePath();
        ctx.clip();
        paint(
          car,
          name,
          Math.min(...xx),
          Math.min(...yy),
          Math.max(...xx) - Math.min(...xx),
          Math.max(...yy) - Math.min(...yy),
          true,
        );
        ctx.restore();
      }
    },
  };
}
