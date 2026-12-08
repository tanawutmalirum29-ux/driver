import { assetUrl } from "./assets.js";
import * as THREE from "three";
import { roads, cones, targets, crosswalkPaint, pedestrianStride } from "./course.js";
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

class Instances {
  constructor(scene) {
    this.scene = scene;
    this.batches = new Map();
    this.geos = {
      box: new THREE.BoxGeometry(1, 1, 1),
      cylinder: new THREE.CylinderGeometry(1, 1, 1, 14),
      cone: new THREE.CylinderGeometry(0.11, 1, 1, 20),
      stripe: new THREE.CylinderGeometry(0.72, 1, 1, 20),
    };
    this.material = new THREE.MeshLambertMaterial({ color: 0xffffff });
  }
  put(
    type,
    x,
    y,
    z,
    w,
    h,
    d,
    color,
    rotation = [0, 0, 0],
    material = this.material,
  ) {
    const key = type + material.uuid;
    if (!this.batches.has(key))
      this.batches.set(key, { type, material, entries: [] });
    const matrix = new THREE.Matrix4().compose(
      new THREE.Vector3(x, y, z),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(...rotation)),
      new THREE.Vector3(w, h, d),
    );
    this.batches.get(key).entries.push([matrix, new THREE.Color(color)]);
  }
  box(x, y, z, w, h, d, color, rotation) {
    this.put("box", x, y, z, w, h, d, color, rotation);
  }
  pole(x, y, z, radius, h, color) {
    this.put("cylinder", x, y, z, radius, h, radius, color);
  }
  flush() {
    for (const { type, material, entries } of this.batches.values()) {
      const mesh = new THREE.InstancedMesh(
        this.geos[type],
        material,
        entries.length,
      );
      entries.forEach(([m, color], i) => {
        mesh.setMatrixAt(i, m);
        mesh.setColorAt(i, color);
      });
      mesh.receiveShadow = true;
      mesh.castShadow = true;
      this.scene.add(mesh);
    }
    this.batches.clear();
  }
}

function buildGround(scene, loader, renderer) {
  const grass = loader.load(assetUrl("grass.webp"));
  const asphalt = loader.load(assetUrl("asphalt.webp"));
  const maxAniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  for (const tex of [asphalt, grass]) {
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.anisotropy = maxAniso;
  }
  const material = new THREE.MeshLambertMaterial({
    map: asphalt,
    color: 0xbdbabb,
  });
  const grassMat = new THREE.MeshLambertMaterial({
    map: grass,
    color: 0xb8ce96,
  });
  function surface(x, z, w, d, y, m, tile) {
    const geo = new THREE.PlaneGeometry(w, d);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position,
      uv = geo.attributes.uv;
    for (let i = 0; i < uv.count; i++)
      uv.setXY(i, (x + pos.getX(i)) / tile, (z + pos.getZ(i)) / tile);
    const mesh = new THREE.Mesh(geo, m);
    mesh.receiveShadow = true;
    mesh.position.set(x, y, z);
    scene.add(mesh);
  }
  surface(0, 0, 550, 550, -0.09, grassMat, 6.5);
  roads.forEach((r, i) =>
    surface(r.x, r.z, r.w, r.d, 0.001 * i, material, 5.4),
  );
}

function printedSign(scene, x, y, z, w, h, angle, paint, ratio = 4) {
  const height = 180;
  const texture = canvasTexture(
    Math.max(128, Math.round(height * ratio)),
    height,
    paint,
  );
  texture.anisotropy = 4;
  const mat = new THREE.MeshBasicMaterial({
    map: texture,
    side: THREE.DoubleSide,
  });
  const plane = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
  plane.position.set(x, y, z);
  plane.rotation.y = angle;
  scene.add(plane);
}

function paintType(ctx, w, h, title, subtitle) {
  ctx.fillStyle = "#253338";
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = "#ff772d";
  ctx.fillRect(0, 0, w * 0.027, h);
  ctx.fillStyle = "#f4f4ed";
  ctx.textBaseline = "middle";
  ctx.font = "italic 900 " + h * 0.41 + "px Arial";
  ctx.fillText(title, w * 0.075, h * 0.43);
  ctx.fillStyle = "#d7ddd9";
  ctx.font = "600 " + h * 0.14 + "px Arial";
  ctx.fillText(subtitle, w * 0.08, h * 0.78);
}

