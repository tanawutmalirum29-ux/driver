import { assetUrl } from "./assets.js";
// Perspective renderer for devices that cannot create a WebGL2 context.
import { cones, roads, targets, crosswalkPaint, pedestrianStride } from "./course.js";
import { CanvasTexture, PerspectiveCamera } from "three";
import { createRig, localProjection, positionFeed, projectSurface, surfaces } from "./cabin-layout.js";
import { createCockpit } from "./cockpit.js";
import { softwareCabin } from "./software-cabin.js";
import { frameMeter } from "./render-quality.js";
import { cityMap } from "./city-map.js";
import { createCanvasCity } from "./city-canvas.js";

export async function createFallback(canvas) {
  const ctx = canvas.getContext("2d");
  let mapId = "training", atmosphere = "daylight", city = null, disposed = false, weatherFrame = -Infinity;
  const walkingCamera = new PerspectiveCamera(64, 1, 0.04, 1500);
  const pictures = await Promise.all(
    ["sky", "tree", "asphalt", "grass"].map(async (name) => {
      const i = new Image();
      i.src = assetUrl(name + ".webp");
      await i.decode();
      return i;
    }),
  );
  const [sky, tree, asphalt, grass] = pictures;
  const albedo = [asphalt, grass].map((img) => {
    const c = document.createElement("canvas");
    c.width = c.height = 128;
    const g = c.getContext("2d", { willReadFrequently: true });
    g.drawImage(img, 0, 0, 128, 128);
    return g.getImageData(0, 0, 128, 128).data;
  });
  const strips = roads.map((r) => [r.x - r.w / 2, r.x + r.w / 2, r.z - r.d / 2, r.z + r.d / 2]);
  const grounds = new WeakMap();
  // Intersect pixel rays with asphalt in world space. The same stationary road
  // texture therefore moves under both the driver and the reversing camera.
  function terrain(ctx, w, h, camera) {
    let sheet = grounds.get(ctx);
    if (!sheet || sheet.image.width !== w || sheet.image.height !== h) {
      const tile = document.createElement("canvas");
      tile.width = w;
      tile.height = h;
      const brush = tile.getContext("2d");
      sheet = { tile, brush, image: brush.createImageData(w, h) };
      grounds.set(ctx, sheet);
    }
    const e = camera.matrixWorld.elements,
      p = camera.projectionMatrix.elements,
      px = sheet.image.data;
    const du = 2 / (w * p[0]),
      u0 = (1 / w - 1 + p[8]) / p[0];
    px.fill(0);
    for (let y = 0; y < h; y++) {
      const v = (1 - ((y + 0.5) * 2) / h + p[9]) / p[5];
      let dx = e[0] * u0 + e[4] * v - e[8],
        dy = e[1] * u0 + e[5] * v - e[9],
        dz = e[2] * u0 + e[6] * v - e[10];
      if (dy >= 0 && dy + e[1] * du * w >= 0) continue;
      for (let x = 0; x < w; x++, dx += e[0] * du, dy += e[1] * du, dz += e[2] * du) {
        const t = -e[13] / dy;
        if (t < camera.near || t > 350) continue;
        const wx = e[12] + t * dx,
          wz = e[14] + t * dz;
        let road = false;
        for (const s of strips)
          if (wx >= s[0] && wx <= s[1] && wz >= s[2] && wz <= s[3]) {
            road = true;
            break;
          }
        const scale = road ? 128 / 5.4 : 128 / 6.5,
          src = albedo[road ? 0 : 1];
        const i = ((Math.floor(wx * scale) & 127) + ((Math.floor(wz * scale) & 127) << 7)) * 4,
          j = (y * w + x) * 4;
        const fog = Math.min(0.75, t / 310),
          daylight = road ? 0.85 : 0.91;
        px[j] = src[i] * daylight * (1 - fog) + 183 * fog;
        px[j + 1] = src[i + 1] * daylight * (1 - fog) + 194 * fog;
        px[j + 2] = src[i + 2] * daylight * (1 - fog) + 196 * fog;
        px[j + 3] = 255;
      }
    }
    sheet.brush.putImageData(sheet.image, 0, 0);
    ctx.drawImage(sheet.tile, 0, 0);
  }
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
  function paint(ctx, camera, vw, vh, ownCar = null, time = 0) {
    if (mapId === "rama2") {
      city ??= createCanvasCity(cityMap);
      city.paint(ctx, camera, vw, vh, atmosphere, time, ownCar);
      return;
    }
    ctx.save();
    const e = camera.matrixWorld.elements,
      inverse = camera.matrixWorldInverse.elements,
      p = camera.projectionMatrix.elements;
    const eyeX = e[12],
      eyeZ = e[14];
    const yaw = Math.atan2(-e[8], e[10]),
      cs = Math.cos(yaw),
      pitch = Math.asin(Math.max(-1, Math.min(1, -e[9])));
    const focal = (vh * p[5]) / 2,
      centreX = (vw * (1 - p[8])) / 2,
      centreY = (vh * (1 + p[9])) / 2;
    const horizon = centreY + focal * Math.tan(pitch);
    ctx.fillStyle = "#afc6d3";
    ctx.fillRect(0, 0, vw, vh);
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
    const toCamera = ([x, y, z]) => [
      inverse[0] * x + inverse[4] * y + inverse[8] * z + inverse[12],
      inverse[1] * x + inverse[5] * y + inverse[9] * z + inverse[13],
      -(inverse[2] * x + inverse[6] * y + inverse[10] * z + inverse[14]),
    ];
    const project = (p) => [centreX + (focal * p[0]) / p[2], centreY - (focal * p[1]) / p[2]];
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
      out.map(project).forEach(([a, b], i) => (i ? ctx.lineTo(a, b) : ctx.moveTo(a, b)));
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
    terrain(ctx, vw, vh, camera);
    for (let z = -116; z < 84; z += 8) {
      if (Math.abs(z + 42) > 6) ground(0, z, 0.14, 3.7, "#d7ad4d");
    }
    for (const [a, b] of [
      [-118, -48],
      [-36, 82],
    ])
      for (const xx of [-5.1, 5.1]) ground(xx, (a + b) / 2, 0.12, b - a, "#e3e0d3");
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
    if (ownCar) objects.push({ ...ownCar, kind: "sedan", ownCar: true });
    objects.forEach((o) => (o.p = toCamera([o.x, 0, o.z])));
    objects.sort((a, b) => b.p[2] - a.p[2]);
    for (const o of objects) {
      if (o.p[2] < (o.ownCar ? -2.3 : Math.max(camera.near, 0.4))) continue;
      const [xx, yy] = project(o.p),
        scale = focal / o.p[2];
      if (o.kind === "tree")
        ctx.drawImage(tree, xx - scale * o.h * 0.58, yy - scale * o.h, scale * o.h * 1.16, scale * o.h);
      else if (o.kind === "cone") {
        ctx.fillStyle = "#2e3131";
        ctx.fillRect(xx - 0.2 * scale, yy - 0.055 * scale, 0.4 * scale, 0.08 * scale);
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
          ctx.fillRect(xx - width / 2, yy - level * scale, width, 0.075 * scale);
        }
      } else if (o.kind === "stopSign") {
        ctx.fillStyle = "#626b69";
        ctx.fillRect(xx - 0.04 * scale, yy - 2.5 * scale, 0.08 * scale, 2.5 * scale);
        ctx.beginPath();
        for (let i = 0; i < 8; i++) {
          const angle = ((i + 0.5) * Math.PI) / 4;
          const x = xx + Math.cos(angle) * 0.48 * scale;
          const y = yy - 2.52 * scale + Math.sin(angle) * 0.48 * scale;
          if (i) ctx.lineTo(x, y);
          else ctx.moveTo(x, y);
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
        ctx.beginPath();
        ctx.ellipse(0, -1.14, 0.2, 0.36, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#c78f6c";
        ctx.beginPath();
        ctx.arc(0, -1.59, 0.145, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#44372e";
        ctx.beginPath();
        ctx.arc(0, -1.62, 0.14, Math.PI, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      } else if (o.kind === "sedan") {
        const sy = Math.sin(o.yaw),
          cy = Math.cos(o.yaw);
        const side = (eyeX - o.x) * cy + (eyeZ - o.z) * sy >= 0 ? 1 : -1;
        const end = (eyeX - o.x) * sy - (eyeZ - o.z) * cy >= 0 ? 1 : -1;
        const face = (points, color) =>
          poly(
            points.map(([x, y, ahead]) => [o.x + x * cy + ahead * sy, y, o.z + x * sy - ahead * cy]),
            color,
          );
        face(
          [
            [side * 0.86, 0.28, -2.1],
            [side * 0.86, 0.28, 2.1],
            [side * 0.86, 0.85, 2.1],
            [side * 0.73, 0.96, 1.08],
            [side * 0.64, 1.39, 0.43],
            [side * 0.64, 1.39, -0.62],
            [side * 0.79, 0.93, -1.42],
            [side * 0.86, 0.83, -2.1],
          ],
          "#a7adb1",
        );
        face(
          [
            [-0.86, 0.28, end * 2.1],
            [0.86, 0.28, end * 2.1],
            [0.86, 0.85, end * 2.1],
            [-0.86, 0.85, end * 2.1],
          ],
          "#c3c8ca",
        );
        face(
          [
            [-0.77, 0.94, end * 1.13],
            [0.77, 0.94, end * 1.13],
            [0.64, 1.38, end * 0.46],
            [-0.64, 1.38, end * 0.46],
          ],
          "#526b77",
        );
        for (const lamp of [-0.61, 0.61])
          face(
            [
              [lamp - 0.16, 0.61, end * 2.11],
              [lamp + 0.16, 0.61, end * 2.11],
              [lamp + 0.16, 0.75, end * 2.11],
              [lamp - 0.16, 0.75, end * 2.11],
            ],
            end > 0 ? "#faf0cc" : "#ae4440",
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
  const rig = createRig(),
    cabin = createCockpit({ software: true }),
    raster = softwareCabin(cabin.body);
  rig.vehicle.add(cabin.body);
  const meter = frameMeter(2);
  const feeds = Object.entries(cabin.feeds).map(([name, mesh]) => {
    const surface = name === "backup" ? surfaces.console : surfaces[name],
      img = document.createElement("canvas");
    img.width = name === "backup" ? 206 : 128;
    img.height = Math.round((img.width * surface.height) / surface.width);
    const texture = new CanvasTexture(img);
    cabin.attach(name, texture);
    return {
      name,
      mesh,
      surface,
      img,
      ctx: img.getContext("2d", { willReadFrequently: true }),
      texture,
      camera: new PerspectiveCamera(60, 1, 0.025, 450),
      last: -Infinity,
      key: null,
    };
  });
  let nextFeed = Infinity,
    width = 1,
    height = 1,
    qualityDirty = true;
  function applyQuality() {
    const tier = meter.stats.tier;
    const scale = Math.min(1, [440, 520, 620][tier] / width, [270, 330, 390][tier] / height);
    w = canvas.width = Math.max(1, Math.round(width * scale));
    h = canvas.height = Math.max(1, Math.round(height * scale));
    for (const f of feeds) f.key = null;
    qualityDirty = false;
  }
  return {
    stats: meter.stats,
    idle: meter.idle,
    needsFrame(time) {
      return !disposed && (qualityDirty || time >= nextFeed ||
        (mapId === "rama2" && atmosphere === "rain" && time - weatherFrame > 0.08));
    },
    setMap(id) {
      mapId = id === "rama2" || id === "bangkok" ? "rama2" : "training";
      rig.camera.far = mapId === "rama2" ? 1500 : 450;
      rig.camera.updateProjectionMatrix();
      for (const feed of feeds) { feed.camera.far = rig.camera.far; feed.key = null; }
      if (mapId === "rama2") city ??= createCanvasCity(cityMap);
      qualityDirty = true;
    },
    setAtmosphere(name) {
      atmosphere = ["daylight", "sunset", "night", "rain"].includes(name) ? name : "daylight";
      for (const feed of feeds) feed.key = null;
      nextFeed = 0;
    },
    resize(viewWidth, viewHeight) {
      width = viewWidth;
      height = viewHeight;
      qualityDirty = true;
    },
    setTarget(value) {
      target = value;
      for (const f of feeds) f.key = null;
    },
    setTraffic(value, walker) {
      traffic = value;
      pedestrian = walker;
    },
    render(car, view, time, force, head, sceneKey, options = {}) {
      if (disposed) return null;
      if (qualityDirty) applyQuality();
      weatherFrame = time;
      if (options.walker) {
        const walker = options.walker;
        walkingCamera.position.set(walker.x, (walker.y || 0) + (walker.height ?? 1.68), walker.z);
        walkingCamera.rotation.set(walker.pitch || 0, -walker.yaw, 0, "YXZ");
        if (walkingCamera.aspect !== width / height) {
          walkingCamera.aspect = width / height;
          walkingCamera.fov = Math.max(52, Math.min(78, 2 * Math.atan(Math.tan(51 * Math.PI / 180) / walkingCamera.aspect) * 180 / Math.PI));
          walkingCamera.updateProjectionMatrix();
        }
        walkingCamera.updateMatrixWorld(true);
        paint(ctx, walkingCamera, w, h, car, time);
        nextFeed = Infinity;
        for (const feed of feeds) feed.key = null;
        qualityDirty = meter.sample(time, 1);
        return null;
      }
      rig.update(car, head, width / height);
      cabin.update(car, time);
      rig.vehicle.updateMatrixWorld(true);
      const projection = localProjection(rig);
      nextFeed = Infinity;
      for (const f of feeds) f.mesh.visible = false;
      cabin.display.visible = car.gear !== "R";
      let calls = 0;
      for (const f of feeds) {
        if ((f.name === "backup" && car.gear !== "R") || !projectSurface(f.surface, projection)) {
          f.key = null;
          continue;
        }
        if (!force && f.key === sceneKey) continue;
        const due = f.last + (f.name === view || f.name === "backup" ? 0.09 : 0.2);
        if (!force && f.key !== null && time < due) {
          nextFeed = Math.min(nextFeed, due);
          continue;
        }
        positionFeed(f.camera, f.name, rig);
        paint(f.ctx, f.camera, f.img.width, f.img.height,
          f.name === "left" || f.name === "right" ? car : null, time);
        if (f.name === "rear") calls += raster(f.ctx, f.img.width, f.img.height, f.camera);
        f.texture.needsUpdate = true;
        f.last = time;
        f.key = sceneKey;
      }
      for (const f of feeds) f.mesh.visible = f.name !== "backup" || car.gear === "R";
      cabin.display.visible = true;
      paint(ctx, rig.camera, w, h, null, time);
      calls += raster(ctx, w, h, rig.camera);
      qualityDirty = meter.sample(time, calls);
      return projection;
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      const geometry = new Set(), materials = new Set(), textures = new Set();
      cabin.body.traverse(part => {
        if (part.geometry) geometry.add(part.geometry);
        for (const material of [].concat(part.material || [])) {
          materials.add(material);
          for (const value of Object.values(material)) if (value?.isTexture) textures.add(value);
        }
      });
      for (const part of geometry) part.dispose();
      for (const material of materials) material.dispose();
      for (const texture of textures) texture.dispose();
      for (const feed of feeds) { feed.texture.dispose(); feed.img.width = feed.img.height = 1; }
      cabin.disposeMaterials();
      city?.dispose();
      canvas.width = canvas.height = 1;
    },
  };
}
