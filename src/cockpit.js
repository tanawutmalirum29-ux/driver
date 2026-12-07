import { assetUrl } from "./assets.js";
import { glass, displaySurfaces, cameraMounts, cabinHeight, cabinTop, sideMargin, screen } from "./cabin-layout.js";
import { roads } from "./course.js";
import { flashOn, wheelbase } from "./vehicle.js";

export const viewNames = {
  front: "มุมมองคนขับ",
  console: "จอกลางรถ",
  rear: "กระจกมองหลัง",
  left: "กระจกข้างซ้าย",
  right: "กระจกข้างขวา",
  "road-left": "มองทางด้านซ้าย",
  "road-right": "มองทางด้านขวา",
  "shoulder-left": "มองจุดอับด้านซ้าย",
  "shoulder-right": "มองจุดอับด้านขวา",
};
export const mirrorViews = ["front", "rear", "left", "right"];

function trace(ctx, points) {
  ctx.beginPath();
  points.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  ctx.closePath();
}

function label(ctx, text, x, y, size, color, align = "left") {
  ctx.fillStyle = color;
  ctx.font = "600 " + size + "px Arial, sans-serif";
  ctx.textAlign = align;
  ctx.fillText(text, x, y);
}

function cluster(ctx, car, lit) {
  ctx.save();
  trace(ctx, [[423, 305], [431, 267], [450, 251], [591, 251], [609, 261], [625, 295], [617, 313], [429, 313]]);
  ctx.clip();
  const face = ctx.createLinearGradient(0, 250, 0, 316);
  face.addColorStop(0, "#1d3035");
  face.addColorStop(1, "#0a1216");
  ctx.fillStyle = face;
  ctx.fillRect(420, 250, 208, 68);
  for (const [x, fraction, value, unit] of [
    [466, car.rpm / 6000, (car.rpm / 1000).toFixed(1), "×1000 RPM"],
    [579, car.kmh / 60, Math.round(car.kmh), "km/h"],
  ]) {
    for (let tick = 0; tick < 27; tick++) {
      const a = (0.76 + tick / 26 * 1.48) * Math.PI;
      ctx.strokeStyle = car.engine && tick <= fraction * 26 ? "#85e6dc" : "#46606a";
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(x + 25 * Math.cos(a), 286 + 25 * Math.sin(a));
      ctx.lineTo(x + 29 * Math.cos(a), 286 + 29 * Math.sin(a));
      ctx.stroke();
    }
    if (car.engine) {
      label(ctx, value, x, 291, 17, "#f2f8f4", "center");
      label(ctx, unit, x, 300, 4.2, "#a1b6ba", "center");
    }
  }
  label(ctx, car.gear, 523, 288, 16, car.gear === "R" ? "#ffc186" : "#c6e9e5", "center");
  label(ctx, car.parking ? "(P)" : car.engine ? "READY" : "OFF", 523, 298, 4.8, car.parking ? "#ff946b" : "#99c9c4", "center");
  for (const [side, x, d] of [["left", 503, -1], ["right", 542, 1]]) {
    ctx.fillStyle = lit && car.indicating(side) ? "#8dff9d" : "#34454a";
    trace(ctx, [[x + d * 5, 264], [x, 260], [x, 262], [x - d * 4, 262],
      [x - d * 4, 266], [x, 266], [x, 268]]);
    ctx.fill();
  }
  ctx.restore();
}

function parkingGuides(ctx, car) {
  const mount = cameraMounts.backup;
  const focal = screen.width / (2 * Math.tan(mount.fov * Math.PI / 360));
  const cp = Math.cos(mount.pitch), sp = Math.sin(mount.pitch);
  const k = Math.tan(car.steer) / wheelbase;
  function point(distance, side) {
    const turn = k * distance;
    const x = (k ? (1 - Math.cos(turn)) / k : 0) + side * 0.88 * Math.cos(turn);
    const z = (k ? Math.sin(turn) / k : distance) - side * 0.88 * Math.sin(turn);
    const depth = z * cp - mount.height * sp;
    return [screen.width / 2 + focal * x / depth,
      screen.height / 2 + focal * (mount.height * cp + z * sp) / depth];
  }
  ctx.lineWidth = 1.15;
  for (const [near, far, color] of [[0.8, 1.2, "#ff705e"], [1.2, 2.3, "#ffd569"], [2.3, 4.3, "#82e5ae"]]) {
    ctx.strokeStyle = color;
    ctx.beginPath();
    for (const side of [-1, 1]) {
      ctx.moveTo(...point(near, side));
      for (let i = 1; i <= 8; i++) ctx.lineTo(...point(near + (far - near) * i / 8, side));
    }
    ctx.moveTo(...point(far, -1));
    ctx.lineTo(...point(far, 1));
    ctx.stroke();
  }
}

