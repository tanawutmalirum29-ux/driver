import { assetUrl } from "./assets.js";
// Perspective renderer for devices that cannot create a WebGL2 context.
import { cones, roads, targets } from "./course.js";
import { cameraMounts, displaySurfaces, cabinY, inCabin } from "./cabin-layout.js";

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
    traffic;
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
  function paint(car, view, x, y, vw, vh, mirrored, look, frame) {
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
    const yaw = car.yaw + mount.yaw + (look?.x ?? 0) * 1.10;
    const pitch = mount.pitch - (look?.y ?? 0) * 0.20;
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
      { x: -22, z: 11, kind: "school" },
      { x: 23, z: -12, kind: "school" },
    ];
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
      } else if (o.kind === "sedan") {
        const xx = o.x,
          zz = o.z + 0.8;
        poly(
          [
            [xx - 2.1, 0.32, zz],
            [xx + 2.1, 0.32, zz],
            [xx + 2.1, 0.8, zz],
            [xx + 0.9, 0.93, zz],
            [xx + 0.46, 1.34, zz],
            [xx - 0.65, 1.34, zz],
            [xx - 1.25, 0.89, zz],
            [xx - 2.1, 0.78, zz],
          ],
          "#b7bdc0",
        );
        poly(
          [
            [xx - 1.05, 0.94, zz],
            [xx + 0.72, 0.94, zz],
            [xx + 0.39, 1.27, zz],
            [xx - 0.61, 1.27, zz],
          ],
          "#4a5d67",
        );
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
    setTraffic(value) {
      traffic = value;
    },
    render(car, view, time, force, look, frame) {
      const seated = inCabin(view);
      paint(car, seated ? "front" : view, 0, 0, w, h, false, view === "front" ? look : null, frame);
      if (!seated) return;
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
