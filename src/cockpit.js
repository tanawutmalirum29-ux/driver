import * as T from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { mirrors, monitor, wheel, switchPanel } from "./cabin-layout.js";
import { createInstruments, paintedTexture } from "./instruments.js";

const V = (x, y, z) => new T.Vector3(x, y, z);
const tau = Math.PI * 2;

// Closed, upholstered cross-sections with different shoulder, waist and base profiles.
function cushion(rows, steps, exponent = 0.48) {
  const pos = [],
    uv = [],
    ix = [];
  const power = (n) => Math.sign(n) * Math.abs(n) ** exponent;
  for (const [y, rx, rz, cz = 0, cx = 0] of rows) {
    for (let i = 0; i < steps; i++) {
      const a = (tau * i) / steps,
        x = cx + rx * power(Math.cos(a)),
        z = cz + rz * power(Math.sin(a));
      pos.push(x, y, z);
      uv.push(x * 3 + z * 1.7, y * 2 + z * 2.8);
    }
  }
  for (let j = 1; j < rows.length; j++)
    for (let i = 0; i < steps; i++) {
      const a = (j - 1) * steps + i,
        b = (j - 1) * steps + ((i + 1) % steps);
      ix.push(a, a + steps, b, b, a + steps, b + steps);
    }
  for (let i = 1; i < steps - 1; i++) {
    const t = (rows.length - 1) * steps;
    ix.push(0, i, i + 1, t, t + i + 1, t + i);
  }
  const g = new T.BufferGeometry();
  g.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
  g.setIndex(ix);
  g.computeVertexNormals();
  return g;
}
// Sweep a dashboard section across the car. The top rolls into a padded brow, while
// the side ends turn back into the door caps.
function dashShell() {
  const cross = [
    [-1.13, 0.83],
    [-1.11, 0.987],
    [-1.02, 1.023],
    [-0.86, 1.025],
    [-0.752, 1.006],
    [-0.713, 0.979],
    [-0.705, 0.942],
    [-0.704, 0.86],
    [-0.654, 0.782],
    [-0.713, 0.66],
    [-1.04, 0.54],
  ];
  const pos = [],
    uv = [],
    indices = [];
  for (let i = 0; i <= 24; i++) {
    const x = -0.894 + (i * 1.788) / 24,
      bend = (Math.abs(x) / 0.894) ** 2;
    for (const [z, y] of cross) {
      pos.push(x, y - 0.016 * bend, z + 0.12 * bend);
      uv.push(x * 4, (y - z) * 3);
    }
  }
  for (let i = 0; i < 24; i++)
    for (let j = 0; j < cross.length; j++) {
      const a = i * cross.length + j,
        b = i * cross.length + ((j + 1) % cross.length);
      indices.push(a, b, a + cross.length, b, b + cross.length, a + cross.length);
    }
  const g = new T.BufferGeometry();
  g.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
  g.setIndex(indices);
  g.computeVertexNormals();
  return g;
}

function grain(type) {
  const map = paintedTexture(128, 128, (c, w, h) => {
    let state = 1729;
    const noise = () => (state = (1664525 * state + 1013904223) >>> 0) / 4294967296;
    const d = c.createImageData(w, h);
    for (let i = 0; i < d.data.length; i += 4) {
      const n = 237 + noise() * 18;
      d.data[i] = n;
      d.data[i + 1] = n;
      d.data[i + 2] = n;
      d.data[i + 3] = 255;
    }
    c.putImageData(d, 0, 0);
    if (type === "perforated") {
      for (let y = 0; y < h; y += 8)
        for (let x = 0; x < w; x += 8) {
          c.fillStyle = "#8d8984";
          c.fillRect(x + (y % 16 ? 3 : 0), y, 1.5, 1.5);
        }
    } else if (type === "cloth") {
      c.strokeStyle = "#cccac5";
      c.lineWidth = 0.7;
      for (let x = -h; x < w; x += 4) {
        c.beginPath();
        c.moveTo(x, 0);
        c.lineTo(x + h, h);
        c.stroke();
      }
    }
  });
  map.wrapS = map.wrapT = T.RepeatWrapping;
  return map;
}
function batch(group) {
  const materials = new Map();
  for (const part of [...group.children]) {
    if (!part.isMesh || part.userData.live) continue;
    part.updateMatrix();
    const g = part.geometry.index ? part.geometry.toNonIndexed() : part.geometry.clone();
    g.applyMatrix4(part.matrix);
    if (!materials.has(part.material)) materials.set(part.material, []);
    materials.get(part.material).push(g);
    part.geometry.dispose();
    group.remove(part);
  }
  for (const [mat, parts] of materials) {
    const mesh = new T.Mesh(mergeGeometries(parts, false), mat);
    group.add(mesh);
    for (const g of parts) g.dispose();
  }
}