function centreDisplay(ctx, car) {
  ctx.save();
  ctx.translate(screen.x, screen.y);
  const { width, height } = screen;
  ctx.strokeStyle = "#536069";
  ctx.lineWidth = 1.5;
  ctx.strokeRect(-0.8, -0.8, width + 1.6, height + 1.6);
  ctx.beginPath();
  ctx.rect(0, 0, width, height);
  ctx.clip();
  if (car.gear === "R") {
    parkingGuides(ctx, car);
    ctx.fillStyle = "#101d25c9";
    ctx.fillRect(0, 0, width, 10);
    label(ctx, "R   /   REAR CAMERA", 4, 7, 5.1, "#fff");
    ctx.fillStyle = "#80e7b4";
    ctx.fillRect(width - 8, 3, 3, 3);
  } else {
    ctx.fillStyle = "#0f2028";
    ctx.fillRect(0, 0, width, height);
    ctx.save();
    ctx.beginPath();
    ctx.rect(49, 0, width - 49, height);
    ctx.clip();
    ctx.fillStyle = "#20363c";
    ctx.fillRect(49, 0, width - 49, height);
    ctx.translate(85, 40);
    ctx.scale(0.93, 0.93);
    ctx.rotate(-car.yaw);
    ctx.translate(-car.x, -car.z);
    for (const road of roads) {
      ctx.fillStyle = "#53676a";
      ctx.fillRect(road.x - road.w / 2, road.z - road.d / 2, road.w, road.d);
    }
    ctx.restore();
    ctx.fillStyle = "#9bf2dc";
    trace(ctx, [[85, 34], [89, 45], [85, 43], [81, 45]]);
    ctx.fill();
    label(ctx, "DRIVELAB", 5, 9, 5.8, "#9cded6");
    label(ctx, car.gear, 5, 36, 21, "#f4f7f3");
    label(ctx, car.parking ? "PARK BRAKE" : car.engine ? "DRIVE READY" : "STANDBY", 5, 51, 4.5, "#b4c8c9");
    label(ctx, "COURSE", 54, 9, 4.5, "#d5e6e2");
  }
  ctx.restore();
}

function dashSwitches(ctx, car, lit) {
  ctx.save();
  ctx.fillStyle = "#202529";
  ctx.fillRect(309, 260, 20, 21);
  ctx.lineWidth = 1.4;
  ctx.strokeStyle = car.hazards && lit ? "#ffebe0" : "#f46f5d";
  trace(ctx, [[319, 265], [325, 276], [313, 276]]);
  if (car.hazards && lit) { ctx.fillStyle = "#ec5039"; ctx.fill(); }
  ctx.stroke();
  ctx.fillStyle = "#171f22";
  ctx.fillRect(239, 379, 124, 26);
  const switches = [[259, "START", "STOP", car.engine], [301, "(P)", "BRAKE", car.parking], [343, "BELT", "LOCK", car.belt]];
  for (const [x, top, bottom, active] of switches) {
    ctx.fillStyle = active ? "#263e3c" : "#262c30";
    ctx.fillRect(x - 18, 381, 36, 21);
    label(ctx, top, x, 391, 7, active ? "#c4ede2" : "#d6dcd9", "center");
    label(ctx, bottom, x, 398, 4.2, active ? "#83b9ae" : "#99a3a4", "center");
  }
  ctx.restore();
}