function scenery(scene, loader) {
  const b = new Instances(scene);
  const white = 0xe9e4d8,
    lineWhite = 0xe2e0d3,
    yellow = 0xe1ad3d;
  // Lane paint follows the same drivable rectangles as the vehicle model.
  for (const [z1, z2] of [
    [-119, -48],
    [-36, 82],
  ]) {
    for (const x of [-5.1, 5.15]) {
      if (x > 0 && z2 === 82) {
        for (const [a, e] of [
          [z1, 8],
          [66, z2],
        ])
          b.box(x, 0.012, (a + e) / 2, 0.1, 0.012, e - a, lineWhite);
      } else b.box(x, 0.012, (z1 + z2) / 2, 0.1, 0.012, z2 - z1, lineWhite);
    }
    for (let z = z1 + 3; z < z2 - 2; z += 7.7)
      b.box(0, 0.014, z, 0.15, 0.014, 3.65, yellow);
  }
  for (const z of [-126, -42, 88]) {
    for (let x = -50; x < -6; x += 8)
      b.box(x, 0.015, z, 3.7, 0.015, 0.14, yellow);
    for (const side of [-1, 1])
      b.box(-29, 0.015, z + side * 5, 46, 0.015, 0.1, lineWhite);
  }
  for (let z = -114; z < 78; z += 8)
    if (Math.abs(z + 42) > 7) b.box(-58, 0.013, z, 0.14, 0.012, 3.8, yellow);
  for (const [x, z] of [
    [-2.75, -35.9],
    [2.75, -48.1],
  ])
    b.box(x, 0.02, z, 5.12, 0.014, 0.42, white);
  for (let x = 8; x < 35; x += 3.75) {
    b.box(x + 0.5, 0.021, 41, 0.11, 0.012, 6.8, white);
    b.box(x + 2.36, 0.021, 44.35, 3.78, 0.012, 0.13, white);
  }
  for (const stripe of crosswalkPaint) {
    b.box(stripe.x, 0.025, stripe.z, stripe.w, 0.012, stripe.d, lineWhite);
  }
  // Painted arrows on the pavement.
  for (const [x, z, a] of [
    [-2.65, 36, 0],
    [2.7, 13, Math.PI],
    [-2.7, -21.5, 0],
    [-58, 40, 0],
  ]) {
    b.box(x, 0.019, z, 0.19, 0.01, 2.6, lineWhite);
    for (const sign of [-1, 1])
      b.box(
        x + sign * 0.29,
        0.02,
        z - Math.cos(a) * 1.0,
        0.18,
        0.012,
        1.16,
        lineWhite,
        [0, sign * 0.55 + a, 0],
      );
  }
  // Low kerbs, fencing and buildings around the closed course.
  function curb(x, z, dx, dz, count, striped = false) {
    for (let i = 0; i < count; i++) {
      const color =
        striped && Math.floor(i / 2) % 2 === 0
          ? 0x9e3b2b
          : striped
            ? 0xe9e5db
            : i % 3
              ? 0xc1bcb0
              : 0xb7b6aa;
      b.box(
        x + dx * i,
        0.095,
        z + dz * i,
        Math.abs(dx) + 0.24,
        0.2,
        Math.abs(dz) + 0.24,
        color,
      );
    }
  }
  curb(-5.93, 82, 0, -1.52, 78);
  curb(-5.93, -49.4, 0, -1.52, 47);
  curb(5.95, 80, 0, -1.4, 10, true);
  curb(5.95, 7.8, 0, -1.4, 31, true);
  curb(5.95, -49.2, 0, -1.41, 49);
  curb(-52, -48.1, 1.5, 0, 31);
  curb(-52, -35.9, 1.5, 0, 31);
  curb(38.8, 63, 0, -1.5, 36, true);
  function fencing(x, z, length, alongX = false) {
    const count = Math.floor(length / 3.3);
    for (let i = 0; i <= count; i++) {
      const px = x + (alongX ? 3.3 * i : 0),
        pz = z + (alongX ? 0 : 3.3 * i);
      b.pole(px, 0.65, pz, 0.045, 1.3, 0x697275);
    }
    for (const y of [0.5, 1.14])
      b.box(
        x + (alongX ? count * 1.65 : 0),
        y,
        z + (alongX ? 0 : count * 1.65),
        alongX ? count * 3.3 : 0.065,
        0.07,
        alongX ? 0.065 : count * 3.3,
        0xaab2af,
      );
  }
  fencing(-7.4, -29, 71);
  fencing(40, 10, 57);
  fencing(-52, -50, 44, true);
  fencing(8.6, -118, 66);

  const glassTexture = canvasTexture(256, 256, (ctx, w, h) => {
    const sky = ctx.createLinearGradient(0, 0, 0, h);
    sky.addColorStop(0, "#557788");
    sky.addColorStop(0.49, "#a2bac6");
    sky.addColorStop(0.51, "#819496");
    sky.addColorStop(1, "#435456");
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = "rgba(224,236,231,.13)";
    ctx.beginPath();
    ctx.moveTo(w * 0.32, 0);
    ctx.lineTo(w * 0.7, 0);
    ctx.lineTo(w * 0.19, h);
    ctx.lineTo(0, h);
    ctx.fill();
  });
  const windowMat = new THREE.MeshLambertMaterial({ map: glassTexture });
  function school(x, z, length, width, height, side, upper = false) {
    const face = x + (side * width) / 2;
    b.box(x, height / 2, z, width, height, length, 0xcfcac0);
    b.box(x, 0.25, z, width + 0.6, 0.5, length + 0.7, 0x9b9b92);
    b.box(x, height + 0.13, z, width + 0.7, 0.29, length + 0.7, 0x72797a);
    b.box(face + side * 0.08, height - 0.22, z, 0.18, 0.32, length, 0xd37431);
    const floors = upper ? 2 : 1;
    for (let f = 0; f < floors; f++) {
      const bottom = 0.83 + (f * height) / floors;
      const wh = height / floors - 1.55;
      for (let i = 0; i < length / 3.1 - 1; i++) {
        const pz = z - length / 2 + 2.3 + i * 3.13;
        b.box(
          face + side * 0.052,
          bottom + wh / 2,
          pz,
          0.13,
          wh + 0.15,
          2.74,
          0x495054,
        );
        b.put(
          "box",
          face + side * 0.137,
          bottom + wh / 2,
          pz,
          0.07,
          wh,
          2.59,
          i % 4 === 0 ? 0xb5c5cc : 0xffffff,
          [0, 0, 0],
          windowMat,
        );
        b.box(
          face + side * 0.18,
          bottom + wh / 2,
          pz,
          0.08,
          wh,
          0.055,
          0x677378,
        );
        b.box(
          face + side * 0.18,
          bottom + wh * 0.78,
          pz,
          0.08,
          0.055,
          2.68,
          0x677378,
        );
      }
    }
    b.box(
      face + side * 0.77,
      height * 0.6,
      z,
      1.75,
      0.18,
      length + 0.5,
      0x858c8d,
    );
    for (let pz = z - length / 2 + 1; pz < z + length / 2; pz += 7) {
      b.box(
        face + side * 1.22,
        height * 0.3,
        pz,
        0.13,
        height * 0.6,
        0.13,
        0x889191,
      );
    }
    b.box(x - 1.7, height + 0.57, z - 3.9, 2.2, 1.12, 3.3, 0x9ea5a5);
    b.box(x, height + 0.44, z + 4, 1.7, 0.86, 2.6, 0xa9aaa5);
  }
  school(-22, 11, 31, 12, 6.4, 1, true);
  school(23, -12, 29, 12, 5.4, -1);
  school(-25, -91, 31, 14, 5.6, 1);
  printedSign(
    scene,
    -22,
    5.0,
    26.55,
    10.5,
    1.7,
    0,
    (c, w, h) => paintType(c, w, h, "DRIVELAB", "DRIVER TRAINING CENTRE"),
    6.2,
  );
  printedSign(
    scene,
    23,
    4.4,
    2.55,
    10.6,
    1.5,
    0,
    (c, w, h) => paintType(c, w, h, "PIT GARAGE", "SERVICE  /  01"),
    7.1,
  );
  const facade = loader.load(assetUrl("facade.webp"));
  facade.colorSpace = THREE.SRGBColorSpace;
  facade.anisotropy = 6;
  const facadeMat = new THREE.MeshLambertMaterial({
    map: facade,
    color: 0xf6f3ec,
  });
  for (const [x, z, w, h] of [
    [-22, 26.54, 12, 6.4],
    [23, 2.54, 12, 5.4],
    [-25, -75.48, 14, 5.6],
  ]) {
    const elevation = new THREE.Mesh(new THREE.PlaneGeometry(w, h), facadeMat);
    elevation.position.set(x, h / 2, z);
    elevation.receiveShadow = true;
    scene.add(elevation);
    b.box(x, 0.055, z + 0.72, w + 0.6, 0.1, 1.65, 0xc8c4b9);
    for (const offset of [-4.8, -1.7, 4.8]) {
      b.pole(x + offset, 0.39, z + 1.38, 0.075, 0.78, 0xe6a34b);
      b.pole(x + offset, 0.59, z + 1.38, 0.079, 0.13, 0xf5f0dc);
    }
  }
  // The gantry identifies the approach to the main circuit.
  const gateZ = 9.2;
  for (const x of [-6.65, 6.65]) {
    b.box(x, 0.29, gateZ, 0.87, 0.58, 0.84, 0xa7a69d);
    b.box(x, 2.94, gateZ, 0.28, 5.55, 0.3, 0x929da0);
  }
  b.box(0, 5.36, gateZ, 13.6, 1.12, 0.36, 0x283335);
  printedSign(
    scene,
    0,
    5.36,
    gateZ + 0.2,
    13.28,
    1.06,
    0,
    (c, w, h) => {
      c.fillStyle = "#253034";
      c.fillRect(0, 0, w, h);
      c.fillStyle = "#ed7933";
      c.fillRect(0, h - 7, w, 7);
      c.textBaseline = "middle";
      c.fillStyle = "#ff8339";
      c.font = "italic 900 112px Arial";
      c.fillText("//", w * 0.09, h * 0.49);
      c.fillStyle = "#f5f4e9";
      c.font = "italic 900 105px Arial";
      c.fillText("DRIVELAB", w * 0.18, h * 0.53);
      c.fillStyle = "#ff853c";
      c.fillRect(w * 0.58, h * 0.21, 6, h * 0.58);
      c.fillStyle = "#e2e5de";
      c.font = "bold 41px Arial";
      c.fillText("TRAINING GROUND", w * 0.62, h * 0.53);
    },
    12,
  );
  function streetLamp(x, z, direction) {
    b.pole(x, 3.75, z, 0.092, 7.5, 0x89959a);
    b.pole(x, 0.22, z, 0.18, 0.44, 0xa1a5a3);
    b.box(x + direction * 0.71, 7.66, z, 1.61, 0.1, 0.12, 0x94a0a2, [
      0,
      0,
      direction * 0.24,
    ]);
    b.box(x + direction * 1.65, 7.85, z, 0.78, 0.13, 0.34, 0x686f70);
    b.box(x + direction * 1.65, 7.77, z, 0.65, 0.03, 0.26, 0xe9e7d5);
  }
  for (const z of [-112, -72, -25, 13, 55, 81]) streetLamp(-8.5, z, 1);
  for (const z of [-92, -57, -14, 30, 72])
    streetLamp(z === 30 ? 39.5 : 8.4, z, -1);
  for (const z of [-92, -50, 8, 56]) streetLamp(-65, z, 1);

  // Regulatory signs on the left of the approach.
  function roadSign(x, z, type) {
    b.pole(x, 1.42, z, 0.056, 2.84, 0x919a9b);
    const tex = canvasTexture(256, 256, (c, w, h) => {
      c.translate(w / 2, h / 2);
      if (type === "stop") {
        c.beginPath();
        for (let i = 0; i < 8; i++) {
          const a = ((i + 0.5) * Math.PI) / 4;
          const px = Math.sin(a) * 123,
            py = Math.cos(a) * 123;
          if (!i) c.moveTo(px, py);
          else c.lineTo(px, py);
        }
        c.closePath();
        c.fillStyle = "#bc3127";
        c.fill();
        c.lineWidth = 8;
        c.strokeStyle = "#ede9da";
        c.stroke();
        c.font = "bold 61px Arial";
        c.fillStyle = "#fff8eb";
        c.textAlign = "center";
        c.textBaseline = "middle";
        c.fillText("STOP", 0, 4);
      } else {
        c.fillStyle = "#f7f3e5";
        c.beginPath();
        c.arc(0, 0, 121, 0, Math.PI * 2);
        c.fill();
        c.strokeStyle = "#cd352b";
        c.lineWidth = 20;
        c.stroke();
        c.fillStyle = "#24282a";
        c.font = "bold 139px Arial";
        c.textAlign = "center";
        c.textBaseline = "middle";
        c.fillText("20", 0, 8);
      }
    });
    const mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(0.95, 0.95),
      new THREE.MeshBasicMaterial({
        map: tex,
        alphaTest: 0.45,
        side: THREE.DoubleSide,
      }),
    );
    mesh.position.set(x, 2.52, z + 0.07);
    scene.add(mesh);
  }
  roadSign(-6.55, -34.8, "stop");
  roadSign(-6.65, 29.0, "speed");

  const shadowTex = canvasTexture(128, 128, (c) => {
    const g = c.createRadialGradient(64, 64, 4, 64, 64, 62);
    g.addColorStop(0, "rgba(29,29,25,.53)");
    g.addColorStop(0.45, "rgba(30,33,22,.35)");
    g.addColorStop(1, "rgba(40,40,30,0)");
    c.fillStyle = g;
    c.fillRect(0, 0, 128, 128);
  });
  const shadeMat = new THREE.MeshBasicMaterial({
    map: shadowTex,
    transparent: true,
    depthWrite: false,
  });
  const shadowGeo = new THREE.PlaneGeometry(1, 1);
  shadowGeo.rotateX(-Math.PI / 2);
  const shadows = [];
  function shadow(x, z, w, d) {
    const matrix = new THREE.Matrix4().compose(
      new THREE.Vector3(x, 0.027, z),
      new THREE.Quaternion(),
      new THREE.Vector3(w, 1, d),
    );
    shadows.push(matrix);
  }
  for (const { x, z } of cones) {
    b.box(x, 0.037, z, 0.43, 0.065, 0.43, 0x313334);
    b.box(x, 0.076, z, 0.38, 0.04, 0.38, 0xe8671e);
    b.put("cone", x, 0.39, z, 0.16, 0.66, 0.16, 0xff7425);
    b.put("stripe", x, 0.36, z, 0.119, 0.12, 0.119, 0xfff6e6);
    b.put("stripe", x, 0.54, z, 0.081, 0.095, 0.081, 0xfff6e6);
    b.pole(x, 0.725, z, 0.019, 0.019, 0x8b481e);
    shadow(x + 0.14, z + 0.08, 0.92, 0.71);
  }
  // A layered tree line across the campus uses a photographed-style cutout.
  const treeTexture = loader.load(assetUrl("tree.webp"));
  treeTexture.colorSpace = THREE.SRGBColorSpace;
  const treeMaterial = new THREE.MeshBasicMaterial({
    map: treeTexture,
    alphaTest: 0.39,
    side: THREE.DoubleSide,
  });
  const treePositions = [];
  let seed = 1249;
  const random = () =>
    (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296;
  function tree(x, z, h) {
    treePositions.push([x, z, h, random(), random()]);
    shadow(x + 1.7, z + 1.35, h * 1.15, h * 0.79);
  }
  for (const [x, z, h] of [
    [-10.8, 39, 9.4],
    [-11.9, 28, 8.1],
    [9.4, 66.8, 7.3],
    [9.8, 5.3, 9.2],
    [11.8, -3, 8.0],
    [11.3, -31, 8.8],
    [-12.8, -12, 9.6],
    [-15.5, -25, 8.6],
    [-10.7, -58, 9.7],
    [9.9, -53, 8.5],
  ])
    tree(x, z, h);
  for (let z = -135; z < 96; z += 10.9) {
    tree(43 + random() * 3, z, 8.6 + random() * 3.3);
    tree(-68 - random() * 4, z + 2, 8.4 + random() * 4.1);
  }
  for (let x = -68; x < 54; x += 10.8) {
    tree(x, -142 - random() * 6, 10 + random() * 4.2);
    tree(x, 111 + random() * 5, 8 + random() * 3);
  }
  for (const z of [-110, -96, -75, 58, 74])
    tree(-12 - random() * 2, z, 7.7 + random() * 3);
  // Billboard orientation is computed for each camera, including the rear and wing mirrors.
  treeMaterial.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace(
      "#include <project_vertex>",
      `
      vec4 base = instanceMatrix * vec4(0.,0.,0.,1.);
      vec2 forward = cameraPosition.xz - base.xz;
      vec2 side = normalize(vec2(forward.y, -forward.x));
      vec3 bird = base.xyz + vec3(side.x * position.x * instanceMatrix[0][0], position.y * instanceMatrix[1][1], side.y * position.x * instanceMatrix[0][0]);
      vec4 mvPosition = viewMatrix * vec4(bird,1.);
      gl_Position = projectionMatrix * mvPosition;
    `,
    );
  };
  const treeGeo = new THREE.PlaneGeometry(1, 1);
  treeGeo.translate(0, 0.5, 0);
  const trees = new THREE.InstancedMesh(
    treeGeo,
    treeMaterial,
    treePositions.length,
  );
  treePositions.forEach(([x, z, h, flip, tone], i) => {
    const m = new THREE.Matrix4().makeScale(
      h * 1.16 * (flip > 0.5 ? -1 : 1),
      h,
      1,
    );
    m.setPosition(x, -0.1, z);
    trees.setMatrixAt(i, m);
    trees.setColorAt(i, new THREE.Color().setScalar(0.72 + tone * 0.25));
  });
  trees.frustumCulled = false;
  trees.castShadow = true;
  trees.customDepthMaterial = new THREE.MeshDepthMaterial({
    map: treeTexture,
    alphaTest: 0.48,
    side: THREE.DoubleSide,
    depthPacking: THREE.RGBADepthPacking,
  });
  scene.add(trees);
  const palms = [
    [8.2, 36, 8.3],
    [9.5, 23, 7.8],
    [9.8, 12.5, 8.5],
    [-11.6, 5, 8.8],
    [-9.6, -18.8, 7.3],
    [-9, -70, 8.0],
    [11, -81, 8.9],
    [-41, -52, 8.3],
    [-28, -55, 7.9],
    [-14, -51, 8.6],
    [39, 54, 8.2],
    [39, 32, 8.7],
  ];
  // Keep the paved apron clear; palms are rooted in small raised islands.
  const palmTexture = loader.load(assetUrl("palm.webp"));
  palmTexture.colorSpace = THREE.SRGBColorSpace;
  const palmMat = new THREE.MeshBasicMaterial({
    map: palmTexture,
    alphaTest: 0.36,
    side: THREE.DoubleSide,
  });
  palmMat.onBeforeCompile = treeMaterial.onBeforeCompile;
  const palmsMesh = new THREE.InstancedMesh(treeGeo, palmMat, palms.length);
  palms.forEach(([x, z, h], i) => {
    const m = new THREE.Matrix4().makeScale(h * 0.665 * (i % 2 ? -1 : 1), h, 1);
    m.setPosition(x, 0.02, z);
    palmsMesh.setMatrixAt(i, m);
    shadow(x + 1.15, z + 1.35, h * 0.65, h * 0.49);
    if (x > 0 && z > 10 && x < 12) {
      b.pole(x, 0.084, z, 0.95, 0.17, 0xc7c1b1);
      b.pole(x, 0.18, z, 0.82, 0.035, 0x655e47);
    }
  });
  palmsMesh.castShadow = true;
  palmsMesh.frustumCulled = false;
  palmsMesh.customDepthMaterial = new THREE.MeshDepthMaterial({
    map: palmTexture,
    alphaTest: 0.46,
    side: THREE.DoubleSide,
    depthPacking: THREE.RGBADepthPacking,
  });
  scene.add(palmsMesh);
  // Distant residential blocks give the driver a stable skyline for orientation.
  for (const [x, z, w, d, stories] of [
    [27, -175, 16, 11, 8],
    [50, -166, 12, 13, 6],
    [-83, -113, 15, 11, 6],
    [-54, -175, 20, 12, 5],
    [82, -95, 17, 11, 7],
  ]) {
    const height = stories * 2.95;
    b.box(x, height / 2 - 0.12, z, w, height, d, 0xd0cbc0);
    b.box(x, height + 0.18, z, w + 0.8, 0.4, d + 0.8, 0xa5a7a4);
    b.box(x - 1, height + 0.94, z + 1, 3.8, 1.5, 3.1, 0xb2b5b1);
    for (let f = 0; f < stories; f++) {
      const y = 1.6 + f * 2.95;
      b.box(x, y - 0.96, z + d / 2 + 0.38, w - 0.5, 0.2, 0.95, 0xa6a5a0);
      for (let i = 0; i < Math.floor(w / 3); i++)
        b.box(
          x - w / 2 + 1.8 + i * 3,
          y,
          z + d / 2 + 0.025,
          1.75,
          1.48,
          0.065,
          0x64777f,
        );
    }
  }
  const shade = new THREE.InstancedMesh(shadowGeo, shadeMat, shadows.length);
  shadows.forEach((m, i) => shade.setMatrixAt(i, m));
  scene.add(shade);
  b.flush();
}

