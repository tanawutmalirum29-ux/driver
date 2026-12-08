import * as T from "three";
import { assetUrl } from "./assets.js";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { mergeGeometries, mergeVertices } from "three/addons/utils/BufferGeometryUtils.js";
import { mounts } from "./cabin-layout.js";
import { createInstruments, paintedTexture } from "./instruments.js";

const V = (x, y, z) => new T.Vector3(x, y, z);
const tau = 2 * Math.PI;

function palette(software, manager) {
  function finish(color, roughness, metalness = 0, map) {
    const mat = new T.MeshStandardMaterial({
      color,
      roughness,
      metalness,
      map: map ?? null,
      side: T.DoubleSide,
    });
    if (map) {
      mat.bumpMap = map;
      mat.bumpScale = 0.00028;
    }
    return mat;
  }
  function grain(weave) {
    if (software) return;
    const { texture } = paintedTexture(128, 128, (c) => {
      const image = c.createImageData(128, 128);
      let seed = 1743;
      for (let y = 0; y < 128; y++)
        for (let x = 0; x < 128; x++) {
          seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
          let shade = 229 + (seed >>> 28);
          if (weave === "ash")
            shade = 224 + 5 * Math.sin(y * 1.8 + Math.sin((x * tau) / 128) * 0.8) + (seed >>> 28);
          if (weave === "seat" && x % 8 === ((y >> 3) % 2) * 4 && y % 8 < 2) shade = 147;
          const i = (y * 128 + x) * 4;
          image.data.set([shade, shade, shade, 255], i);
        }
      c.putImageData(image, 0, 0);
    });
    texture.wrapS = texture.wrapT = T.RepeatWrapping;
    texture.repeat.set(weave === "ash" ? 1 : 3, weave === "ash" ? 1 : 3);
    return texture;
  }
  const leather = software ? null : new T.TextureLoader(manager).load(assetUrl("cabin-grain.webp"));
  if (leather) {
    leather.colorSpace = T.SRGBColorSpace;
    leather.wrapS = leather.wrapT = T.RepeatWrapping;
    leather.repeat.set(3.5, 2.2);
    leather.anisotropy = 4;
  }
  return {
    dash: finish(0x404444, 0.78, 0, leather),
    soft: finish(0x525553, 0.79, 0, leather),
    dark: finish(0x202729, 0.83),
    black: finish(0x12191d, 0.48),
    saddle: finish(0x966e55, 0.83, 0, leather),
    insert: finish(0xb59074, 0.89, 0, grain("seat")),
    thread: finish(0xbe9977, 0.87),
    edge: finish(0x606664, 0.75),
    ash: finish(0x9b7560, 0.5, 0.04, grain("ash")),
    silver: finish(0xacb8b6, 0.29, 0.37),
    lining: finish(0xc5c2b3, 0.98, 0, leather),
    seal: finish(0x353c3e, 0.93),
    carpet: finish(0x343638, 0.99, 0, leather),
    paint: finish(0xa8b5b7, 0.33, 0.36),
    glass: new T.MeshBasicMaterial({
      color: 0x96c3ca,
      transparent: true,
      opacity: 0.047,
      depthWrite: false,
      side: T.DoubleSide,
    }),
  };
}

function stripGeometry(rows) {
  const pos = [],
    uv = [],
    idx = [],
    count = rows[0].length;
  for (let i = 0; i < rows.length; i++)
    for (let j = 0; j < count; j++) {
      pos.push(...rows[i][j]);
      uv.push(i / (rows.length - 1), j / (count - 1));
      if (i && j) {
        const a = (i - 1) * count + j - 1,
          b = a + count;
        idx.push(a, b, a + 1, a + 1, b, b + 1);
      }
    }
  const g = new T.BufferGeometry();
  g.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}
function roundedFace(w, h, r) {
  const shape = new T.Shape(),
    x = -w / 2,
    y = -h / 2;
  shape.moveTo(x + r, y);
  shape.lineTo(-x - r, y);
  shape.quadraticCurveTo(-x, y, -x, y + r);
  shape.lineTo(-x, -y - r);
  shape.quadraticCurveTo(-x, -y, -x - r, -y);
  shape.lineTo(x + r, -y);
  shape.quadraticCurveTo(x, -y, x, -y - r);
  shape.lineTo(x, y + r);
  shape.quadraticCurveTo(x, y, x + r, y);
  const g = new T.ShapeGeometry(shape, 4),
    p = g.attributes.position,
    uv = g.attributes.uv;
  for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / w + 0.5, p.getY(i) / h + 0.5);
  return g;
}
function mergeStatic(root, partition = false) {
  root.updateWorldMatrix(true, true);
  const inverse = root.matrixWorld.clone().invert(),
    batches = new Map();
  root.traverse((mesh) => {
    if (!mesh.isMesh || !mesh.userData.batch) return;
    const p = mesh.getWorldPosition(new T.Vector3());
    const zone = partition
      ? [Math.floor(p.x / 0.65), Math.floor(p.y / 0.6), Math.floor(p.z / 0.65)].join(",")
      : "";
    const key = mesh.material.uuid + zone;
    const group = batches.get(key) ?? [];
    group.push(mesh);
    batches.set(key, group);
  });
  for (const meshes of batches.values()) {
    const mat = meshes[0].material;
    const parts = meshes.map((mesh) => {
      let g = mesh.geometry;
      if (g.index) {
        const expanded = g.toNonIndexed();
        g.dispose();
        g = expanded;
      }
      g.applyMatrix4(new T.Matrix4().multiplyMatrices(inverse, mesh.matrixWorld));
      mesh.removeFromParent();
      return g;
    });
    const merged = mergeGeometries(parts);
    parts.forEach((g) => g.dispose());
    const indexed = mergeVertices(merged, 1e-5);
    merged.dispose();
    root.add(new T.Mesh(indexed, mat));
  }
}