export async function createCockpit(canvas) {
  const photo = new Image();
  photo.src = assetUrl("cockpit.webp");
  await photo.decode();
  const base = document.createElement("canvas");
  const referenceWidth = 800 + sideMargin * 2;
  base.width = Math.round(photo.naturalWidth * referenceWidth / 800);
  base.height = photo.naturalHeight;
  const b = base.getContext("2d");
  b.scale(base.width / referenceWidth, base.height / 450);
  b.translate(sideMargin, 0);
  b.drawImage(photo, 0, 0, 800, 450);
  // The edge of the photograph bisects each wing mirror. Continue the door trim
  // and the glass housing into the side window that is only seen when leaning.
  for (const [name, edge, sign] of [["left", 0, -1], ["right", 800, 1]]) {
    const outer = edge + sign * sideMargin;
    b.save();
    b.beginPath();
    b.rect(Math.min(outer, edge), 0, sideMargin, 450);
    b.clip();
    b.save();
    b.transform(sign, 0.10, 0, 1, edge, 0);
    const sx = photo.naturalWidth / 800, sy = photo.naturalHeight / 450;
    if (sign > 0) { b.translate(sideMargin, 0); b.scale(-1, 1); }
    b.drawImage(photo, (edge === 0 ? 0 : 780) * sx, 248 * sy, 20 * sx, 202 * sy,
      0, 248, sideMargin, 202);
    b.restore();
    trace(b, [[edge, 0], [outer, 0], [outer, 6], [edge, 14]]);
    b.fillStyle = "#252524";
    b.fill();
    b.restore();
    const rim = b.createLinearGradient(0, 195, 0, 246);
    rim.addColorStop(0, "#c6c3b4");
    rim.addColorStop(0.22, "#736e65");
    rim.addColorStop(0.46, "#343638");
    rim.addColorStop(0.85, "#262729");
    rim.addColorStop(1, "#858175");
    trace(b, glass[name]);
    b.lineJoin = "round";
    b.lineWidth = 7;
    b.strokeStyle = rim;
    b.stroke();
    b.lineWidth = 2.6;
    b.strokeStyle = "#22282b";
    b.stroke();
  }
  b.globalCompositeOperation = "destination-out";
  for (const points of Object.values(displaySurfaces)) {
    trace(b, points);
    b.fill();
  }
  b.globalCompositeOperation = "source-over";
  // Capture the hub and spokes separately so steering turns inside the stationary dashboard.
  const spokes = document.createElement("canvas");
  spokes.width = 900;
  spokes.height = 750;
  const sp = spokes.getContext("2d");
  sp.scale(2.5, 2.5);
  sp.translate(-362, -257);
  sp.beginPath();
  sp.moveTo(400, 363);
  sp.bezierCurveTo(402, 346, 405, 338, 424, 334);
  sp.lineTo(467, 324);
  sp.bezierCurveTo(479, 307, 511, 309, 532, 310);
  sp.bezierCurveTo(563, 308, 586, 312, 599, 328);
  sp.lineTo(641, 335);
  sp.bezierCurveTo(653, 338, 661, 347, 664, 369);
  sp.lineTo(659, 387);
  sp.bezierCurveTo(630, 391, 616, 394, 603, 418);
  sp.lineTo(575, 470);
  sp.lineTo(565, 510);
  sp.lineTo(504, 510);
  sp.lineTo(491, 469);
  sp.bezierCurveTo(475, 438, 467, 414, 450, 400);
  sp.bezierCurveTo(440, 391, 426, 391, 406, 388);
  sp.closePath();
  sp.clip();
  sp.fillStyle = "#292826";
  sp.fillRect(362, 257, 360, 300);
  sp.drawImage(photo, 0, 0, 800, 450);
  const ctx = canvas.getContext("2d");
  let w = 1,
    h = 1;
  return {
    resize(width, height, ratio) {
      w = width;
      h = height;
      canvas.width = Math.round(w * ratio);
      canvas.height = Math.round(h * ratio);
    },
    draw(car, time, frame) {
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      const sx = canvas.width * frame.scale / 800;
      const sy = canvas.height * frame.scale * cabinHeight / 450;
      const left = (0.5 + frame.x - 0.5 * frame.scale) * canvas.width;
      const top = (0.5 + frame.y + (cabinTop - 0.5) * frame.scale) * canvas.height;
      ctx.setTransform(sx, 0, 0, sy, left, top);
      ctx.drawImage(base, -sideMargin, 0, referenceWidth, 450);
      for (const points of Object.values(glass)) {
        trace(ctx, points);
        ctx.fillStyle = "rgba(162,188,203,.10)";
        ctx.fill();
      }
      const lit = flashOn(time);
      cluster(ctx, car, lit);
      const angle = car.wheelAngle;
      if (Math.abs(angle) > 0.006) {
        ctx.save();
        ctx.beginPath();
        ctx.ellipse(532, 374, 132, 147, 0, 0, Math.PI * 2);
        ctx.clip();
        const behind = ctx.createLinearGradient(0, 310, 0, 465);
        behind.addColorStop(0, "#201e1d");
        behind.addColorStop(0.28, "#141414");
        behind.addColorStop(1, "#080a0b");
        ctx.fillStyle = behind;
        ctx.fillRect(397, 314, 270, 220);
        ctx.save();
        ctx.translate(532, 375);
        ctx.scale(1, 1.085);
        ctx.rotate(angle);
        ctx.scale(1, 1 / 1.085);
        ctx.translate(-532, -375);
        ctx.drawImage(spokes, 362, 257, 360, 300);
        ctx.restore();
        ctx.restore();
      }
      // A stitched centre mark stays attached to the rim throughout its travel.
      ctx.save();
      ctx.translate(532, 375);
      ctx.scale(1, 1.085);
      ctx.rotate(angle);
      ctx.strokeStyle = "#b8b6a8";
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(0, -162);
      ctx.lineTo(0, -151);
      ctx.stroke();
      ctx.restore();
      centreDisplay(ctx, car);
      dashSwitches(ctx, car, lit);
    },
  };
}
