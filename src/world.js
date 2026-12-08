import { assetUrl } from "./assets.js";
import * as THREE from "three";
import { goalBrackets, paceCones } from "./course.js";
import { createRig, localProjection, positionFeed, projectSurface, surfaces } from "./cabin-layout.js";
import { createCockpit } from "./cockpit.js";
import { frameMeter } from "./render-quality.js";
import { createCityWorld } from "./city-world.js";



function canvasTexture(w, h, paint) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  paint(c.getContext("2d"), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function targetMesh() {
  const group = new THREE.Group();
  const geometry = new THREE.BoxGeometry(1, 1, 1);
  const ink = new THREE.MeshBasicMaterial({ color: 0xff9c4a });
  const fill = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({
    color: 0xf8a650, transparent: true, opacity: .24, depthWrite: false,
  }));
  fill.scale.y = .006;
  group.add(fill);
  for (const r of goalBrackets) {
    const corner = new THREE.Mesh(geometry, ink);
    corner.scale.set(r.w, .012, r.d);
    corner.position.set(r.x, .012, r.z);
    group.add(corner);
  }
  return group;
}

function trafficCone() {
  const group = new THREE.Group();
  const orange = new THREE.MeshLambertMaterial({ color: 0xf57932 });
  const white = new THREE.MeshLambertMaterial({ color: 0xffefcd });
  const base = new THREE.Mesh(new THREE.BoxGeometry(.48, .08, .48), orange);
  base.position.y = .04;
  const cone = new THREE.Mesh(new THREE.CylinderGeometry(.035, .19, .57, 10), orange);
  cone.position.y = .35;
  const stripe = new THREE.Mesh(new THREE.CylinderGeometry(.092, .122, .10, 10), white);
  stripe.position.y = .385;
  group.add(base, cone, stripe);
  return group;
}