export function createCockpit({ software = false, instruments = createInstruments() } = {}) {
  const body = new T.Group(),
    steering = new T.Group();
  body.name = "Sedan interior";
  steering.name = "Steering assembly";
  const tex = software ? {} : { leather: grain("leather"), seat: grain("perforated"), cloth: grain("cloth") };
  const material = (color, roughness = 0.8, metalness = 0, map = null) =>
    new T.MeshStandardMaterial({ color, roughness, metalness, map, side: T.DoubleSide });
  const charcoal = material(0x292d2d, 0.87, 0, tex.leather),
    soft = material(0x363b3b, 0.78, 0, tex.leather);
  const ebony = material(0x151d21),
    shadow = material(0x0c1317),
    aluminium = material(0x9daba9, 0.38, 0.42);
  const champagne = material(0xb69a73, 0.45, 0.28),
    hide = material(0xa16e4e, 0.88, 0, tex.leather);
  const inset = material(0xb28160, 0.92, 0, tex.seat),
    welt = material(0xd1a981);
  const liner = material(0xb3afa5, 0.96, 0, tex.cloth),
    carpet = material(0x232628, 1, 0, tex.cloth);
  const brightwork = material(0x929b9d, 0.35, 0.48);
  if (!software) {
    for (const m of [charcoal, soft, hide, inset]) {
      m.bumpMap = m.map;
      m.bumpScale = m === inset ? 0.0006 : 0.00028;
    }
  }
  const glass = new T.MeshBasicMaterial({
    color: 0x83b5be,
    transparent: true,
    opacity: 0.035,
    depthWrite: false,
    side: T.DoubleSide,
  });
  function upholsteryPanel(section, mat) {
    const g = new T.BufferGeometry(),
      pos = [],
      uv = [],
      indices = [];
    const rails = section.map((points) => new T.CatmullRomCurve3(points.map((p) => V(...p))));
    const segments = software ? 8 : 20;
    for (let i = 0; i <= segments; i++) {
      for (let j = 0; j < rails.length; j++) {
        const p = rails[j].getPoint(i / segments);
        pos.push(p.x, p.y, p.z);
        uv.push(p.z * 3, p.y * 3);
        if (i < segments && j + 1 < rails.length) {
          const a = i * rails.length + j;
          indices.push(a, a + rails.length, a + 1, a + 1, a + rails.length, a + rails.length + 1);
        }
      }
    }
    g.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
    g.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
    g.setIndex(indices);
    g.computeVertexNormals();
    return add(g, mat);
  }
  const basic = (map) => new T.MeshBasicMaterial({ map, toneMapped: false, side: T.DoubleSide });
  function add(g, m, x = 0, y = 0, z = 0, parent = body) {
    const mesh = new T.Mesh(g, m);
    mesh.position.set(x, y, z);
    parent.add(mesh);
    return mesh;
  }
  const rounded = (x, y, z, w, h, d, r, m, rx = 0, parent = body) => {
    const s = add(
      new RoundedBoxGeometry(w, h, d, software ? 1 : 2, Math.min(r, w / 2, h / 2, d / 2)),
      m,
      x,
      y,
      z,
      parent,
    );
    s.rotation.x = rx;
    return s;
  };
  const line = (points, r, m, parent = body, sides = 6) => {
    const path = new T.CatmullRomCurve3(
      points.map((p) => V(...p)),
      false,
      "centripetal",
    );
    return add(
      new T.TubeGeometry(
        path,
        Math.max(2, (points.length - 1) * (software ? 2 : 4)),
        r,
        software ? 4 : sides,
        false,
      ),
      m,
      0,
      0,
      0,
      parent,
    );
  };
  function pane(points, mat) {
    const g = new T.BufferGeometry();
    g.setAttribute("position", new T.Float32BufferAttribute(points.flat(), 3));
    g.setAttribute("uv", new T.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    g.computeVertexNormals();
    return add(g, mat);
  }
  const form = (rows, m, x = 0, y = 0, z = 0, exp = 0.48) =>
    add(cushion(rows, software ? 12 : 28, exp), m, x, y, z);
  function panelTexture(x, y, z, w, h, tilt, map) {
    const p = add(new T.PlaneGeometry(w, h), basic(map), x, y, z);
    p.rotation.x = tilt;
    p.userData.live = true;
    return p;
  }

  // Cowl, leather dash roll and book-matched shoulder trim.
  add(dashShell(), charcoal);
  rounded(0, 0.37, 0.13, 1.76, 0.1, 2.65, 0.045, carpet);
  rounded(0, 0.531, -0.973, 1.76, 0.419, 0.175, 0.06, charcoal, -0.1);
  for (const x of [-0.423, 0.402]) {
    rounded(x, 0.427, -0.33, 0.525, 0.021, 0.69, 0.01, ebony);
    for (let n = 0; n < 8; n++)
      rounded(x + (n - 3.5) * 0.051, 0.439, -0.409, 0.012, 0.009, 0.36, 0.003, soft);
  }
  form(
    [
      [0.78, 0.83, 0.4],
      [0.84, 0.86, 0.47],
      [0.873, 0.78, 0.46],
    ],
    material(0x929c9e, 0.42, 0.38),
    0,
    0,
    -1.53,
  );
  const beltLine = [
    [-0.87, 0.856, -0.588],
    [-0.64, 0.871, -0.64],
    [-0.29, 0.889, -0.68],
    [-0.18, 0.883, -0.677],
    [0.22, 0.88, -0.676],
    [0.64, 0.866, -0.64],
    [0.87, 0.853, -0.589],
  ];
  line(beltLine, 0.019, soft);
  line(
    beltLine.map(([x, y, z]) => [x, y + 0.006, z + 0.017]),
    0.0038,
    champagne,
  );
  line(
    [
      [-0.85, 0.992, -0.697],
      [-0.53, 1.014, -0.754],
      [0, 1.021, -0.79],
      [0.53, 1.015, -0.75],
      [0.85, 0.989, -0.693],
    ],
    0.0017,
    welt,
  );
  // A stitched dash insert, recessed louvres and the glovebox shut line.
  upholsteryPanel(
    [
      [
        [-0.872, 0.845, -0.575],
        [-0.62, 0.859, -0.635],
        [-0.36, 0.866, -0.655],
        [-0.242, 0.868, -0.679],
      ],
      [
        [-0.872, 0.827, -0.567],
        [-0.62, 0.842, -0.615],
        [-0.36, 0.848, -0.637],
        [-0.242, 0.852, -0.656],
      ],
      [
        [-0.872, 0.777, -0.578],
        [-0.62, 0.784, -0.628],
        [-0.36, 0.806, -0.653],
        [-0.242, 0.83, -0.664],
      ],
    ],
    hide,
  );
  line(
    [
      [-0.805, 0.73, -0.608],
      [-0.74, 0.686, -0.65],
      [-0.34, 0.689, -0.673],
      [-0.263, 0.741, -0.653],
    ],
    0.004,
    ebony,
  );
  for (const x of [-0.742, -0.32, 0.709]) {
    const z = -0.676 + 0.108 * (x / 0.894) ** 2;
    rounded(x, 0.94, z, 0.2, 0.062, 0.026, 0.012, aluminium);
    rounded(x, 0.94, z + 0.01, 0.188, 0.052, 0.02, 0.009, shadow);
    for (const y of [-0.014, 0, 0.014]) rounded(x, 0.94 + y, z + 0.021, 0.168, 0.0038, 0.007, 0.001, soft);
    rounded(x + 0.019, 0.94, z + 0.026, 0.03, 0.009, 0.008, 0.003, aluminium);
  }
  form(
    [
      [-0.077, 0.208, 0.112],
      [0.018, 0.21, 0.12],
      [0.085, 0.164, 0.1],
      [0.099, 0.121, 0.06],
    ],
    soft,
    0.394,
    1.0,
    -0.832,
  );
  const binnacle = [
    [-0.205, 0.985],
    [-0.195, 1.06],
    [-0.147, 1.1],
    [-0.061, 1.112],
    [0.064, 1.112],
    [0.151, 1.101],
    [0.193, 1.067],
    [0.205, 0.985],
  ];
  upholsteryPanel(
    [
      binnacle.map(([x, y]) => [0.395 + x * 0.91, y - 0.019, -0.883]),
      binnacle.map(([x, y]) => [0.395 + x, y + 0.006, -0.765]),
      binnacle.map(([x, y]) => [0.395 + x, y, -0.667]),
      binnacle.map(([x, y]) => [0.395 + x * 0.97, y - 0.008, -0.663]),
    ],
    charcoal,
  );
  line(
    binnacle.map(([x, y]) => [0.395 + x, y - 0.003, -0.666]),
    0.003,
    soft,
  );
  rounded(0.395, 1.025, -0.705, 0.376, 0.141, 0.037, 0.017, ebony, -0.14);
  panelTexture(0.395, 1.025, -0.683, 0.357, 0.128, -0.14, instruments.cluster);
  form(
    [
      [0.403, 0.13, 0.243, -0.568],
      [0.5, 0.154, 0.224, -0.619],
      [0.64, 0.176, 0.161, -0.708],
      [0.757, 0.199, 0.138, -0.737],
      [0.854, 0.205, 0.114, -0.767],
      [0.974, 0.194, 0.092, -0.787],
    ],
    soft,
    -0.035,
  );
  for (const side of [-1, 1]) {
    line(
      [
        [-0.035 + side * 0.128, 0.52, -0.435],
        [-0.035 + side * 0.159, 0.628, -0.548],
        [-0.035 + side * 0.181, 0.76, -0.608],
        [-0.035 + side * 0.182, 0.844, -0.65],
      ],
      0.006,
      aluminium,
    );
  }
  const { centre: q, width: mw, height: mh, tilt } = monitor;
  rounded(q.x, q.y, q.z - 0.019, mw + 0.034, mh + 0.033, 0.041, 0.017, aluminium, tilt);
  rounded(q.x, q.y, q.z - 0.008, mw + 0.026, mh + 0.026, 0.026, 0.01, ebony, tilt);
  const feeds = {};
  feeds.backup = panelTexture(q.x, q.y, q.z + 0.01, mw, mh, tilt, null);
  const display = panelTexture(q.x, q.y + 0.001, q.z + 0.012, mw, mh, tilt, instruments.display);
  display.material.transparent = true;
  display.material.depthWrite = false;
  const sw = switchPanel;
  rounded(sw.x, sw.y, sw.z - 0.012, sw.width + 0.014, sw.height + 0.012, 0.044, 0.012, soft, sw.tilt);
  panelTexture(sw.x, sw.y + 0.005, sw.z + 0.012, sw.width, sw.height, sw.tilt, instruments.controls);
  rounded(-0.035, 0.756, -0.61, 0.331, 0.053, 0.014, 0.006, ebony, -0.28);
  panelTexture(-0.035, 0.758, -0.597, 0.315, 0.042, -0.28, instruments.climate);
  for (const x of [-0.14, 0.071]) {
    const axis = 1.28;
    for (const [radius, length, z, mat] of [
      [0.024, 0.014, -0.594, aluminium],
      [0.021, 0.014, -0.585, ebony],
      [0.017, 0.004, -0.577, soft],
    ]) {
      const knob = add(new T.CylinderGeometry(radius, radius, length, software ? 12 : 28), mat, x, 0.756, z);
      knob.rotation.x = axis;
    }
    rounded(x - 0.004, 0.767, -0.572, 0.0028, 0.008, 0.002, 0.0007, welt, -0.28);
  }
  // Tunnel, selector boot, chrome stem, recessed cupholders and a padded armrest.
  form(
    [
      [0.36, 0.147, 0.546],
      [0.49, 0.142, 0.547],
      [0.57, 0.129, 0.49],
      [0.596, 0.113, 0.445],
    ],
    charcoal,
    0,
    0,
    -0.017,
  );
  rounded(0, 0.604, -0.2, 0.193, 0.026, 0.284, 0.012, aluminium);
  rounded(0, 0.62, -0.2, 0.169, 0.021, 0.264, 0.01, ebony);
  form(
    [
      [0, 0.044, 0.061],
      [0.013, 0.043, 0.054],
      [0.052, 0.018, 0.024],
    ],
    soft,
    -0.013,
    0.631,
    -0.23,
  );
  line(
    [
      [-0.012, 0.67, -0.23],
      [-0.012, 0.719, -0.249],
    ],
    0.011,
    aluminium,
  );
  rounded(-0.012, 0.726, -0.246, 0.067, 0.046, 0.084, 0.018, charcoal, -0.24);
  for (const z of [-0.006, 0.09]) {
    add(new T.CylinderGeometry(0.046, 0.043, 0.008, 20), shadow, 0, 0.602, z);
    const lip = add(new T.TorusGeometry(0.046, 0.003, 5, 24), aluminium, 0, 0.608, z);
    lip.rotation.x = Math.PI / 2;
  }
  rounded(0, 0.626, 0.302, 0.231, 0.094, 0.31, 0.042, hide);

  // A tilted column with a separate axial spin, so even a full-lock turn stays within its mounting.
  line(
    [
      [wheel.centre.x, 0.789, -0.69],
      [wheel.centre.x, 0.855, -0.455],
    ],
    0.062,
    ebony,
  );
  function steeringPiece(outline, depth, z, mat, bevel) {
    const path = new T.Shape();
    path.moveTo(...outline[0]);
    for (let i = 1; i < outline.length; i++)
      path.quadraticCurveTo(
        ...outline[i],
        (outline[i][0] + outline[(i + 1) % outline.length][0]) / 2,
        (outline[i][1] + outline[(i + 1) % outline.length][1]) / 2,
      );
    path.closePath();
    const g = new T.ExtrudeGeometry(path, {
      depth,
      bevelEnabled: true,
      bevelThickness: bevel,
      bevelSize: bevel,
      bevelSegments: software ? 1 : 3,
      curveSegments: software ? 3 : 6,
    });
    return add(g, mat, 0, 0, z, steering);
  }
  const column = new T.Group();
  column.position.copy(wheel.centre);
  column.rotation.x = wheel.tilt;
  body.add(column);
  column.add(steering);
  const ring = add(
    new T.TorusGeometry(wheel.radius, 0.021, software ? 6 : 12, software ? 36 : 80),
    charcoal,
    0,
    0,
    0,
    steering,
  );
  ring.scale.y = 0.974;
  for (const side of [-1, 1]) {
    const arc = [];
    for (let i = 0; i <= 6; i++) {
      const a = (-0.05 + i * 0.083) * Math.PI;
      arc.push([side * wheel.radius * Math.cos(a), wheel.radius * 0.974 * Math.sin(a), 0]);
    }
    line(arc, 0.0218, soft, steering, 10);
  }
  const seam = add(new T.TorusGeometry(wheel.radius - 0.0115, 0.0019, 5, 64), welt, 0, 0, 0.014, steering);
  seam.scale.y = 0.974;
  for (const s of [-1, 1]) {
    line(
      [
        [s * 0.04, -0.008, 0.012],
        [s * 0.093, 0.015, 0.012],
        [s * 0.147, 0.038, 0],
        [s * 0.176, 0.043, -0.003],
      ],
      0.022,
      soft,
      steering,
    );
    line(
      [
        [s * 0.07, -0.014, 0.032],
        [s * 0.121, 0.008, 0.03],
        [s * 0.156, 0.018, 0.016],
      ],
      0.004,
      aluminium,
      steering,
    );
    rounded(s * 0.109, 0.027, 0.033, 0.044, 0.025, 0.009, 0.004, ebony, 0, steering);
    for (const dy of [0.024, 0.031])
      rounded(s * 0.112, dy, 0.039, 0.012, 0.0018, 0.002, 0.0007, aluminium, 0, steering);
    line(
      [
        [s * 0.023, -0.044, 0.004],
        [s * 0.034, -0.116, -0.01],
        [s * 0.046, -0.166, 0],
      ],
      0.014,
      soft,
      steering,
    );
    line(
      [
        [wheel.centre.x + s * 0.06, 0.87, -0.529],
        [wheel.centre.x + s * 0.19, 0.891, -0.525],
      ],
      0.012,
      ebony,
    );
  }
  for (const side of [-1, 1]) {
    steeringPiece(
      [
        [0.052, -0.045],
        [0.072, 0.014],
        [0.115, 0.035],
        [0.165, 0.044],
        [0.169, 0.014],
        [0.129, -0.013],
        [0.085, -0.033],
      ].map(([x, y]) => [side * x, y]),
      0.019,
      -0.003,
      soft,
      0.004,
    );
  }
  steeringPiece(
    [
      [-0.052, -0.036],
      [-0.025, -0.074],
      [-0.02, -0.149],
      [-0.013, -0.174],
      [0.022, -0.174],
      [0.029, -0.112],
      [0.036, -0.067],
      [0.059, -0.037],
    ],
    0.014,
    -0.007,
    aluminium,
    0.004,
  );
  steeringPiece(
    [
      [-0.083, 0.032],
      [-0.069, 0.055],
      [0, 0.065],
      [0.076, 0.052],
      [0.087, 0.028],
      [0.075, -0.016],
      [0.042, -0.059],
      [-0.032, -0.064],
      [-0.066, -0.036],
    ],
    0.04,
    0.008,
    charcoal,
    0.007,
  );
  for (const s of [-1, 1])
    line(
      [
        [s * 0.024, 0.012, 0.055],
        [s * 0.013, -0.002, 0.057],
        [0, -0.007, 0.058],
      ],
      0.0028,
      aluminium,
      steering,
    );
  rounded(0, 0.179, 0.009, 0.012, 0.021, 0.027, 0.004, champagne, 0, steering);

  for (const s of [-1, 1]) {
    rounded(s * 0.92, 0.642, 0.155, 0.068, 0.6, 2.5, 0.031, charcoal);
    rounded(s * 0.901, 0.908, 0.121, 0.079, 0.069, 2.56, 0.029, brightwork);
    // Continuous window seals, upholstered A/B/C pillars, front and rear door cards.
    const A = [
      [s * 0.879, 0.944, -1.05],
      [s * 0.838, 1.138, -0.881],
      [s * 0.737, 1.47, -0.534],
      [s * 0.701, 1.526, -0.449],
    ];
    const B = [
      [s * 0.881, 0.91, 0.396],
      [s * 0.843, 1.203, 0.407],
      [s * 0.766, 1.509, 0.45],
    ];
    const C = [
      [s * 0.75, 1.504, 0.898],
      [s * 0.815, 1.276, 1.181],
      [s * 0.877, 0.954, 1.39],
    ];
    line(A, 0.044, liner);
    line(B, 0.052, soft);
    line(C, 0.077, liner);
    line(
      A.map(([x, y, z]) => [x - s * 0.028, y - 0.004, z - 0.015]),
      0.007,
      ebony,
    );
    line(
      B.map(([x, y, z]) => [x - s * 0.027, y, z - 0.04]),
      0.006,
      ebony,
    );
    line(
      [
        [s * 0.704, 1.527, -0.49],
        [s * 0.752, 1.535, 0.01],
        [s * 0.75, 1.515, 0.83],
        [s * 0.781, 1.465, 0.966],
      ],
      0.04,
      liner,
    );
    pane(
      [
        [s * 0.89, 0.951, -1.02],
        [s * 0.885, 0.951, 0.393],
        [s * 0.763, 1.504, 0.43],
        [s * 0.719, 1.502, -0.48],
      ],
      glass,
    );
    pane(
      [
        [s * 0.885, 0.951, 0.43],
        [s * 0.869, 0.951, 1.38],
        [s * 0.757, 1.486, 0.89],
        [s * 0.765, 1.5, 0.455],
      ],
      glass,
    );
    for (const [start, end] of [
      [-1.02, 0.361],
      [0.435, 1.385],
    ]) {
      const mid = (start + end) / 2,
        half = (end - start) / 2;
      form(
        [
          [0.364, 0.048, half * 0.9],
          [0.49, 0.064, half],
          [0.77, 0.064, half],
          [0.9, 0.046, half],
          [0.941, 0.04, half * 0.98],
        ],
        charcoal,
        s * 0.896,
        0,
        mid,
        0.32,
      );
      const top = [
        [s * 0.855, 0.922, start + 0.05],
        [s * 0.85, 0.932, mid],
        [s * 0.851, 0.929, end - 0.035],
      ];
      line(top, 0.028, soft);
      line(
        top.map(([x, y, z]) => [x - s * 0.007, y + 0.037, z]),
        0.007,
        ebony,
      );
      const inner = [
        [0.053, 0.74, start + 0.035],
        [0.063, 0.748, mid - half * 0.4],
        [0.06, 0.801, mid + half * 0.33],
        [0.05, 0.81, end - 0.038],
      ];
      upholsteryPanel(
        [
          inner.map(([t, y, z]) => [s * (0.885 - t), y + 0.047, z]),
          inner.map(([t, y, z]) => [s * (0.867 - t), y + 0.026, z]),
          inner.map(([t, y, z]) => [s * (0.856 - t), y - 0.027, z]),
          inner.map(([t, y, z]) => [s * (0.877 - t), y - 0.096, z]),
        ],
        hide,
      );
      line(
        inner.map(([t, y, z]) => [s * (0.865 - t), y + 0.024, z]),
        0.0026,
        welt,
      );
      line(
        [
          [s * 0.855, 0.86, start + 0.08],
          [s * 0.827, 0.865, mid],
          [s * 0.843, 0.886, end - 0.06],
        ],
        0.005,
        champagne,
      );
      const hand = mid - half * 0.36;
      rounded(s * 0.838, 0.827, hand, 0.032, 0.056, 0.196, 0.014, ebony);
      line(
        [
          [s * 0.825, 0.817, hand - 0.076],
          [s * 0.807, 0.83, hand - 0.042],
          [s * 0.803, 0.837, hand + 0.056],
        ],
        0.0075,
        aluminium,
      );
      line(
        [
          [s * 0.829, 0.827, hand + 0.035],
          [s * 0.793, 0.797, hand + 0.115],
          [s * 0.771, 0.725, hand + 0.219],
          [s * 0.79, 0.694, hand + 0.267],
        ],
        0.019,
        soft,
      );
      rounded(s * 0.804, 0.676, mid + half * 0.19, 0.103, 0.062, half * 1.12, 0.027, soft);
      rounded(s * 0.795, 0.709, mid, 0.041, 0.011, 0.079, 0.005, shadow);
      for (const dz of [-0.018, 0.018]) rounded(s * 0.794, 0.716, mid + dz, 0.025, 0.006, 0.021, 0.002, soft);
      line(
        [
          [s * 0.846, 0.492, mid - half * 0.62],
          [s * 0.803, 0.47, mid],
          [s * 0.812, 0.5, end - 0.1],
        ],
        0.023,
        ebony,
      );
    }
    line(
      [
        [s * 0.808, 1.284, 0.397],
        [s * 0.791, 1.236, 0.414],
        [s * 0.791, 0.689, 0.416],
      ],
      0.012,
      ebony,
    );
    // Grab rail, padded sun visor and foot pedals.
    line(
      [
        [s * 0.69, 1.498, 0.019],
        [s * 0.665, 1.465, 0.043],
        [s * 0.665, 1.464, 0.172],
        [s * 0.69, 1.5, 0.198],
      ],
      0.011,
      liner,
    );
    rounded(s * 0.384, 1.501, -0.486, 0.439, 0.035, 0.19, 0.016, liner, -0.11);
  }
  pane(
    [
      [-0.881, 0.952, -1.056],
      [0.881, 0.952, -1.056],
      [0.708, 1.509, -0.495],
      [-0.708, 1.509, -0.495],
    ],
    glass,
  );
  pane(
    [
      [-0.87, 0.95, 1.39],
      [0.87, 0.95, 1.39],
      [0.75, 1.51, 0.89],
      [-0.75, 1.51, 0.89],
    ],
    glass,
  );
  form(
    [
      [1.52, 0.704, 0.692],
      [1.549, 0.762, 0.75],
      [1.59, 0.747, 0.7],
    ],
    liner,
    0,
    0,
    0.196,
    0.28,
  );
  line(
    [
      [-0.724, 1.519, -0.49],
      [0, 1.536, -0.535],
      [0.724, 1.519, -0.49],
    ],
    0.029,
    liner,
  );
  rounded(0, 1.513, -0.235, 0.148, 0.033, 0.157, 0.015, soft);
  rounded(0, 1.492, -0.258, 0.119, 0.013, 0.061, 0.006, material(0xe3dac7));
  rounded(0, 0.927, 1.39, 1.57, 0.064, 0.35, 0.03, carpet);
  // Contoured thigh supports, seatback bolsters, head restraints and an inset stitched face.
  function seat(x, z, rear = false) {
    const w = rear ? 0.241 : 0.245;
    form(
      [
        [0.388, w * 0.73, 0.206],
        [0.417, w * 0.98, 0.235],
        [0.491, w, 0.252],
        [0.539, w * 0.89, 0.224],
      ],
      hide,
      x,
      0,
      z,
    );
    form(
      [
        [0.515, w * 0.71, 0.209],
        [0.546, w * 0.69, 0.205],
        [0.554, w * 0.59, 0.186],
      ],
      inset,
      x,
      0,
      z - 0.007,
    );
    const backZ = z + 0.206;
    form(
      [
        [0.491, w * 0.84, 0.074, 0],
        [0.611, w, 0.09, 0.018],
        [0.868, w * 0.96, 0.084, 0.068],
        [1.008, w * 0.79, 0.059, 0.098],
        [1.056, w * 0.55, 0.044, 0.111],
      ],
      hide,
      x,
      0,
      backZ,
    );
    form(
      [
        [0.549, w * 0.62, 0.025, 0],
        [0.7, w * 0.68, 0.041, 0.02],
        [0.918, w * 0.61, 0.033, 0.069],
        [1.01, w * 0.47, 0.022, 0.09],
      ],
      inset,
      x,
      0,
      backZ - 0.062,
    );
    for (const s of [-1, 1]) {
      line(
        [
          [x + s * w * 0.56, 0.563, backZ - 0.085],
          [x + s * w * 0.69, 0.7, backZ - 0.074],
          [x + s * w * 0.65, 0.898, backZ - 0.026],
          [x + s * w * 0.487, 1.006, backZ + 0.004],
        ],
        0.0025,
        welt,
      );
      line(
        [
          [x + s * 0.071, 1.03, backZ + 0.107],
          [x + s * 0.071, 1.139, backZ + 0.117],
        ],
        0.009,
        aluminium,
      );
    }
    for (const h of [0.652, 0.728, 0.804, 0.88]) {
      const bz = backZ - 0.08 + (h - 0.55) * 0.177;
      line(
        [
          [x - 0.143, h + 0.018, bz + 0.008],
          [x - 0.068, h, bz - 0.005],
          [x + 0.068, h, bz - 0.005],
          [x + 0.143, h + 0.018, bz + 0.008],
        ],
        0.0023,
        hide,
      );
    }
    form(
      [
        [1.104, 0.089, 0.051],
        [1.114, 0.116, 0.071],
        [1.132, 0.13, 0.078],
        [1.211, 0.134, 0.077],
        [1.247, 0.124, 0.072],
        [1.269, 0.103, 0.064],
        [1.278, 0.08, 0.047],
      ],
      hide,
      x,
      0,
      backZ + 0.116,
      0.7,
    );
    line(
      [
        [x - 0.103, 1.126, backZ + 0.06],
        [x - 0.113, 1.193, backZ + 0.052],
        [x - 0.091, 1.255, backZ + 0.066],
      ],
      0.0024,
      welt,
    );
  }
  seat(-0.398, 0.151);
  seat(0.395, 0.219);
  rounded(0, 0.512, 0.929, 1.56, 0.152, 0.463, 0.067, hide);
  form(
    [
      [0.504, 0.734, 0.085],
      [0.655, 0.769, 0.087],
      [0.941, 0.751, 0.066, 0.043],
      [1.025, 0.695, 0.048, 0.065],
    ],
    hide,
    0,
    0,
    1.181,
    0.35,
  );
  for (const side of [-1, 1]) {
    line(
      [
        [side * 0.67, 1.037, 1.234],
        [side * 0.615, 0.903, 1.138],
        [side * 0.424, 0.522, 1.058],
      ],
      0.016,
      ebony,
    );
    rounded(side * 0.245, 0.579, 0.987, 0.043, 0.052, 0.031, 0.008, soft, -0.4);
  }
  seat(-0.469, 0.925, true);
  seat(0.469, 0.925, true);
  rounded(0, 1.073, 1.247, 0.229, 0.122, 0.11, 0.05, hide);
  for (const x of [0.33, 0.507])
    rounded(x, 0.48, -0.79, x < 0.4 ? 0.103 : 0.045, 0.087, 0.03, 0.013, ebony, -0.32);

  for (const [id, def] of Object.entries(mirrors)) {
    const { centre, width, height, rotation, normal } = def;
    if (id === "rear")
      line(
        [
          [0.015, 1.519, -0.589],
          [0.012, 1.48, -0.652],
          [0.012, 1.431, -0.682],
        ],
        0.011,
        ebony,
      );
    else {
      const s = Math.sign(centre.x);
      line(
        [
          [s * 0.852, 0.973, -0.738],
          [s * 0.905, 1.008, -0.735],
          [s * 0.986, 1.028, -0.732],
        ],
        0.024,
        charcoal,
      );
    }
    const at = centre.clone().addScaledVector(normal, -0.033);
    const casing = rounded(at.x, at.y, at.z, width + 0.022, height + 0.02, 0.048, 0.016, ebony);
    casing.quaternion.copy(rotation);
    // ShapeGeometry gives rounded glass without an opaque rectangular corner.
    const shape = new T.Shape(),
      w = width / 2,
      h = height / 2,
      r = Math.min(0.018, height * 0.19);
    shape.moveTo(-w + r, -h);
    shape.lineTo(w - r, -h);
    shape.quadraticCurveTo(w, -h, w, -h + r);
    shape.lineTo(w, h - r);
    shape.quadraticCurveTo(w, h, w - r, h);
    shape.lineTo(-w + r, h);
    shape.quadraticCurveTo(-w, h, -w, h - r);
    shape.lineTo(-w, -h + r);
    shape.quadraticCurveTo(-w, -h, -w + r, -h);
    const m = add(new T.ShapeGeometry(shape, 4), basic(null));
    m.position.copy(centre).addScaledVector(normal, 0.001);
    m.quaternion.copy(rotation);
    feeds[id] = m;
  }
  for (const [name, m] of Object.entries(feeds)) {
    const g = m.geometry,
      p = g.attributes.position,
      uv = g.attributes.uv;
    const { width, height } = name === "backup" ? monitor : mirrors[name];
    for (let i = 0; i < p.count; i++) uv.setXY(i, 0.5 - p.getX(i) / width, 0.5 + p.getY(i) / height);
    m.userData.live = true;
    m.userData.feed = name;
  }
  // Bake the broad skylight falloff below the belt line into the static geometry.
  // This keeps the footwell and the undersides shaded on the vertex-lit tier too.
  body.updateMatrixWorld(true);
  const lightPoint = new T.Vector3(),
    lightNormal = new T.Vector3(),
    normalMatrix = new T.Matrix3();
  body.traverse((part) => {
    if (!part.material?.isMeshStandardMaterial) return;
    const pos = part.geometry.attributes.position,
      normals = part.geometry.attributes.normal;
    const colors = new Float32Array(pos.count * 3);
    normalMatrix.getNormalMatrix(part.matrixWorld);
    for (let i = 0; i < pos.count; i++) {
      lightPoint.fromBufferAttribute(pos, i).applyMatrix4(part.matrixWorld);
      lightNormal.fromBufferAttribute(normals, i).applyNormalMatrix(normalMatrix);
      const daylight = T.MathUtils.smoothstep(lightPoint.y, 0.39, 1.13);
      const bounce = 0.48 + 0.46 * daylight + 0.06 * Math.max(-0.5, lightNormal.y);
      colors.set([bounce, bounce * 0.988, bounce * 0.971], i * 3);
    }
    part.geometry.setAttribute("color", new T.BufferAttribute(colors, 3));
    part.material.vertexColors = true;
  });
  const materialPairs = new Map(),
    litParts = [];
  if (!software) {
    batch(body);
    batch(steering);
    body.traverse((part) => {
      if (!part.material?.isMeshStandardMaterial) return;
      const full = part.material;
      if (!materialPairs.has(full))
        materialPairs.set(
          full,
          new T.MeshLambertMaterial({
            color: full.color,
            map: full.map,
            side: full.side,
            vertexColors: true,
          }),
        );
      litParts.push({ part, full, lite: materialPairs.get(full) });
    });
  }
  return {
    body,
    feeds,
    display,
    instruments,
    setDetail(tier) {
      for (const { part, full, lite } of litParts) part.material = tier === 0 ? lite : full;
    },
    disposeMaterials() {
      for (const [full, lite] of materialPairs) {
        full.dispose();
        lite.dispose();
      }
    },
    update(car, time) {
      steering.rotation.z = -car.wheelAngle;
      feeds.backup.visible = car.gear === "R";
      instruments.update(car, time);
    },
    attach(name, texture) {
      feeds[name].material.map = texture;
      feeds[name].material.needsUpdate = true;
    },
  };
}
