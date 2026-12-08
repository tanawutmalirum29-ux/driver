import { CanvasTexture, SRGBColorSpace } from "three";
import { roads } from "./course.js";
import { wheelbase, flashOn } from "./vehicle.js";
import { backupMount } from "./cabin-layout.js";

export function paintedTexture(width, height, paint) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  paint?.(ctx, width, height);
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  return { canvas, ctx, texture };
}
function text(c, value, x, y, size, color, align = "center", weight = 600) {
  c.fillStyle = color;
  c.font = weight + " " + size + "px system-ui, sans-serif";
  c.textAlign = align;
  c.fillText(value, x, y);
}
function gauge(c, x, value, max, title, scale, active) {
  const y = 68,
    start = 0.77 * Math.PI,
    sweep = 1.46 * Math.PI,
    r = 51;
  const lip = c.createRadialGradient(x, y, r - 6, x, y, r + 5);
  lip.addColorStop(0, "#162329");
  lip.addColorStop(0.68, "#37464a");
  lip.addColorStop(0.84, "#879698");
  lip.addColorStop(1, "#172429");
  c.beginPath();
  c.arc(x, y, r + 5, 0, Math.PI * 2);
  c.fillStyle = lip;
  c.fill();
  c.lineCap = "round";
  for (let i = 0; i <= 36; i++) {
    const a = start + (sweep * i) / 36,
      t = i % 6 === 0 ? 9 : 4;
    c.strokeStyle = i > 29 ? "#e8a47a" : "#a1b5b7";
    c.lineWidth = i % 6 === 0 ? 2 : 1;
    c.beginPath();
    c.moveTo(x + Math.cos(a) * r, y + Math.sin(a) * r);
    c.lineTo(x + Math.cos(a) * (r - t), y + Math.sin(a) * (r - t));
    c.stroke();
    if (i % 6 === 0)
      text(
        c,
        String(Math.round((max * i) / 36 / scale)),
        x + Math.cos(a) * 34,
        y + Math.sin(a) * 34 + 3,
        8,
        "#bac9c9",
      );
  }
  const angle = start + sweep * Math.min(1, value / max);
  c.strokeStyle = "#eb985a";
  c.lineWidth = 2.6;
  c.beginPath();
  c.moveTo(x, y);
  c.lineTo(x + Math.cos(angle) * 41, y + Math.sin(angle) * 41);
  c.stroke();
  c.fillStyle = "#82918f";
  c.beginPath();
  c.arc(x, y, 4, 0, 2 * Math.PI);
  c.fill();
  text(c, title, x, 104, 8, active ? "#e1ebe8" : "#8b9e9e");
}
function cluster(c, car, lit) {
  const bg = c.createLinearGradient(0, 0, 0, 128);
  bg.addColorStop(0, "#203137");
  bg.addColorStop(0.65, "#111b20");
  bg.addColorStop(1, "#071114");
  c.fillStyle = bg;
  c.fillRect(0, 0, 368, 128);
  gauge(c, 69, car.rpm, 6000, "×1000 RPM", 1000, car.engine);
  gauge(c, 299, car.kmh, 60, "km/h", 1, car.engine);
  text(c, String(Math.round(car.kmh)), 184, 67, 46, "#f3f7f1");
  text(c, "km/h", 184, 84, 10, "#b3cdc8");
  text(
    c,
    car.gear + "   ·   " + (car.parking ? "PARK" : car.engine ? "READY" : "OFF"),
    184,
    108,
    12,
    "#88ccbd",
  );
  if (lit && car.indicating("left")) text(c, "◀", 143, 26, 15, "#9df6a8");
  if (lit && car.indicating("right")) text(c, "▶", 225, 26, 15, "#9df6a8");
}
function navigation(c, car) {
  c.fillStyle = "#102127";
  c.fillRect(0, 0, 384, 192);
  c.save();
  c.beginPath();
  c.rect(134, 0, 250, 192);
  c.clip();
  c.fillStyle = "#294344";
  c.fillRect(134, 0, 250, 192);
  c.translate(255, 112);
  c.scale(2.15, 2.15);
  c.rotate(-car.yaw);
  c.translate(-car.x, -car.z);
  for (const r of roads) {
    c.fillStyle = "#708987";
    c.fillRect(r.x - r.w / 2, r.z - r.d / 2, r.w, r.d);
    c.strokeStyle = "#99aaa1";
    c.lineWidth = 0.45;
    c.strokeRect(r.x - r.w / 2, r.z - r.d / 2, r.w, r.d);
  }
  c.restore();
  c.fillStyle = "#103331ce";
  c.fillRect(142, 10, 90, 20);
  text(c, "COURSE MAP", 150, 24, 10, "#cce3d7", "left");
  text(c, "N", 365, 23, 12, "#bedbd0");
  c.fillStyle = "#a6f3d7";
  c.beginPath();
  c.moveTo(255, 97);
  c.lineTo(265, 122);
  c.lineTo(255, 117);
  c.lineTo(245, 122);
  c.closePath();
  c.fill();
  text(c, "DRIVELAB", 14, 32, 16, "#a3d6ca", "left");
  text(c, car.gear, 15, 115, 55, "#f0f6ef", "left");
  text(c, car.parking ? "PARK BRAKE" : car.engine ? "DRIVE READY" : "STANDBY", 15, 150, 11, "#a4c4bf", "left");
}
// Ground tracks in metres behind the bumper, projected by the backup lens.
// The screen mirrors the rear feed, so car-right is positive screen X.
export function guidePoint(distance, side, steer, width = 384, height = 192) {
  const k = Math.tan(steer) / wheelbase,
    a = distance * k;
  const arcX = k ? (2 * Math.sin(a / 2) ** 2) / k : 0;
  const arcZ = k ? Math.sin(a) / k : distance;
  const rearOverhang = backupMount.position.z - wheelbase / 2;
  const x = arcX + rearOverhang * Math.sin(a) + side * 0.87 * Math.cos(a);
  const z = arcZ + rearOverhang * (Math.cos(a) - 1) - side * 0.87 * Math.sin(a);
  const cp = Math.cos(backupMount.pitch),
    sp = Math.sin(backupMount.pitch);
  const focal = width / (2 * Math.tan((backupMount.fov * Math.PI) / 360));
  const depth = z * cp - backupMount.position.y * sp;
  return [
    width / 2 + (focal * x) / depth,
    height / 2 + (focal * (backupMount.position.y * cp + z * sp)) / depth,
  ];
}
function guides(c, steer) {
  c.clearRect(0, 0, 384, 192);
  for (const [near, far, color] of [
    [0.9, 1.4, "#ff7565"],
    [1.4, 2.4, "#ffda76"],
    [2.4, 4.6, "#87e9b1"],
  ]) {
    c.strokeStyle = color;
    c.lineWidth = 3;
    c.lineJoin = "round";
    c.beginPath();
    for (const s of [-1, 1]) {
      c.moveTo(...guidePoint(near, s, steer));
      for (let n = 1; n <= 12; n++) c.lineTo(...guidePoint(near + ((far - near) * n) / 12, s, steer));
    }
    c.moveTo(...guidePoint(far, -1, steer));
    c.lineTo(...guidePoint(far, 1, steer));
    c.stroke();
  }
  c.fillStyle = "#13242ccd";
  c.fillRect(0, 0, 384, 23);
  text(c, "R   /   REAR CAMERA", 10, 16, 12, "#f0f5ee", "left");
}
export function createInstruments() {
  const gauges = paintedTexture(368, 128),
    map = paintedTexture(384, 192),
    parking = paintedTexture(384, 192);
  let lastGauges, lastMap, lastGuide;
  function update(car, time) {
    const lit = (car.signal || car.hazards) && flashOn(time);
    const g = [
      Math.round(car.kmh),
      Math.round(car.rpm / 50),
      car.gear,
      car.parking,
      car.engine,
      car.signal,
      car.hazards,
      lit,
    ].join();
    if (g !== lastGauges) {
      cluster(gauges.ctx, car, lit);
      gauges.texture.needsUpdate = true;
      lastGauges = g;
    }
    if (car.gear === "R") {
      const angle = car.steer.toFixed(3);
      if (angle !== lastGuide) {
        guides(parking.ctx, car.steer);
        parking.texture.needsUpdate = true;
        lastGuide = angle;
      }
    } else {
      const m = [
        car.x.toFixed(1),
        car.z.toFixed(1),
        car.yaw.toFixed(2),
        car.parking,
        car.engine,
        car.gear,
      ].join();
      if (m !== lastMap) {
        navigation(map.ctx, car);
        map.texture.needsUpdate = true;
        lastMap = m;
      }
    }
  }
  return { gauges, map, parking, update };
}