function sedanExterior() {
  const group = new THREE.Group();
  const paint = new THREE.MeshPhongMaterial({
    color: 0xc5c7c7,
    specular: 0xe3e7e8,
    shininess: 82,
    side: THREE.DoubleSide,
  });
  const windows = new THREE.MeshPhongMaterial({
    color: 0x384f59,
    specular: 0xc5dbe5,
    shininess: 100,
    side: THREE.DoubleSide,
  });
  function shell(sections, material) {
    const xyz = [],
      indices = [];
    for (const [z, width, low, high, topWidth] of sections) {
      xyz.push(
        -width,
        low,
        z,
        -topWidth,
        high,
        z,
        topWidth,
        high,
        z,
        width,
        low,
        z,
      );
    }
    for (let i = 0; i < sections.length - 1; i++)
      for (let j = 0; j < 3; j++) {
        const a = i * 4 + j;
        indices.push(a, a + 4, a + 1, a + 1, a + 4, a + 5);
      }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(xyz, 3));
    g.setIndex(indices);
    g.computeVertexNormals();
    group.add(new THREE.Mesh(g, material));
  }
  shell(
    [
      [-2.2, 0.74, 0.34, 0.72, 0.78],
      [-1.38, 0.88, 0.28, 0.91, 0.88],
      [-0.62, 0.9, 0.25, 0.97, 0.86],
      [0.87, 0.9, 0.25, 0.99, 0.86],
      [1.54, 0.87, 0.3, 0.95, 0.82],
      [2.2, 0.77, 0.38, 0.84, 0.73],
    ],
    paint,
  );
  shell(
    [
      [-1.1, 0.81, 0.9, 0.95, 0.78],
      [-0.44, 0.83, 0.94, 1.38, 0.64],
      [0.47, 0.83, 0.96, 1.4, 0.62],
      [1.34, 0.79, 0.95, 1.0, 0.76],
    ],
    windows,
  );
  const trim = new THREE.MeshPhongMaterial({ color: 0x343a3b });
  for (const side of [-1, 1]) {
    const rail = new THREE.Mesh(
      new THREE.BoxGeometry(0.028, 0.035, 2.25),
      paint,
    );
    rail.position.set(side * 0.86, 0.95, 0.13);
    group.add(rail);
    const pillar = new THREE.Mesh(
      new THREE.BoxGeometry(0.045, 0.42, 0.11),
      trim,
    );
    pillar.position.set(side * 0.74, 1.16, 0.15);
    pillar.rotation.z = side * 0.42;
    group.add(pillar);
    for (const z of [-0.38, 0.68]) {
      const grip = new THREE.Mesh(
        new THREE.BoxGeometry(0.038, 0.039, 0.19),
        paint,
      );
      grip.position.set(side * 0.893, 0.83, z);
      group.add(grip);
    }
  }
  const box = (w, h, d, x, y, z, color) => {
    const part = new THREE.Mesh(
      new THREE.BoxGeometry(w, h, d),
      new THREE.MeshPhongMaterial({ color, shininess: 55 }),
    );
    part.position.set(x, y, z);
    group.add(part);
    return part;
  };
  box(1.54, 0.32, 0.13, 0, 0.55, -2.17, 0xbac0c2);
  box(0.75, 0.16, 0.025, 0, 0.5, -2.25, 0x2a3336);
  box(1.53, 0.44, 0.13, 0, 0.6, 2.16, 0xb0b7b7);
  box(0.42, 0.11, 0.025, 0, 0.6, 2.24, 0xe1e3d8);
  const rubber = new THREE.MeshPhongMaterial({ color: 0x282a2a, shininess: 7 });
  const alloy = new THREE.MeshPhongMaterial({ color: 0x929c9e, shininess: 76 });
  for (const side of [-1, 1]) {
    box(0.32, 0.11, 0.05, side * 0.59, 0.73, -2.18, 0xecf0dc);
    box(0.37, 0.13, 0.05, side * 0.57, 0.77, 2.22, 0xa6382a);
    for (const z of [-1.33, 1.34]) {
      for (const [radius, depth, x, mat] of [
        [0.335, 0.19, 0.827, rubber],
        [0.215, 0.018, 0.932, alloy],
      ]) {
        const wheel = new THREE.Mesh(
          new THREE.CylinderGeometry(radius, radius, depth, 16),
          mat,
        );
        wheel.rotation.z = Math.PI / 2;
        wheel.position.set(side * x, 0.34, z);
        group.add(wheel);
      }
    }
  }
  group.userData.indicators = [-1, 1].map((side) => {
    const lamps = new THREE.Group();
    for (const z of [-2.21, 2.255]) {
      const lens = new THREE.Mesh(
        new THREE.BoxGeometry(0.15, 0.09, 0.032),
        new THREE.MeshBasicMaterial({ color: 0xffa12e }),
      );
      lens.position.set(side * 0.72, 0.76, z);
      lamps.add(lens);
    }
    lamps.visible = false;
    group.add(lamps);
    return lamps;
  });
  return group;
}

