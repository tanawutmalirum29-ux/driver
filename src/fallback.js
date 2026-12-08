import { assetUrl } from "./assets.js";

// Perspective renderer for devices that cannot create a WebGL2 context.
import { CanvasTexture, PerspectiveCamera } from "three";
import { createRig, localProjection, positionFeed, projectSurface, surfaces } from "./cabin-layout.js";
import { createCockpit } from "./cockpit.js";
import { softwareCabin } from "./software-cabin.js";
import { frameMeter } from "./render-quality.js";
import { cityMap } from "./city-map.js";
import { createCanvasCity } from "./city-canvas.js";

export async function createFallback(canvas) {
  const ctx = canvas.getContext("2d");
  let atmosphere = "daylight", lesson, disposed = false, weatherFrame = -Infinity;
  let w = 1, h = 1;
  const walkingCamera = new PerspectiveCamera(64, 1, .04, 1500);
  const asphalt = new Image();
  asphalt.src = assetUrl("asphalt.webp");
  await asphalt.decode();
  const city = createCanvasCity(cityMap, asphalt);
  function paint(ctx, camera, width, height, ownCar, time) {
    city.paint(ctx, camera, width, height, atmosphere, time, ownCar, lesson, meter.stats.tier);
  }
  const rig = createRig(),
    cabin = createCockpit({ software: true }),
    raster = softwareCabin(cabin.body);
  rig.camera.far = 1500;
  rig.camera.updateProjectionMatrix();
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
      camera: new PerspectiveCamera(60, 1, 0.025, 600),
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
        (atmosphere === "rain" && time - weatherFrame > 0.08));
    },
    setLesson(value) {
      lesson = value;
      for (const feed of feeds) feed.key = null;
      nextFeed = 0;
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
    render(car, view, time, force, head, sceneKey, options = {}) {
      if (disposed) return null;
      if (qualityDirty) applyQuality();
      weatherFrame = time;
      if (options.walker) {
        const walker = options.walker;
        walkingCamera.position.set(walker.x, walker.height ?? 1.68, walker.z);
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