function targetMesh(target) {
  const t = targets[target],
    group = new THREE.Group();
  group.position.set(t.x, 0.044, t.z);
  const ink = new THREE.MeshBasicMaterial({ color: 0xff913e });
  const fill = new THREE.Mesh(
    new THREE.PlaneGeometry(t.w, t.d),
    new THREE.MeshBasicMaterial({
      color: 0xf2a14e,
      transparent: true,
      opacity: 0.115,
      depthWrite: false,
    }),
  );
  fill.rotation.x = -Math.PI / 2;
  group.add(fill);
  for (const sx of [-1, 1])
    for (const sz of [-1, 1]) {
      for (const [w, d, x, z] of [
        [
          Math.min(t.w / 2, 1),
          0.12,
          sx * (t.w / 2 - Math.min(t.w / 2, 1) / 2),
          (sz * t.d) / 2,
        ],
        [0.12, 1, (sx * t.w) / 2, sz * (t.d / 2 - 0.5)],
      ]) {
        const m = new THREE.Mesh(new THREE.BoxGeometry(w, 0.018, d), ink);
        m.position.set(x, 0.014, z);
        group.add(m);
      }
    }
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
    person.position.set(position.x, position.y || 0, position.z);
    const stride = pedestrianStride(position.x);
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
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;
  renderer.shadowMap.needsUpdate = true;
  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(0xc6d4d6, 0.0035);
  const loader = new THREE.TextureLoader(loadManager);
  let skyTexture, mapId = "training", atmosphere = "daylight", city;
  loader.load(assetUrl("sky.webp"), (tex) => {
    const limit = touchDevice ? 1536 : 2048;
    skyTexture = canvasTexture(limit, limit / 2, (ctx, w, h) => ctx.drawImage(tex.image, 0, 0, w, h));
    skyTexture.mapping = THREE.EquirectangularReflectionMapping;
    if (mapId === "training" || atmosphere === "daylight") scene.background = skyTexture;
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
  sun.castShadow = true;
  const shadowSize = touchDevice ? 1024 : 2048;
  sun.shadow.mapSize.set(shadowSize, shadowSize);
  Object.assign(sun.shadow.camera, {
    left: -94,
    right: 94,
    top: 107,
    bottom: -107,
    near: 1,
    far: 245,
  });
  sun.shadow.camera.updateProjectionMatrix();
  sun.shadow.normalBias = 0.023;
  sun.shadow.bias = -0.0003;
  scene.add(sun, sun.target);
  const trainingScene = new THREE.Group();
  scene.add(trainingScene);
  buildGround(trainingScene, loader, renderer);
  scenery(trainingScene, loader);
  scene.updateMatrixWorld(true);
  scene.traverse((obj) => {
    if (obj.isMesh) obj.matrixAutoUpdate = false;
  });
  const targetGroups = Object.fromEntries(
    Object.keys(targets).map((key) => {
      const g = targetMesh(key);
      g.visible = false;
      trainingScene.add(g);
      return [key, g];
    }),
  );
  const setPedestrian = createPedestrian(trainingScene);
  const otherSedan = sedanExterior();
  trainingScene.add(otherSedan);
  const exterior = sedanExterior();
  exterior.visible = false;
  exterior.name = "Parked player vehicle";
  scene.add(exterior);
  const apron = new THREE.Mesh(
    new THREE.BoxGeometry(13, 0.07, 5.8),
    new THREE.MeshLambertMaterial({ color: 0xaba99f }),
  );
  apron.position.set(23, 0, 5.5);
  apron.receiveShadow = true;
  trainingScene.add(apron);
  const rig = createRig(),
    cockpit = createCockpit();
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
      camera: new THREE.PerspectiveCamera(60, 1, 0.02, 450),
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
    const shadows = tier > 0 && mapId === "training";
    if (renderer.shadowMap.enabled !== shadows) {
      renderer.shadowMap.enabled = shadows;
      renderer.shadowMap.needsUpdate = shadows;
    }
    for (const feed of feeds) {
      const base = feed.name === "backup" ? 448 : feed.name === "rear" ? 384 : 256;
      const w = Math.round(base * [0.5, 0.75, 1][tier]);
      feed.target.setSize(w, Math.max(16, Math.round((w * feed.surface.height) / feed.surface.width)));
      feed.revision = -1;
    }
    updateFog();
    nextFeed = 0;
  }
  function updateFog() {
    const density = atmosphere === "rain" ? 0.0033 : atmosphere === "night" ? 0.0018 : 0.0012;
    // Distant geometry disappears inside the haze before the map's chunk cutoff.
    scene.fog.density = mapId === "training" ? 0.0035 : Math.max(density, [0.0042, 0.0027, 0.0019][meter.stats.tier]);
  }
  function applyAtmosphere() {
    const name = mapId === "training" ? "daylight" : atmosphere;
    const palette = {
      daylight: [0xc6d4d6, 1.53, 1.75, 0xfff1d8],
      sunset: [0xc19b87, 1.18, 1.35, 0xffb378],
      night: [0x162838, 0.83, 0.23, 0x92b5d8],
      rain: [0x8b9da4, 1.2, 0.38, 0xd3e1eb],
    }[name];
    scene.background = name === "daylight" && skyTexture ? skyTexture : new THREE.Color(palette[0]);
    scene.fog.color.setHex(palette[0]);
    updateFog();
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
    setMap(id) {
      if (!["training", "rama2", "bangkok"].includes(id)) return;
      mapId = id === "rama2" || id === "bangkok" ? "rama2" : "training";
      if (mapId === "rama2" && !city) city = createCityWorld(scene);
      trainingScene.visible = mapId === "training";
      if (city) city.group.visible = mapId === "rama2";
      rig.camera.far = mapId === "rama2" ? 1800 : 450;
      rig.camera.updateProjectionMatrix();
      for (const feed of feeds) {
        feed.camera.far = rig.camera.far;
        feed.camera.updateProjectionMatrix();
      }
      applyAtmosphere();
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
    setTraffic(position, pedestrian) {
      setPedestrian(pedestrian);
      otherSedan.position.set(position?.x ?? 23, (position?.y || 0) + 0.03, position?.z ?? 5.7);
      otherSedan.rotation.set(position?.pitch || 0, -(position?.yaw ?? 1.22), 0, "YXZ");
    },
    setTarget(target) {
      for (const [key, g] of Object.entries(targetGroups)) g.visible = key === target;
      revision++;
    },
    render(car, view, time, force, head, sceneKey, options = {}) {
      if (qualityDirty) applyQuality();
      const observer = options.walker || car;
      if (mapId === "rama2") city.update({ x: observer.x, y: observer.y || 0, z: observer.z, time, quality: meter.stats.tier, atmosphere });
      exterior.position.set(car.x, car.y || 0, car.z);
      exterior.rotation.set(car.pitch || 0, -car.yaw, 0, "YXZ");
      exterior.userData.indicators.forEach((lamps, i) => { lamps.visible = car.indicating(i ? "right" : "left") && Math.floor(time / .34) % 2 === 0; });
      if (options.walker) {
        cockpit.body.visible = false;
        exterior.visible = true;
        walkingCamera.position.set(observer.x, (observer.y || 0) + (observer.height || 1.67), observer.z);
        walkingCamera.rotation.set(observer.pitch || 0, -observer.yaw, 0, "YXZ");
        walkingCamera.aspect = width / height;
        walkingCamera.fov = THREE.MathUtils.clamp(THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(Math.PI / 3) / walkingCamera.aspect)), 56, 82);
        walkingCamera.updateProjectionMatrix();
        renderer.info.reset();
        renderer.setRenderTarget(null);
        renderer.render(scene, walkingCamera);
        qualityDirty = meter.sample(time, renderer.info.render.calls);
        nextFeed = mapId === "rama2" ? time + 1 / 24 : Infinity;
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
      if (mapId === "rama2") nextFeed = Math.min(nextFeed, time + 1 / 24);
      return projection;
    },
    dispose() {
      city?.dispose();
      city = null;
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
      sun.shadow.dispose();
      renderer.dispose();
    },
  };
}