function createPedestrian(scene) {
  const person = new THREE.Group();
  const cloth = color => new THREE.MeshLambertMaterial({ color });
  const coat = cloth(0xca7738), trousers = cloth(0x365267), skin = cloth(0xb78261);
  const shoes = cloth(0x383636), hair = cloth(0x40342f);
  const oval = new THREE.SphereGeometry(1, 12, 9);
  function part(parent, material, x, y, z, w, h, d) {
    const mesh = new THREE.Mesh(oval, material);
    mesh.position.set(x, y, z);
    mesh.scale.set(w, h, d);
    parent.add(mesh);
  }
  part(person, coat, 0, 1.14, 0, 0.17, 0.34, 0.23);
  part(person, skin, 0.015, 1.59, 0, 0.133, 0.167, 0.13);
  part(person, hair, -0.012, 1.69, 0, 0.139, 0.083, 0.134);
  const limbs = [-1, 1].map(side => {
    const leg = new THREE.Group(), arm = new THREE.Group();
    leg.position.set(0, 0.89, side * 0.109);
    arm.position.set(0, 1.36, side * 0.214);
    part(leg, trousers, 0, -0.39, 0, 0.089, 0.43, 0.088);
    part(leg, shoes, 0.055, -0.81, 0, 0.147, 0.072, 0.088);
    part(arm, coat, 0.01, -0.20, 0, 0.065, 0.235, 0.073);
    part(arm, skin, 0.028, -0.43, 0, 0.05, 0.08, 0.05);
    person.add(leg, arm);
    return { side, leg, arm };
  });
  const shadow = new THREE.Mesh(new THREE.CircleGeometry(1, 20),
    new THREE.MeshBasicMaterial({ color: 0x31332f, transparent: true, opacity: 0.25, depthWrite: false }));
  shadow.rotation.x = -Math.PI / 2;
  shadow.scale.set(0.4, 0.25, 1);
  shadow.position.y = 0.04;
  person.add(shadow);
  scene.add(person);
  person.visible = false;
  return position => {
    person.visible = Boolean(position);
    if (!position) return;
    person.position.set(position.x, .09, position.z);
    person.rotation.y = -position.yaw;
    const stride = position.stride;
    for (const { side, leg, arm } of limbs) {
      leg.rotation.z = side * stride * 0.52;
      arm.rotation.z = -side * stride * 0.40;
    }
  };
}

