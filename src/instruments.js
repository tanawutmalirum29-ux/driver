import { CanvasTexture, SRGBColorSpace } from "three";
import { roads } from "./course.js";
import { cityMap } from "./city-map.js";
import { flashOn, wheelbase } from "./vehicle.js";
import { backup, monitor } from "./cabin-layout.js";

export function paintedTexture(width, height, draw) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  draw?.(ctx, width, height);
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  return texture;
}

function text(c, str, x, y, size, color, align = "center", weight = 600) {
  c.font = weight + " " + size + "px Arial,sans-serif";
  c.fillStyle = color;
  c.textAlign = align;
  c.textBaseline = "middle";
  c.fillText(str, x, y);
}
function dial(c, x, rpm, limit, value, units, active) {
  const y = 107,
    r = 82;
  const angle = (n) => (0.77 + 1.46 * n) * Math.PI;
  for (let i = 0; i <= 40; i++) {
    const a = angle(i / 40),
      major = i % 5 === 0;
    c.strokeStyle = rpm && i > 33 ? "#dd8975" : major ? "#d7e1dc" : "#687878";
    c.lineWidth = major ? 3.2 : 1.5;
    c.beginPath();
    c.moveTo(x + Math.cos(a) * r, y + Math.sin(a) * r);
    c.lineTo(x + Math.cos(a) * (r - (major ? 10 : 4)), y + Math.sin(a) * (r - (major ? 10 : 4)));
    c.stroke();
    if (major && !rpm) text(c, String(i * 2), x + 61 * Math.cos(a), y + 61 * Math.sin(a), 11, "#bcc8c8");
  }
  const a = angle(Math.min(Math.abs(value) / limit, 1));
  c.strokeStyle = active ? "#ff9356" : "#ad7051";
  c.lineWidth = 3.2;
  c.beginPath();
  c.moveTo(x + 36 * Math.cos(a), y + 36 * Math.sin(a));
  c.lineTo(x + 76 * Math.cos(a), y + 76 * Math.sin(a));
  c.stroke();
  text(c, rpm ? (value / 1000).toFixed(1) : String(Math.round(value)), x, y - 2, 32, "#f4f0e9");
  text(c, units, x, y + 25, 9, "#a6b9ba");
}
// Ground path from the vehicle integrator, expressed at the rear bumper and projected
// through the same lens as the backing image. Mirrored video puts vehicle right at screen right.
export function guidancePoint(distance, side, steer) {
  const k = Math.tan(steer) / wheelbase,
    a = k * distance,
    half = side * 0.83;
  const x = (Math.abs(k) > 1e-7 ? (1 - Math.cos(a)) / k : 0) + half * Math.cos(a) + backup.z * Math.sin(a);
  const z =
    (Math.abs(k) > 1e-7 ? Math.sin(a) / k : distance) - half * Math.sin(a) + backup.z * (Math.cos(a) - 1);
  const cp = Math.cos(backup.pitch),
    sp = Math.sin(backup.pitch);
  const depth = z * cp - backup.y * sp,
    focal = 0.5 / Math.tan((backup.fov * Math.PI) / 360);
  return [
    0.5 + (focal * x) / depth,
    0.5 + (((focal * monitor.width) / monitor.height) * (backup.y * cp + z * sp)) / depth,
  ];
}
export function createInstruments() {
  const cluster = paintedTexture(512, 184),
    display = paintedTexture(512, 240),
    controls = paintedTexture(512, 82);
  const climate = paintedTexture(384, 64, (c, w, h) => {
    c.fillStyle = "#202728";
    c.fillRect(0, 0, w, h);
    c.strokeStyle = "#aab8b3";
    c.lineWidth = 2.2;
    c.lineCap = "round";
    for (let i = 0; i < 3; i++) {
      const x = 147 + i * 42;
      c.beginPath();
      c.moveTo(x - 6, 38);
      c.quadraticCurveTo(x, 34, x + 6, 24);
      c.stroke();
    }
    c.fillStyle = "#6d9ca9";
    c.fillRect(32, 46, 16, 2);
    c.fillStyle = "#bd826b";
    c.fillRect(69, 46, 16, 2);
  });
  const keys = {};
  function paint(name, texture, key, draw) {
    if (keys[name] === key) return;
    keys[name] = key;
    const canvas = texture.image;
    draw(canvas.getContext("2d"), canvas.width, canvas.height);
    texture.needsUpdate = true;
  }
  return {
    climate,
    cluster,
    display,
    controls,
    update(car, time) {
      const lit = flashOn(time),
        left = car.indicating("left") && lit,
        right = car.indicating("right") && lit;
      paint(
        "cluster",
        cluster,
        [
          Math.round(car.kmh),
          Math.round(car.rpm / 50),
          car.gear,
          car.parking,
          car.engine,
          left,
          right,
        ].join(),
        (c, w, h) => {
          const grad = c.createLinearGradient(0, 0, 0, h);
          grad.addColorStop(0, "#243139");
          grad.addColorStop(1, "#090f13");
          c.fillStyle = grad;
          c.fillRect(0, 0, w, h);
          dial(c, 126, true, 6000, car.rpm, "×1000 RPM", car.engine);
          dial(c, 386, false, 80, car.kmh, "km/h", car.engine);
          text(c, car.gear, 256, 86, 53, "#eee9dc");
          text(
            c,
            car.parking ? "PARK" : car.engine ? "READY" : "OFF",
            256,
            134,
            12,
            car.parking ? "#f49a76" : "#8ed0bd",
          );
          for (const [x, s, on] of [
            [224, -1, left],
            [288, 1, right],
          ]) {
            c.fillStyle = on ? "#84e9a5" : "#526060";
            c.beginPath();
            c.moveTo(x + s * 8, 27);
            c.lineTo(x, 20);
            c.lineTo(x, 24);
            c.lineTo(x - s * 7, 24);
            c.lineTo(x - s * 7, 30);
            c.lineTo(x, 30);
            c.lineTo(x, 34);
            c.fill();
          }
        },
      );
      paint(
        "switches",
        controls,
        [car.engine, car.parking, car.belt, car.hazards && lit].join(),
        (c, w, h) => {
          c.fillStyle = "#20282b";
          c.fillRect(0, 0, w, h);
          ["△", "START", "(P)", "BELT"].forEach((str, i) => {
            const x = 64 + i * 128,
              on = [car.hazards && lit, car.engine, car.parking, car.belt][i];
            c.fillStyle = "#11191b";
            c.fillRect(i * 128, 3, 3, h - 6);
            text(c, str, x, 33, i ? 19 : 39, i ? "#e3e4dd" : "#ff8f77");
            text(c, ["HAZARD", "STOP", "BRAKE", "LOCK"][i], x, 61, 10, "#a5afad");
            c.fillStyle = on ? "#82d4b2" : "#485051";
            c.fillRect(x - 7, 72, 14, 3);
          });
        },
      );
      const reversing = car.gear === "R";
      const mapKey = reversing
        ? car.steer.toFixed(3)
        : [
            Math.round(car.x),
            Math.round(car.z),
            car.yaw.toFixed(2),
            car.gear,
            car.engine,
            car.parking,
            car.mapId,
          ].join();
      paint("display", display, String(reversing) + mapKey, (c, w, h) => {
        c.clearRect(0, 0, w, h);
        if (reversing) {
          for (const [near, far, color] of [
            [0.75, 1.2, "#ff715b"],
            [1.2, 2.3, "#ffd56f"],
            [2.3, 4.5, "#8ae4ac"],
          ]) {
            c.strokeStyle = color;
            c.lineWidth = 3.5;
            c.beginPath();
            const path = (d, s, first) => {
              const [x, y] = guidancePoint(d, s, car.steer);
              c[first ? "moveTo" : "lineTo"](w * x, h * y);
            };
            for (const s of [-1, 1])
              for (let n = 0; n <= 12; n++) path(near + ((far - near) * n) / 12, s, n === 0);
            path(far, -1, true);
            path(far, 1, false);
            c.stroke();
          }
          c.fillStyle = "#152026ca";
          c.fillRect(0, 0, w, 29);
          text(c, "R    /    REAR CAMERA", 16, 15, 14, "#f1f7ee", "left");
        } else {
          c.fillStyle = "#14232a";
          c.fillRect(0, 0, w, h);
          c.save();
          c.beginPath();
          c.rect(205, 0, 307, h);
          c.clip();
          c.fillStyle = "#2c4345";
          c.fillRect(205, 0, 307, h);
          c.translate(349, 143);
          const inCity = car.mapId === cityMap.id || car.mapId === "bangkok";
          c.scale(inCity ? .65 : 2.4, inCity ? .65 : 2.4);
          c.rotate(-car.yaw);
          c.translate(-car.x, -car.z);
          if (inCity) {
            const stroke = (points, color, width) => {
              c.beginPath(); points.forEach((p,i) => i ? c.lineTo(p.x,p.z) : c.moveTo(p.x,p.z));
              c.lineWidth = width; c.strokeStyle = color; c.lineJoin="round"; c.stroke();
            };
            for (const area of cityMap.waterAreas || []) {
              c.beginPath(); area.points.forEach((p,i) => i ? c.lineTo(p.x,p.z) : c.moveTo(p.x,p.z));
              c.closePath(); c.fillStyle="#3b7987"; c.fill();
            }
            for (const road of cityMap.roads) {
              const raised = (road.level || 0) > 0;
              c.globalAlpha = raised && (car.y || 0) < 1 ? .55 : 1;
              c.setLineDash(raised ? [10,5] : []);
              stroke(road.points, road.kind === "expressway" ? "#82b0ed" : raised ? "#e7c67d" : "#91a49e", raised ? road.width*.55 : road.width);
            }
            c.globalAlpha=1; c.setLineDash([]);
          } else for (const road of roads) {
              c.fillStyle = "#657775";
              c.fillRect(road.x - road.w / 2, road.z - road.d / 2, road.w, road.d);
            }
          c.restore();
          c.fillStyle = "#b9eee0";
          c.beginPath();
          c.moveTo(349, 123);
          c.lineTo(360, 153);
          c.lineTo(349, 146);
          c.lineTo(337, 153);
          c.fill();
          text(c, inCity ? "RAMA II" : "DRIVE LAB", 19, 28, 17, "#9cd8c9", "left");
          text(c, car.gear, 19, 108, 69, "#f0efe7", "left");
          text(
            c,
            car.parking ? "PARK BRAKE" : car.engine ? "DRIVE READY" : "STANDBY",
            21,
            192,
            15,
            "#c3d0c8",
            "left",
          );
          text(c, inCity ? ((car.y || 0)>17 ? "EXPRESSWAY" : (car.y || 0)>1 ? "BRIDGE / RAMP" : "RAMA II / LOCAL") : "TRAINING GROUND", 221, 25, 13, "#d6e6df", "left");
        }
      });
    },
  };
}
