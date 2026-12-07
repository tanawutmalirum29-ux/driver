import { assetUrl } from "./assets.js";
import { glass, cabinHeight, cabinTop } from "./world.js";

export const viewNames = {
  front: "มุมมองคนขับ",
  rear: "กระจกมองหลัง",
  left: "กระจกข้างซ้าย",
  right: "กระจกข้างขวา",
  "shoulder-left": "มองจุดอับด้านซ้าย",
  "shoulder-right": "มองจุดอับด้านขวา",
};
export const mirrorViews = ["front", "rear", "left", "right"];

function trace(ctx, points) {
  ctx.beginPath();
  points.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  ctx.closePath();
}

function gauge(ctx, x, y, ratio, limit, rpm) {
  const r = 30;
  ctx.save();
  ctx.translate(x, y);
  const face = ctx.createRadialGradient(0, -7, 2, 0, 0, r);
  face.addColorStop(0, "#202020");
  face.addColorStop(1, "#101111");
  ctx.fillStyle = face;
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, 2 * Math.PI);
  ctx.fill();
  const start = Math.PI * 0.78,
    sweep = Math.PI * 1.46;
  const n = rpm ? 16 : 22;
  for (let i = 0; i <= n; i++) {
    const a = start + (sweep * i) / n;
    ctx.strokeStyle = rpm && i > 13 ? "#f47150" : "#ebeadf";
    ctx.lineWidth = i % 2 ? 0.42 : 0.72;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * (r - 2), Math.sin(a) * (r - 2));
    ctx.lineTo(
      Math.cos(a) * (r - (i % 2 ? 3.8 : 5)),
      Math.sin(a) * (r - (i % 2 ? 3.8 : 5)),
    );
    ctx.stroke();
    if (i % 2 === 0) {
      ctx.font = "4.2px Arial";
      ctx.fillStyle = "#e7e6df";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(
        Math.round((i / n) * limit),
        Math.cos(a) * (r - 8),
        Math.sin(a) * (r - 8),
      );
    }
  }
  const a = start + Math.min(1, ratio) * sweep;
  ctx.strokeStyle = "#eb8a63";
  ctx.lineWidth = 1.1;
  ctx.beginPath();
  ctx.moveTo(-Math.cos(a) * 3, -Math.sin(a) * 3);
  ctx.lineTo(Math.cos(a) * (r - 6), Math.sin(a) * (r - 6));
  ctx.stroke();
  ctx.fillStyle = "#353331";
  ctx.beginPath();
  ctx.arc(0, 0, 2, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

export async function createCockpit(canvas) {
  const photo = new Image();
  photo.src = assetUrl("cockpit.webp");
  await photo.decode();
  const base = document.createElement("canvas");
  base.width = photo.naturalWidth;
  base.height = photo.naturalHeight;
  const b = base.getContext("2d");
  b.drawImage(photo, 0, 0);
  b.scale(base.width / 800, base.height / 450);
  b.globalCompositeOperation = "destination-out";
  for (const points of Object.values(glass)) {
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
    draw(car, view, time) {
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      if (view !== "front") return;
      const sx = canvas.width / 800,
        sy = (canvas.height * cabinHeight) / 450;
      ctx.setTransform(sx, 0, 0, sy, 0, canvas.height * cabinTop);
      ctx.drawImage(base, 0, 0, 800, 450);
      for (const points of Object.values(glass)) {
        trace(ctx, points);
        ctx.fillStyle = "rgba(162,188,203,.10)";
        ctx.fill();
      }
      const angle = car.steer * 7.7;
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
        ctx.rotate(angle);
        ctx.translate(-532, -375);
        ctx.drawImage(spokes, 362, 257, 360, 300);
        ctx.restore();
        ctx.restore();
      }
      if (car.engine) {
        ctx.save();
        ctx.beginPath();
        ctx.rect(426, 249, 194, 64);
        ctx.clip();
        gauge(ctx, 466, 290, car.rpm / 8000, 8, true);
        gauge(ctx, 580, 290, car.kmh / 220, 220, false);
        ctx.fillStyle = "#cde3cf";
        ctx.textAlign = "center";
        ctx.font = "600 10px monospace";
        ctx.fillText(car.gear, 522, 291);
        ctx.font = "4px monospace";
        ctx.fillText(Math.round(car.kmh) + " km/h", 522, 299);
        ctx.restore();
      }
      // Embedded infotainment display and indicator lamps.
      ctx.save();
      ctx.transform(1, 0, -0.029, 1, 9, 0);
      ctx.fillStyle = "#121619";
      ctx.fillRect(259, 298, 94, 56);
      ctx.fillStyle = "#f07834";
      ctx.font = "italic bold 7.3px Arial";
      ctx.fillText("//", 265, 311);
      ctx.fillStyle = "#c6c9c7";
      ctx.fillText("DRIVELAB", 273, 311);
      ctx.strokeStyle = "#363c3c";
      ctx.lineWidth = 0.65;
      ctx.beginPath();
      ctx.moveTo(265, 315);
      ctx.lineTo(347, 315);
      ctx.stroke();
      ctx.fillStyle = car.engine ? "#bfcac6" : "#7b827f";
      ctx.font = "5px monospace";
      ctx.fillText(car.engine ? "ENGINE  ON" : "STANDBY", 265, 325);
      ctx.fillStyle = car.engine ? "#d9ddd6" : "#626a68";
      ctx.font = "bold 11px monospace";
      ctx.fillText(car.gear, 265, 342);
      ctx.font = "5px monospace";
      ctx.fillText(Math.round(car.kmh) + " km/h", 278, 340);
      ctx.restore();
      if (car.signal && Math.floor(time * 2.8) % 2 === 0) {
        ctx.save();
        ctx.fillStyle = "#73d17b";
        const x = car.signal === "left" ? 498 : 546,
          dir = car.signal === "left" ? -1 : 1;
        trace(ctx, [
          [x + dir * 5, 265],
          [x - dir, 261],
          [x - dir, 263],
          [x - dir * 4, 263],
          [x - dir * 4, 267],
          [x - dir, 267],
          [x - dir, 269],
        ]);
        ctx.fill();
        ctx.restore();
      }
    },
  };
}