export function createWorld(canvas, loadManager) {
  const touchDevice = matchMedia("(pointer: coarse)").matches;
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    alpha: false,
    powerPreference: "high-performance",
  });
  renderer.setClearColor(0xb6c7d3);

  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(0xc6d4d6, 0.0035);
  const loader = new THREE.TextureLoader(loadManager);
  let skyTexture, atmosphere = "daylight", lesson;
  loader.load(assetUrl("sky.webp"), (tex) => {
    const limit = touchDevice ? 1536 : 2048;
    skyTexture = canvasTexture(limit, limit / 2, (ctx, w, h) => ctx.drawImage(tex.image, 0, 0, w, h));
    skyTexture.mapping = THREE.EquirectangularReflectionMapping;
    if (atmosphere === "daylight") scene.background = skyTexture;
    // A small lighting panorama keeps brushed trim and curved leather responsive
    // to the windows without prefiltering the full-resolution background.
    const light = canvasTexture(128, 64, (ctx, w, h) => ctx.drawImage(tex.image, 0, 0, w, h));
    light.mapping = THREE.EquirectangularReflectionMapping;
    scene.environment = light;
    scene.environmentIntensity = 0.38;
    tex.dispose();
  });
  scene.backgroundRotation.y = 1.28;
  const ambient = new THREE.HemisphereLight(0xf3f7ff, 0xbdb198, 1.53);
  scene.add(ambient);
  const sun = new THREE.DirectionalLight(0xfff1d8, 1.75);
  sun.position.set(-53, 76, 63);
  sun.target.position.set(-5, 0, 2);
  scene.add(sun, sun.target);
  const asphalt = loader.load(assetUrl("asphalt.webp"));
  asphalt.colorSpace = THREE.SRGBColorSpace;
  asphalt.wrapS = asphalt.wrapT = THREE.RepeatWrapping;
  asphalt.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy());
  const city = createCityWorld(scene, asphalt);
  const target = targetMesh();
  scene.add(target);
  const cones = paceCones.map(() => trafficCone());
  scene.add(...cones);
  const setPedestrian = createPedestrian(scene);
  const otherSedan = sedanExterior();
  scene.add(otherSedan);
  const exterior = sedanExterior();
  exterior.visible = false;
  exterior.name = "Parked player vehicle";
  scene.add(exterior);
  const rig = createRig(), cockpit = createCockpit();
  rig.camera.far = 1800;
  rig.camera.updateProjectionMatrix();
  scene.add(rig.vehicle);
  rig.vehicle.add(cockpit.body);
  const walkingCamera = new THREE.PerspectiveCamera(68, 1, 0.06, 1800);
  const meter = frameMeter(touchDevice ? 1 : 2);
  renderer.info.autoReset = false;
  const feeds = Object.entries(cockpit.feeds).map(([name, mesh]) => {
    const surface = name === "backup" ? surfaces.console : surfaces[name];
    const target = new THREE.WebGLRenderTarget(1, 1);
    cockpit.attach(name, target.texture);
    return {
      name,
      mesh,
      surface,
      target,
      camera: new THREE.PerspectiveCamera(60, 1, 0.02, 600),
      updated: -Infinity,
      revision: -1,
      visible: false,
    };
  });
  let width = 1,
    height = 1,
    projection,
    nextFeed = Infinity,
    revision = 0,
    feedKey = "";
  let qualityDirty = true;
  function applyQuality() {
    qualityDirty = false;
    const tier = meter.stats.tier;
    renderer.setPixelRatio(
      Math.min(devicePixelRatio || 1, [0.85, 1.25, 1.65][tier], [900, 1250, 1680][tier] / width),
    );
    renderer.setSize(width, height, false);
    cockpit.setDetail(tier);
    for (const feed of feeds) {
      const base = feed.name === "backup" ? 448 : feed.name === "rear" ? 384 : 256;
      const w = Math.round(base * [0.5, 0.75, 1][tier]);
      feed.target.setSize(w, Math.max(16, Math.round((w * feed.surface.height) / feed.surface.width)));
      feed.revision = -1;
    }
    nextFeed = 0;
  }
  function applyAtmosphere() {
    const name = atmosphere;
    const palette = {
      daylight: [0xc6d4d6, 1.53, 1.75, 0xfff1d8],
      sunset: [0xc19b87, 1.18, 1.35, 0xffb378],
      night: [0x162838, 0.83, 0.23, 0x92b5d8],
      rain: [0x8b9da4, 1.2, 0.38, 0xd3e1eb],
    }[name];
    scene.background = name === "daylight" && skyTexture ? skyTexture : new THREE.Color(palette[0]);
    scene.fog.color.setHex(palette[0]);
    scene.fog.density = name === "rain" ? 0.0033 : name === "night" ? 0.0018 : 0.0012;
    ambient.intensity = palette[1];
    ambient.color.setHex(name === "night" ? 0xa9c3e4 : 0xf3f7ff);
    sun.intensity = palette[2];
    sun.color.setHex(palette[3]);
    scene.environmentIntensity = name === "night" ? 0.18 : 0.38;
    city?.setAtmosphere(name);
    qualityDirty = true;
  }
  return {
    stats: meter.stats,
    idle: meter.idle,
    needsFrame(time) {
      return qualityDirty || time >= nextFeed;
    },
    setLesson(value) {
      lesson = value;
      cones.forEach((cone, i) => {
        const point = lesson?.cones[i];
        cone.visible = Boolean(point);
        if (point) cone.position.set(point.x, .09, point.z);
      });
      revision++;
    },
    setAtmosphere(name) {
      if (!["daylight", "sunset", "night", "rain"].includes(name)) return;
      atmosphere = name;
      applyAtmosphere();
      revision++;
    },
    resize(w, h) {
      width = w;
      height = h;
      qualityDirty = true;
    },
    render(car, view, time, force, head, sceneKey, options = {}) {
      if (qualityDirty) applyQuality();
      const observer = options.walker || car;
      const goal = lesson?.goal;
      target.visible = Boolean(goal);
      if (goal) {
        target.position.set(goal.x, .128, goal.z);
        target.rotation.y = -goal.yaw;
        target.scale.set(goal.w, 1, goal.d);
      }
      otherSedan.visible = Boolean(lesson?.traffic);
      if (otherSedan.visible) {
        const { x, z, yaw } = lesson.traffic;
        otherSedan.position.set(x, .09, z);
        otherSedan.rotation.y = -yaw;
      }
      setPedestrian(lesson?.pedestrian);
      const nearbyMovement = city.update({ x: observer.x, z: observer.z, time: options.cityTime ?? time,
        quality: meter.stats.tier, atmosphere });
      // A parked lesson can sleep; keep time for trains approaching from afar.
      const nextAmbient = options.animateCity ? time + (nearbyMovement ? 1/24 : 1) : Infinity;
      exterior.position.set(car.x, 0, car.z);
      exterior.rotation.y = -car.yaw;
      exterior.userData.indicators.forEach((lamps, i) => { lamps.visible = car.indicating(i ? "right" : "left") && Math.floor(time / .34) % 2 === 0; });
      if (options.walker) {
        cockpit.body.visible = false;
        exterior.visible = true;
        walkingCamera.position.set(observer.x, observer.height || 1.67, observer.z);
        walkingCamera.rotation.set(observer.pitch || 0, -observer.yaw, 0, "YXZ");
        walkingCamera.aspect = width / height;
        walkingCamera.fov = THREE.MathUtils.clamp(THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(Math.PI / 3) / walkingCamera.aspect)), 56, 82);
        walkingCamera.updateProjectionMatrix();
        renderer.info.reset();
        renderer.setRenderTarget(null);
        renderer.render(scene, walkingCamera);
        qualityDirty = meter.sample(time, renderer.info.render.calls);
        nextFeed = nextAmbient;
        return null;
      }
      cockpit.body.visible = true;
      exterior.visible = false;
      rig.update(car, head, width / height);
      cockpit.update(car, time);
      rig.vehicle.updateMatrixWorld(true);
      projection = localProjection(rig);
      if (feedKey !== sceneKey || force) {
        revision++;
        feedKey = sceneKey;
      }
      nextFeed = Infinity;
      let renderedFeed = false;
      renderer.info.reset();
      for (const f of feeds) f.mesh.visible = false;
      cockpit.display.visible = car.gear !== "R";
      // Render the stalest visible mirror first to spread GPU work between frames.
      feeds.sort((a, b) => a.updated - b.updated);
      for (const f of feeds) {
        const active = f.name !== "backup" || car.gear === "R";
        const visible = active && !!projectSurface(f.surface, projection);
        const entered = visible && !f.visible;
        f.visible = visible;
        if (!visible || (!entered && f.revision === revision)) continue;
        const hz =
          f.name === view || f.name === "backup"
            ? [12, 20, 30][meter.stats.tier]
            : [5, 9, 13][meter.stats.tier];
        if (!entered && f.revision >= 0) {
          const due = f.updated + 1 / hz;
          if (time < due || renderedFeed) {
            nextFeed = Math.min(nextFeed, due);
            continue;
          }
        }
        positionFeed(f.camera, f.name, rig);
        exterior.visible = f.name === "left" || f.name === "right";
        cockpit.body.visible = f.name === "rear";
        renderer.setRenderTarget(f.target);
        renderer.render(scene, f.camera);
        f.updated = time;
        f.revision = revision;
        renderedFeed = true;
      }
      for (const f of feeds) f.mesh.visible = f.name !== "backup" || car.gear === "R";
      exterior.visible = false;
      cockpit.body.visible = true;
      cockpit.display.visible = true;
      renderer.setRenderTarget(null);
      renderer.render(scene, rig.camera);
      qualityDirty = meter.sample(time, renderer.info.render.calls);
      nextFeed = Math.min(nextFeed, nextAmbient);
      return projection;
    },
    dispose() {
      const geometry = new Set(),
        materials = new Set(),
        textures = new Set();
      scene.traverse((o) => {
        if (o.geometry) geometry.add(o.geometry);
        if (o.material) for (const material of Array.isArray(o.material) ? o.material : [o.material]) materials.add(material);
      });
      for (const m of materials) {
        if (m.map) textures.add(m.map);
        m.dispose();
      }
      for (const g of geometry) g.dispose();
      for (const t of textures) t.dispose();
      for (const f of feeds) f.target.dispose();
      cockpit.disposeMaterials();
      scene.environment?.dispose();
      skyTexture?.dispose();
      renderer.dispose();
    },
  };
}