export function createCockpit({ software = false, manager } = {}) {
  const root = new T.Group(),
    m = palette(software, manager),
    instruments = createInstruments();
  root.name = "Right-hand drive sedan";
  const controls = {},
    mirrors = {},
    statusLights = {};
  function part(parent, geo, mat, x = 0, y = 0, z = 0) {
    const mesh = new T.Mesh(geo, mat);
    mesh.position.set(x, y, z);
    mesh.userData.batch = true;
    parent.add(mesh);
    return mesh;
  }
  function pad(parent, mat, x, y, z, w, h, d, r = 0.015) {
    return part(
      parent,
      new RoundedBoxGeometry(w, h, d, software ? 1 : 2, Math.min(r, w / 2, h / 2, d / 2)),
      mat,
      x,
      y,
      z,
    );
  }
  function tube(parent, mat, points, r, segments = points.length * 2) {
    const curve = new T.CatmullRomCurve3(
      points.map((p) => V(...p)),
      false,
      "centripetal",
    );
    return part(
      parent,
      new T.TubeGeometry(
        curve,
        software ? Math.max(2, points.length - 1) : segments,
        r,
        software ? 4 : 7,
        false,
      ),
      mat,
    );
  }
  function group(parent, x, y, z, tilt = 0) {
    const g = new T.Group();
    g.position.set(x, y, z);
    g.rotation.x = tilt;
    parent.add(g);
    return g;
  }
  function surface(parent, name, w, h, mat, x = 0, y = 0, z = 0, r = 0.005) {
    const mesh = part(parent, roundedFace(w, h, r), mat, x, y, z);
    mesh.userData = { width: w, height: h };
    mesh.name = name;
    return mesh;
  }
  function anchor(parent, name, w, h, x = 0, y = 0, z = 0) {
    const a = group(parent, x, y, z);
    a.userData = { width: w, height: h };
    controls[name] = a;
    return a;
  }
  const basic = (map) => new T.MeshBasicMaterial({ map, toneMapped: false });
  function winding(rows, material) {
    return part(root, stripGeometry(rows), material);
  }
  function pane(points) {
    winding(
      [
        [points[0], points[1]],
        [points[3], points[2]],
      ],
      m.glass,
    );
  }

  // Closed upholstery sections. Radii and fore/aft offset vary at each station.
  function cushion(parent, mat, x, y, z, rows, exponent = 0.66) {
    const segments = software ? 12 : 28,
      signed = (n) => Math.sign(n) * Math.abs(n) ** exponent;
    const points = rows.map(([dy, rx, rz, offset = 0]) =>
      Array.from({ length: segments + 1 }, (_, i) => {
        const a = (i * tau) / segments;
        return [rx * signed(Math.cos(a)), dy, offset + rz * signed(Math.sin(a))];
      }),
    );
    return part(parent, stripGeometry(points), mat, x, y, z);
  }
  function spoke(parent, outline, material, z) {
    const shape = new T.Shape();
    shape.moveTo(...outline[0]);
    for (const p of outline.slice(1)) shape.quadraticCurveTo(...p);
    shape.closePath();
    return part(
      parent,
      new T.ExtrudeGeometry(shape, {
        depth: 0.011,
        bevelEnabled: true,
        bevelSize: 0.004,
        bevelThickness: 0.004,
        bevelSegments: 2,
        curveSegments: software ? 2 : 5,
      }),
      material,
      0,
      0,
      z,
    );
  }
  // The upholstered dash sweeps towards both doors, with a separate instrument brow.
  const stations = [-0.86, -0.8, -0.62, -0.36, -0.14, 0.05, 0.2, 0.39, 0.6, 0.76, 0.86];
  function nose(x) {
    return -0.506 - 0.118 * (1 - (x / 0.88) ** 2);
  }
  const dashSection = (x) => {
    const z = nose(x);
    return [
      [x, 0.65, z - 0.1],
      [x, 0.7, z + 0.025],
      [x, 0.83, z + 0.045],
      [x, 0.922, z + 0.036],
      [x, 0.96, z + 0.012],
      [x, 0.979, z - 0.07],
      [x, 0.953, -0.96],
      [x, 0.909, -1.16],
    ];
  };
  winding(stations.map(dashSection), m.dash);
  winding(
    stations.map((x) => [
      [x, 0.839, nose(x) + 0.047],
      [x, 0.886, nose(x) + 0.049],
    ]),
    m.ash,
  );
  tube(
    root,
    m.silver,
    stations.map((x) => [x, 0.835, nose(x) + 0.047]),
    0.004,
  );
  tube(
    root,
    m.edge,
    stations.map((x) => [x, 0.966, nose(x) - 0.002]),
    0.0028,
  );
  // Glovebox, knee bolster and firewall enclose the footwells below the fascia.
  winding(
    stations.map((x) => [
      [x, 0.848, nose(x) + 0.046],
      [x, 0.804, nose(x) + 0.053],
      [x, 0.73, nose(x) + 0.039],
      [x, 0.61, nose(x) + 0.006],
      [x, 0.557, nose(x) - 0.042],
      [x, 0.51, -0.88],
      [x, 0.28, -0.91],
    ]),
    m.soft,
  );
  pad(root, m.carpet, 0, 0.46, -0.897, 1.76, 0.43, 0.16, 0.07);
  tube(
    root,
    m.black,
    [
      [-0.784, 0.762, nose(-0.784) + 0.052],
      [-0.67, 0.717, nose(-0.67) + 0.049],
      [-0.38, 0.711, nose(-0.38) + 0.049],
      [-0.263, 0.741, nose(-0.263) + 0.05],
    ],
    0.003,
  );
  pad(root, m.black, -0.45, 0.717, nose(-0.45) + 0.052, 0.096, 0.018, 0.009, 0.004);
  // A contoured binnacle surrounds the recessed gauge glass.
  const bow = [];
  for (let i = 0; i <= 20; i++) {
    const a = Math.PI - (i * Math.PI) / 20;
    const x = 0.385 + 0.227 * Math.cos(a),
      y = 0.908 + 0.14 * Math.sin(a);
    bow.push([
      [x, y, -0.688],
      [x, y + 0.015, -0.626],
      [x, y + 0.016, -0.574],
      [x, y, -0.552],
      [x, y - 0.013, -0.557],
    ]);
  }
  winding(bow, m.dark);
  const binnacle = group(root, 0.385, 0.958, -0.568, -0.13);
  pad(binnacle, m.black, 0, 0, 0, 0.418, 0.15, 0.035, 0.016);
  surface(binnacle, "Instruments", 0.387, 0.131, basic(instruments.gauges.texture), 0, 0, 0.021, 0.025);
  // Door-to-door ventilation slots, metal vanes and vent thumb tabs.
  for (const [x, w] of [
    [-0.67, 0.16],
    [-0.34, 0.18],
    [0.158, 0.103],
    [0.739, 0.12],
  ]) {
    const z = nose(x) + 0.062;
    pad(root, m.black, x, 0.906, z, w, 0.038, 0.018, 0.008);
    for (const dy of [-0.009, 0.001, 0.011])
      pad(root, m.edge, x, 0.906 + dy, z + 0.01, w - 0.012, 0.003, 0.006, 0.001);
    pad(root, m.silver, x + w * 0.16, 0.908, z + 0.015, 0.018, 0.013, 0.008, 0.003);
  }
  const consoleGroup = group(root, ...mounts.console.position.toArray(), -0.2);
  pad(consoleGroup, m.silver, 0, 0, -0.012, 0.312, 0.168, 0.022, 0.012);
  pad(consoleGroup, m.black, 0, 0, 0, 0.308, 0.165, 0.024, 0.012);
  const display = surface(
    consoleGroup,
    "console",
    mounts.console.width,
    mounts.console.height,
    basic(instruments.map.texture),
    0,
    0,
    0.014,
  );
  controls.console = display;
  const guideMat = basic(instruments.parking.texture);
  guideMat.transparent = true;
  guideMat.depthWrite = false;
  const overlay = surface(
    consoleGroup,
    "Parking guidelines",
    mounts.console.width,
    mounts.console.height,
    guideMat,
    0,
    0,
    0.015,
  );
  overlay.visible = false;

  // Rolled side rails connect the infotainment module to the raised tunnel.
  const stack = group(root, -0.064, 0, 0);
  const stackRows = [
    [0.552, 0.132, -0.297],
    [0.62, 0.142, -0.315],
    [0.726, 0.158, -0.416],
    [0.78, 0.17, -0.51],
    [0.915, 0.164, -0.557],
  ];
  part(
    stack,
    stripGeometry(
      stackRows.map(([y, w, z]) => [
        [-w, y, z - 0.14],
        [-w, y, z - 0.01],
        [-w + 0.014, y, z],
        [w - 0.014, y, z],
        [w, y, z - 0.01],
        [w, y, z - 0.14],
      ]),
    ),
    m.dash,
  );
  for (const side of [-1, 1])
    tube(
      stack,
      m.edge,
      stackRows.map(([y, w, z]) => [side * (w - 0.007), y, z - 0.002]),
      0.0045,
    );
  const keys = group(root, -0.075, 0.788, -0.48, -0.31);
  pad(keys, m.black, 0, 0, 0, 0.315, 0.058, 0.038, 0.012);
  const switchNames = [
    ["engine", "START"],
    ["parking", "(P)"],
    ["hazards", "△"],
    ["belt", "BELT"],
  ];
  switchNames.forEach(([key, label], i) => {
    const x = (i - 1.5) * 0.075;
    pad(keys, m.soft, x, 0, 0.02, 0.07, 0.044, 0.012, 0.005);
    const face = paintedTexture(104, 54, (c) => {
      c.fillStyle = "#333d40";
      c.fillRect(0, 0, 104, 54);
      c.fillStyle = key === "hazards" ? "#ff977d" : "#e3e6dc";
      c.font = key === "hazards" ? "bold 42px sans-serif" : "bold 20px sans-serif";
      c.textAlign = "center";
      c.fillText(label, 52, 35);
    });
    controls[key] = surface(keys, key, 0.067, 0.038, basic(face.texture), x, 0, 0.027, 0.004);
    const light = surface(
      keys,
      key + " lamp",
      0.02,
      0.0025,
      new T.MeshBasicMaterial({ color: 0x93e4be }),
      x,
      -0.014,
      0.028,
      0.001,
    );
    statusLights[key] = light;
  });

  // Floor tunnel, stitched armrest, two cup wells and automatic selector.
  pad(root, m.carpet, 0, 0.265, 0.33, 1.77, 0.16, 3.05, 0.06);
  pad(root, m.dark, 0, 0.485, 0.2, 0.276, 0.38, 1.18, 0.074);
  pad(root, m.ash, 0, 0.669, -0.027, 0.252, 0.035, 0.52, 0.015);
  pad(root, m.black, 0.002, 0.688, -0.13, 0.117, 0.026, 0.204, 0.012);
  const shift = group(root, 0.002, 0.71, -0.14);
  tube(
    shift,
    m.silver,
    [
      [0, 0, 0],
      [0, 0.053, 0.006],
      [0, 0.081, 0.025],
    ],
    0.012,
  );
  pad(shift, m.dash, 0, 0.089, 0.025, 0.061, 0.043, 0.081, 0.021);
  anchor(shift, "gear-next", 0.09, 0.105, 0, 0.047, 0.052);
  pad(root, m.saddle, 0, 0.685, 0.493, 0.259, 0.105, 0.46, 0.044);
  for (const z of [0.08, 0.19]) {
    const ring = part(root, new T.TorusGeometry(0.045, 0.005, 6, 20), m.silver, 0, 0.689, z);
    ring.rotation.x = Math.PI / 2;
    const well = part(root, new T.CircleGeometry(0.045, 20), m.black, 0, 0.688, z);
    well.rotation.x = -Math.PI / 2;
  }

  // A leather gaiter and a gated selector sit ahead of the cup holders.
  cushion(root, m.dash, 0.002, 0.696, -0.14, [
    [0, 0.051, 0.081],
    [0.012, 0.048, 0.071],
    [0.018, 0.036, 0.062],
    [0.031, 0.029, 0.043],
    [0.042, 0.02, 0.029],
    [0.051, 0.013, 0.017],
  ]);
  const gate = group(root, 0.079, 0.69, -0.125, -Math.PI / 2);
  const legend = paintedTexture(40, 124, (c) => {
    c.fillStyle = "#232a2d";
    c.fillRect(0, 0, 40, 124);
    c.font = "bold 20px sans-serif";
    c.textAlign = "center";
    ["P", "R", "N", "D"].forEach((g, i) => {
      c.fillStyle = i === 1 ? "#eebc90" : "#d5e1da";
      c.fillText(g, 20, 24 + i * 27);
    });
  });
  surface(gate, "Shift positions", 0.03, 0.135, basic(legend.texture));
  const pedals = [];
  for (const [x, width, height] of [
    [0.375, 0.103, 0.064],
    [0.547, 0.061, 0.107],
  ]) {
    tube(
      root,
      m.black,
      [
        [x, 0.575, -0.744],
        [x, 0.479, -0.722],
        [x, 0.424, -0.646],
      ],
      0.012,
    );
    const pedal = group(root, x, 0.423, -0.652, -0.34);
    pad(pedal, m.dark, 0, 0, 0, width, height, 0.022, 0.009);
    for (let i = 0; i < 4; i++)
      pad(pedal, m.edge, 0, (i - 1.5) * height * 0.19, 0.014, width * 0.77, 0.004, 0.004, 0.002);
    mergeStatic(pedal);
    pedals.push(pedal);
  }
  const wheelBase = group(root, 0.385, 0.854, -0.265, -0.34);
  tube(
    root,
    m.dark,
    [
      [0.385, 0.66, -0.55],
      [0.385, 0.765, -0.4],
      [0.385, 0.844, -0.288],
    ],
    0.037,
  );
  const wheel = group(wheelBase, 0, 0, 0);
  const ring = part(wheel, new T.TorusGeometry(0.204, 0.0185, software ? 6 : 12, software ? 38 : 80), m.dash);
  const pos = ring.geometry.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    if (y < -0.163) pos.setY(i, -0.163 + (y + 0.163) * 0.68);
  }
  ring.geometry.computeVertexNormals();
  for (const side of [-1, 1]) {
    const outline = [
      [0.044, 0.028],
      [0.072, 0.04, 0.115, 0.031],
      [0.169, 0.038, 0.193, 0.049],
      [0.205, 0.05, 0.195, 0.03],
      [0.189, 0.009, 0.162, 0.009],
      [0.109, 0.006, 0.068, -0.038],
      [0.035, -0.043, 0.044, 0.028],
    ].map((p) => p.map((v, i) => (i % 2 === 0 ? v * side : v)));
    spoke(wheel, outline, m.soft, 0.004);
    tube(
      wheel,
      m.dark,
      [
        [side * 0.052, -0.005, 0.009],
        [side * 0.114, 0.003, 0.006],
        [side * 0.192, 0.035, 0],
      ],
      0.02,
    );
    tube(
      wheel,
      m.silver,
      [
        [side * 0.054, -0.02, 0.024],
        [side * 0.121, -0.009, 0.02],
        [side * 0.179, 0.016, 0.011],
      ],
      0.0055,
    );
    tube(
      wheel,
      m.silver,
      [
        [side * 0.043, -0.035, 0],
        [side * 0.053, -0.087, -0.004],
        [side * 0.033, -0.181, 0],
      ],
      0.0095,
    );
    tube(
      wheel,
      m.dark,
      [
        [side * 0.034, -0.054, 0.006],
        [side * 0.04, -0.091, -0.001],
        [side * 0.026, -0.18, 0],
      ],
      0.011,
    );
    const stalk = group(root, 0.385 + side * 0.115, 0.86, -0.367);
    stalk.rotation.z = side * 0.12;
    tube(
      stalk,
      m.dark,
      [
        [0, 0, 0],
        [side * 0.105, 0.025, 0.01],
        [side * 0.168, 0.042, 0.015],
      ],
      0.01,
    );
    pad(stalk, m.soft, side * 0.174, 0.04, 0.016, 0.061, 0.023, 0.026, 0.01);
    anchor(stalk, side < 0 ? "signal-left" : "signal-right", 0.062, 0.043, side * 0.174, 0.04, 0.033);
  }
  cushion(
    wheel,
    m.dash,
    0,
    0,
    0.02,
    [
      [-0.092, 0.028, 0.008],
      [-0.083, 0.052, 0.016],
      [-0.045, 0.077, 0.026],
      [0.006, 0.088, 0.034],
      [0.041, 0.08, 0.031],
      [0.065, 0.056, 0.021],
      [0.072, 0.032, 0.011],
      [0.074, 0.001, 0.001],
    ],
    0.62,
  );
  for (const side of [-1, 1])
    tube(
      wheel,
      m.edge,
      [
        [side * 0.074, 0.035, 0.045],
        [side * 0.079, 0.003, 0.047],
        [side * 0.063, -0.048, 0.041],
        [side * 0.043, -0.075, 0.033],
      ],
      0.0016,
    );
  // Raised crest and narrow leather index at twelve o'clock.
  tube(
    wheel,
    m.silver,
    [
      [-0.02, 0.006, 0.055],
      [-0.004, -0.004, 0.057],
      [0.02, 0.01, 0.055],
    ],
    0.003,
  );
  tube(
    wheel,
    m.thread,
    [
      [-0.006, 0.204, 0.018],
      [0, 0.204, 0.019],
      [0.006, 0.204, 0.018],
    ],
    0.003,
  );
  anchor(wheelBase, "wheel", 0.44, 0.426, 0, 0, 0.016);
  mergeStatic(wheel);

  // Both rows use shaped cushions, raised bolsters, piping and separate headrests.
  function seat(x, z, rear = false) {
    const chair = group(root, x, 0, z);
    const width = rear ? 0.49 : 0.55;
    cushion(
      chair,
      m.saddle,
      0,
      0.52,
      0,
      [
        [-0.083, width * 0.4, 0.195],
        [-0.061, width * 0.48, 0.252],
        [0.003, width * 0.5, 0.27],
        [0.067, width * 0.46, 0.247],
        [0.087, width * 0.3, 0.166],
        [0.088, 0.001, 0.001],
      ],
      0.58,
    );
    pad(chair, m.insert, 0, 0.601, -0.038, width * 0.67, 0.035, 0.385, 0.017);
    const back = group(chair, 0, 0.89, 0.209, 0.14);
    cushion(back, m.saddle, 0, 0, 0, [
      [-0.286, 0.13, 0.048],
      [-0.258, width * 0.469, 0.074],
      [-0.14, width * 0.493, 0.091],
      [0.021, width * 0.465, 0.08],
      [0.158, width * 0.431, 0.071],
      [0.231, width * 0.383, 0.065],
      [0.267, width * 0.285, 0.044],
      [0.281, 0.1, 0.019],
      [0.284, 0.001, 0.001],
    ]);
    const insertRows = [
      [-0.205, 0.126, -0.094],
      [-0.153, 0.153, -0.1],
      [-0.051, 0.159, -0.094],
      [0.067, 0.155, -0.09],
      [0.159, 0.141, -0.08],
      [0.203, 0.115, -0.072],
    ];
    part(
      back,
      stripGeometry(
        insertRows.map(([y, half, z]) => [
          [-half, y, z + 0.002],
          [-half * 0.7, y, z + 0.002],
          [0, y - 0.003, z - 0.003],
          [half * 0.7, y, z + 0.002],
          [half, y, z + 0.002],
        ]),
      ),
      m.insert,
    );
    for (const s of [-1, 1]) {
      const u = width * 0.415 * s;
      tube(
        back,
        m.saddle,
        [
          [u * 0.91, -0.225, -0.068],
          [u, -0.13, -0.092],
          [u, 0.062, -0.092],
          [u * 0.85, 0.19, -0.06],
        ],
        0.042,
      );
      tube(
        back,
        m.thread,
        [
          [u * 0.85, -0.2, -0.099],
          [u * 0.88, -0.11, -0.12],
          [u * 0.87, 0.07, -0.12],
          [u * 0.81, 0.18, -0.092],
        ],
        0.0025,
      );
      tube(
        chair,
        m.saddle,
        [
          [u, 0.587, -0.225],
          [u, 0.62, -0.1],
          [u, 0.637, 0.06],
          [u, 0.627, 0.143],
        ],
        0.027,
      );
      tube(
        back,
        m.silver,
        [
          [s * 0.064, 0.24, 0],
          [s * 0.064, 0.345, 0.008],
        ],
        0.009,
      );
    }
    for (const y of [-0.135, -0.052, 0.036, 0.12])
      tube(
        back,
        m.saddle,
        [
          [-width * 0.26, y, -0.098],
          [0, y - 0.012, -0.101],
          [width * 0.26, y, -0.098],
        ],
        0.0023,
      );
    cushion(
      back,
      m.saddle,
      0,
      0.38,
      0.008,
      [
        [-0.093, 0.084, 0.035],
        [-0.076, width * 0.237, 0.061],
        [-0.037, width * 0.265, 0.071],
        [0.031, width * 0.25, 0.073],
        [0.078, width * 0.203, 0.055],
        [0.096, 0.067, 0.027],
        [0.098, 0.001, 0.001],
      ],
      0.76,
    );
    for (const side of [-1, 1])
      tube(
        back,
        m.thread,
        [
          [side * 0.09, 0.306, -0.04],
          [side * 0.12, 0.332, -0.043],
          [side * 0.12, 0.391, -0.047],
          [side * 0.104, 0.435, -0.041],
          [side * 0.074, 0.459, -0.025],
        ],
        0.0016,
      );
  }
  for (const side of [-1, 1]) {
    seat(side * 0.39, 0.415);
    seat(side * 0.388, 1.18, true);
  }
  pad(root, m.saddle, 0, 0.61, 1.18, 0.34, 0.13, 0.46, 0.06);
  pad(root, m.saddle, 0, 0.86, 1.42, 0.35, 0.49, 0.14, 0.062);
  pad(root, m.dash, 0, 0.966, 1.57, 1.6, 0.075, 0.39, 0.032);
  pad(root, m.carpet, 0, 0.644, 1.63, 1.6, 0.57, 0.173, 0.061);

  // Pillars meet the seals at the measured glass corners; the windscreen has a real rake.
  for (const s of [-1, 1]) {
    const x = s * 0.861,
      top = s * 0.733;
    // The sill joins the inner door to the floor below the weather seal.
    winding(
      [
        [-1.1, 0.03],
        [0.6, 0],
        [1.58, 0.05],
      ].map(([z, inset]) => [
        [s * (0.885 - inset), 0.49, z],
        [s * (0.862 - inset), 0.418, z],
        [s * (0.81 - inset), 0.36, z],
        [s * (0.72 - inset), 0.32, z],
      ]),
      m.carpet,
    );
    const front = [x, 0.937, -1.13],
      a = [top, 1.543, -0.445],
      b = [top, 1.552, 0.61],
      bLow = [x, 0.937, 0.65],
      c = [s * 0.71, 1.5, 1.08],
      rear = [s * 0.805, 0.95, 1.64];
    pane([front, a, b, bLow]);
    pane([bLow, b, c, rear]);
    tube(root, m.seal, [front, [s * 0.818, 1.13, -0.922], [s * 0.771, 1.4, -0.616], a], 0.044);
    tube(
      root,
      m.lining,
      [
        [x - s * 0.023, 0.945, -1.128],
        [s * 0.802, 1.144, -0.921],
        [s * 0.755, 1.395, -0.621],
        [top - s * 0.016, 1.538, -0.447],
      ],
      0.038,
    );
    tube(root, m.seal, [a, b, c, rear], 0.037);
    winding(
      [
        [c, [s * 0.705, 1.512, 1.19]],
        [rear, [s * 0.802, 0.961, 1.77]],
      ],
      m.lining,
    );
    tube(root, m.lining, [a, [top, 1.555, 0.04], b, c, rear], 0.028);
    tube(root, m.seal, [bLow, b], 0.051);
    tube(
      root,
      m.lining,
      [
        [x - s * 0.016, 0.964, 0.65],
        [top - s * 0.008, 1.53, 0.61],
      ],
      0.043,
    );
    tube(
      root,
      m.seal,
      [
        [s * 0.81, 1.33, 0.64],
        [s * 0.83, 1.15, 0.59],
        [s * 0.735, 0.68, 0.47],
      ],
      0.016,
    );
    for (const [start, end] of [
      [-1.075, 0.59],
      [0.68, 1.55],
    ]) {
      const mid = (start + end) / 2,
        len = end - start;
      pad(root, m.dash, x, 0.657, mid, 0.102, 0.55, len, 0.046);
      pad(root, m.soft, x - s * 0.045, 0.923, mid, 0.056, 0.068, len - 0.013, 0.028);
      pad(root, m.saddle, x - s * 0.052, 0.797, mid, 0.056, 0.145, len - 0.06, 0.028);
      pad(root, m.ash, x - s * 0.073, 0.854, mid, 0.033, 0.039, len - 0.1, 0.016);
      pad(root, m.dash, x - s * 0.079, 0.69, mid + 0.052, 0.096, 0.064, len * 0.66, 0.03);
      const gripZ = mid - len * 0.15;
      pad(root, m.black, x - s * 0.075, 0.804, gripZ, 0.038, 0.058, 0.143, 0.018);
      tube(
        root,
        m.silver,
        [
          [x - s * 0.095, 0.795, gripZ - 0.06],
          [x - s * 0.107, 0.803, gripZ + 0.02],
          [x - s * 0.097, 0.817, gripZ + 0.062],
        ],
        0.007,
      );
      tube(
        root,
        m.thread,
        [
          [x - s * 0.081, 0.763, start + 0.14],
          [x - s * 0.081, 0.756, mid],
          [x - s * 0.081, 0.763, end - 0.1],
        ],
        0.002,
      );
      pad(root, m.black, x - s * 0.058, 0.52, mid + 0.034, 0.041, 0.081, len * 0.59, 0.018);
    }
    tube(root, m.seal, [front, [x, 0.938, -0.25], bLow, rear], 0.016);
    tube(
      root,
      m.lining,
      [
        [s * 0.674, 1.501, 0.01],
        [s * 0.674, 1.482, 0.044],
        [s * 0.674, 1.482, 0.16],
        [s * 0.674, 1.501, 0.194],
      ],
      0.009,
    );
    // Visors are folded against the headliner.
    pad(root, m.lining, s * 0.37, 1.546, -0.288, 0.41, 0.027, 0.178, 0.013);
    pad(root, m.edge, s * 0.38, 1.53, -0.29, 0.225, 0.009, 0.102, 0.004);
    pad(root, m.lining, s * 0.38, 1.524, -0.29, 0.212, 0.008, 0.091, 0.004);
    tube(
      root,
      m.silver,
      [
        [s * 0.575, 1.555, -0.337],
        [s * 0.555, 1.543, -0.356],
        [s * 0.513, 1.543, -0.356],
      ],
      0.005,
    );
  }
  pane([
    [-0.86, 0.938, -1.13],
    [0.86, 0.938, -1.13],
    [0.733, 1.543, -0.445],
    [-0.733, 1.543, -0.445],
  ]);
  tube(
    root,
    m.seal,
    [
      [-0.8, 0.95, 1.64],
      [0, 0.935, 1.71],
      [0.8, 0.95, 1.64],
    ],
    0.022,
  );
  tube(
    root,
    m.seal,
    [
      [-0.71, 1.5, 1.08],
      [0, 1.551, 1.11],
      [0.71, 1.5, 1.08],
    ],
    0.024,
  );
  tube(
    root,
    m.seal,
    [
      [-0.733, 1.534, -0.447],
      [0, 1.582, -0.459],
      [0.733, 1.534, -0.447],
    ],
    0.02,
  );
  pane([
    [-0.805, 0.96, 1.64],
    [-0.71, 1.5, 1.08],
    [0.71, 1.5, 1.08],
    [0.805, 0.96, 1.64],
  ]);
  winding(
    [
      [-0.749, 1.54],
      [-0.58, 1.578],
      [0, 1.61],
      [0.58, 1.578],
      [0.749, 1.54],
    ].map(([x, y]) => [
      [x, y, -0.46],
      [x, y + 0.013, 0.05],
      [x, y + 0.007, 0.68],
      [x, y - 0.036, 1.1],
    ]),
    m.lining,
  );
  pad(root, m.soft, 0, 1.55, -0.295, 0.19, 0.035, 0.235, 0.017);
  pad(root, m.lining, 0, 1.529, -0.29, 0.127, 0.014, 0.107, 0.007);
  // Sloping bonnet provides a reference at the lower edge of the windscreen.
  winding(
    [
      [-0.82, 0.83],
      [-0.66, 0.89],
      [0, 0.91],
      [0.66, 0.89],
      [0.82, 0.83],
    ].map(([x, y]) => [
      [x, y, -1.14],
      [x * 0.99, y - 0.019, -1.58],
      [x * 0.91, y - 0.105, -2.12],
    ]),
    m.paint,
  );

  for (const key of ["rear", "left", "right"]) {
    const mount = mounts[key],
      { width: w, height: h } = mount;
    const frame = group(root, ...mount.position.toArray());
    frame.quaternion.copy(mount.orientation);
    if (key === "rear")
      tube(
        root,
        m.black,
        [
          [0.008, 1.455, -0.6],
          [0.008, 1.499, -0.6],
          [0.008, 1.525, -0.51],
        ],
        0.014,
      );
    else {
      const s = key === "left" ? -1 : 1;
      tube(
        root,
        m.seal,
        [
          [s * 0.851, 0.963, -0.693],
          [s * 0.91, 0.985, -0.657],
          [s * 0.981, 1.007, -0.65],
        ],
        0.017,
      );
    }
    pad(frame, key === "rear" ? m.dark : m.paint, 0, 0, -0.029, w + 0.031, h + 0.026, 0.074, 0.035);
    pad(frame, m.black, 0, 0, 0.006, w + 0.012, h + 0.012, 0.012, 0.005);
    const glass = surface(
      frame,
      key,
      w,
      h,
      new T.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }),
      0,
      0,
      0.013,
      key === "rear" ? 0.014 : 0.029,
    );
    // Mirror cameras face rearwards. Car-right must also appear on the driver's right.
    const uv = glass.geometry.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setX(i, 1 - uv.getX(i));
    controls[key] = mirrors[key] = glass;
  }
  // A fixed bevel around the console and a stitched tunnel break up large flats.
  for (const side of [-1, 1])
    tube(
      root,
      m.thread,
      [
        [side * 0.104, 0.73, 0.3],
        [side * 0.113, 0.741, 0.36],
        [side * 0.113, 0.741, 0.63],
        [side * 0.1, 0.73, 0.683],
      ],
      0.002,
    );
  mergeStatic(root, software);
  // Bake soft contact shading into opaque trim once. Lower panels receive
  // less sky light, particularly under the dash and beside the floor tunnel.
  for (const mesh of root.children) {
    if (!mesh.isMesh || !mesh.material.isMeshStandardMaterial) continue;
    const positions = mesh.geometry.attributes.position,
      colors = new Float32Array(positions.count * 3);
    for (let i = 0; i < positions.count; i++) {
      const x = positions.getX(i),
        y = positions.getY(i),
        z = positions.getZ(i);
      const floorWell =
        (1 - T.MathUtils.smoothstep(y, 0.32, 0.9)) * (1 - T.MathUtils.smoothstep(z, -0.23, 0.52));
      const door =
        (1 - T.MathUtils.smoothstep(y, 0.65, 0.94)) * T.MathUtils.smoothstep(Math.abs(x), 0.69, 0.87);
      const tunnel =
        (1 - T.MathUtils.smoothstep(Math.abs(x), 0.14, 0.32)) * (1 - T.MathUtils.smoothstep(y, 0.46, 0.73));
      const light = 1 - 0.36 * floorWell - 0.18 * door - 0.15 * tunnel;
      colors.set([light, light * 0.992, light * 0.983], i * 3);
    }
    mesh.geometry.setAttribute("color", new T.BufferAttribute(colors, 3));
    mesh.material.vertexColors = true;
  }
  root.traverse((mesh) => {
    if (mesh.isMesh && mesh.material.vertexColors && !mesh.geometry.attributes.color) {
      const colors = new Float32Array(mesh.geometry.attributes.position.count * 3).fill(1);
      mesh.geometry.setAttribute("color", new T.BufferAttribute(colors, 3));
    }
  });
  const mapUV = display.geometry.attributes.uv,
    original = mapUV.array.slice();
  let reversing;
  function update(car, time, backupTexture) {
    instruments.update(car, time);
    wheel.rotation.z = -car.wheelAngle;
    pedals[0].rotation.x = -0.34 - car.brake * 0.19;
    pedals[1].rotation.x = -0.34 - car.gas * 0.19;
    for (const [key, light] of Object.entries(statusLights))
      light.visible = key === "hazards" ? car.hazards && Math.floor(time / 0.34) % 2 === 0 : car[key];
    const reverse = car.gear === "R";
    if (reverse !== reversing || (reverse && display.material.map !== backupTexture)) {
      display.material.map = reverse ? backupTexture : instruments.map.texture;
      for (let i = 0; i < mapUV.count; i++) mapUV.setX(i, reverse ? 1 - original[i * 2] : original[i * 2]);
      mapUV.needsUpdate = true;
      display.material.needsUpdate = true;
      overlay.visible = reverse;
      reversing = reverse;
    }
  }
  const finishes = [],
    economy = new Map();
  if (!software)
    root.traverse((mesh) => {
      if (!mesh.isMesh || !mesh.material.isMeshStandardMaterial) return;
      const rich = mesh.material;
      if (!economy.has(rich))
        economy.set(
          rich,
          new T.MeshLambertMaterial({
            color: rich.color,
            map: rich.map,
            side: rich.side,
            vertexColors: rich.vertexColors,
          }),
        );
      finishes.push({ mesh, rich, light: economy.get(rich) });
    });
  function setQuality(level) {
    for (const { mesh, rich, light } of finishes) mesh.material = level === 0 ? light : rich;
  }
  function dispose() {
    const materials = new Set([...Object.values(m), ...economy.values()]);
    const textures = new Set([
      instruments.gauges.texture,
      instruments.map.texture,
      instruments.parking.texture,
    ]);
    root.traverse((mesh) => {
      if (!mesh.isMesh) return;
      mesh.geometry.dispose();
      materials.add(mesh.material);
    });
    for (const material of materials) {
      if (material.map && !material.map.isRenderTargetTexture) textures.add(material.map);
      material.dispose();
    }
    textures.forEach((texture) => texture.dispose());
  }
  return { root, controls, mirrors, display, update, setQuality, dispose };
}
