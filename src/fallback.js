import { assetUrl } from "./assets.js";
// Perspective renderer for devices that cannot create a WebGL2 context.
import { cones, roads, targets, crosswalkPaint, pedestrianStride } from "./course.js";
import { CanvasTexture, PerspectiveCamera, Vector3 } from "three";
import { createDriverRig, projectedFace, reflectCamera, setBackupCamera } from "./cabin-layout.js";
import { createCockpit } from "./cockpit.js";
import { softwareCabin } from "./software-cabin.js";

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
  function paint(ctx,car,camera,vw,vh,ownFlank=false) {
    ctx.save();
    ctx.fillStyle="#bbcbd1";
    ctx.fillRect(0,0,vw,vh);
    const direction=camera.getWorldDirection(new Vector3());
    const yaw=Math.atan2(direction.x,-direction.z), cs=Math.cos(yaw);
    const pitch=Math.asin(direction.y), projection=camera.projectionMatrix.elements;
    const focal=vw*projection[0]/2, focalY=vh*projection[5]/2;
    const centreX=vw*(1-projection[8])/2, centreY=vh*(1+projection[9])/2;
    const horizon=centreY+focalY*Math.tan(pitch);
    const eye=camera.getWorldPosition(new Vector3()), eyeX=eye.x,eyeZ=eye.z;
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
      const e=camera.matrixWorldInverse.elements;
      return [e[0]*wx+e[4]*wy+e[8]*wz+e[12], e[1]*wx+e[5]*wy+e[9]*wz+e[13],
        -(e[2]*wx+e[6]*wy+e[10]*wz+e[14])];
    };
    const project = (p) => [
      centreX + (focal * p[0]) / p[2],
      centreY - (focalY * p[1]) / p[2],
    ];
    function poly(points, color) {
      const p = points.map(toCamera),
        out = [];
      p.forEach((v, i) => {
        const u = p[(i + p.length - 1) % p.length],
          hit = v[2] > camera.near !== u[2] > camera.near;
        if (hit) {
          const t = (camera.near - u[2]) / (v[2] - u[2]);
          out.push([u[0] + (v[0] - u[0]) * t, u[1] + (v[1] - u[1]) * t, camera.near]);
        }
        if (v[2] > camera.near) out.push(v);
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
    objects.push({ ...(traffic ?? {x:23,z:5.7,yaw:1.22}), kind:"sedan" });
    if(ownFlank) objects.push({x:car.x,z:car.z,yaw:car.yaw,kind:"sedan"});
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
  const rig = createDriverRig(),
    cockpit = createCockpit({ software: true }),
    draw = softwareCabin(),
    drawRear = softwareCabin();
  rig.body.add(cockpit.root);
  const feedCam = new PerspectiveCamera(60, 1, 0.04, 450);
  const feeds = Object.entries({ ...cockpit.mirrors, backup: cockpit.display }).map(([name, face]) => {
    const image = document.createElement("canvas");
    image.width = name === "backup" ? 240 : 160;
    image.height = Math.round((image.width * face.userData.height) / face.userData.width);
    const texture = new CanvasTexture(image);
    if (name !== "backup") face.material.map = texture;
    return {
      name,
      face,
      image,
      texture,
      ctx: image.getContext("2d", { willReadFrequently: true }),
      last: -Infinity,
      seen: false,
    };
  });
  const backup = feeds.find((f) => f.name === "backup");
  let level = 1,
    lastPose = "",
    pending = false;
  function resize(width, height) {
    w = width;
    h = height;
    const scale = Math.min(1, [440, 600, 760][level] / Math.max(w, h));
    canvas.width = Math.max(1, Math.round(w * scale));
    canvas.height = Math.max(1, Math.round(h * scale));
  }
  return {
    rig,
    cockpit,
    resize,
    get pending() {
      return pending;
    },
    get calls() {
      return null;
    },
    setQuality(value) {
      level = value;
      resize(w, h);
    },
    setTarget(value) {
      target = value;
    },
    setTraffic(value, walker) {
      traffic = value;
      pedestrian = walker;
    },
    render(car, view, time, force, eyes, sceneKey) {
      rig.update(car, eyes, w / h);
      cockpit.update(car, time, backup.texture);
      cockpit.root.updateWorldMatrix(false, true);
      pending = false;
      for (const f of feeds) {
        const visible = (f !== backup || car.gear === "R") && projectedFace(f.face, rig.camera) !== null;
        if (!visible) {
          f.seen = false;
          continue;
        }
        if (force || sceneKey !== lastPose) f.stale = true;
        if (f.seen && !f.stale) continue;
        if (!force && f.seen && time - f.last < (f === backup || view === f.name ? 0.08 : 0.16)) {
          pending = true;
          continue;
        }
        if (f === backup) setBackupCamera(feedCam, rig.body, f.image.width / f.image.height);
        else if (!reflectCamera(feedCam, rig.camera, f.face)) continue;
        paint(f.ctx, car, feedCam, f.image.width, f.image.height, f.name === "left" || f.name === "right");
        if (f.name === "rear") {
          for (const mirror of Object.values(cockpit.mirrors)) mirror.visible = false;
          drawRear(f.ctx, cockpit.root, feedCam, f.image.width, f.image.height);
          for (const mirror of Object.values(cockpit.mirrors)) mirror.visible = true;
        }
        f.texture.needsUpdate = true;
        f.seen = true;
        f.stale = false;
        f.last = time;
      }
      lastPose = sceneKey;
      paint(ctx, car, rig.camera, canvas.width, canvas.height);
      draw(ctx, cockpit.root, rig.camera, canvas.width, canvas.height);
    },
  };
}
