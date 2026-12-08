import { crosswalk, stopLineZ, targets } from "./course.js";

// Vehicle yaw increases clockwise. Road paint, vehicles and lesson rules all
// use this same rigid transform (no scaling of braking or turning distances).
export class StreetFrame {
  constructor(x, z, yaw) {
    this.x = x;
    this.z = z;
    this.yaw = yaw;
    this.cos = Math.cos(yaw);
    this.sin = Math.sin(yaw);
  }
  toWorld({ x, z, yaw = 0 }) {
    return { x: this.x + x * this.cos - z * this.sin,
      z: this.z + x * this.sin + z * this.cos, yaw: this.yaw + yaw };
  }
  toLocal(pose) {
    const dx = pose.x - this.x, dz = pose.z - this.z;
    return { x: dx * this.cos + dz * this.sin, z: -dx * this.sin + dz * this.cos,
      yaw: pose.yaw - this.yaw };
  }
}

// Authored neighbourhood streets connect at both ends to the existing road
// graph. They remain part of Bangkok when the player leaves a lesson.
export function buildCitySites(mainRoads) {
  const sites = {}, streets = [], paint = [], signs = [];
  function site(id, districtId, name, roadId, segment, fraction, lateral, back = 0) {
    const road = mainRoads.find(r => r.id === roadId);
    const a = road.points[segment], b = road.points[segment + 1];
    const dx = b.x - a.x, dz = b.z - a.z, yaw = Math.atan2(dx, -dz);
    const onRoad = new StreetFrame(a.x + dx * fraction, a.z + dz * fraction, yaw);
    const origin = onRoad.toWorld({ x: lateral, z: back });
    const frame = new StreetFrame(origin.x, origin.z, yaw);
    sites[id] = { id, districtId, name, frame };
    return frame;
  }
  function street(id, name, frame, width, points) {
    streets.push({ id, name, kind: "soi", width, points: points.map(([x,z]) => frame.toWorld({ x, z })) });
  }
  function stripe(frame, x, z, w, d, color = "#f4ebcf") {
    paint.push({ ...frame.toWorld({ x, z }), w, d, color });
  }
  function sign(frame, x, z, label, style) {
    signs.push({ ...frame.toWorld({ x, z }), label, style });
  }
  function neighbourhood(id, districtId, name, roadId, segment, fraction, lateral, crossing = false) {
    const junctionZ = crossing ? crosswalk.z : -42;
    const frame = site(id, districtId, name, roadId, segment, fraction, lateral, -junctionZ);
    street(id, name, frame, 11.4, [[-lateral, 18], [0, 18], [0, -84], [-lateral, -84]]);
    if (crossing) {
      for (let x = -4.8; x < 5.5; x += 1.2) stripe(frame, x, crosswalk.z, .55, 3.4);
      stripe(frame, -2.8, crosswalk.stopZ, 5.1, .32);
      sign(frame, -6.6, crosswalk.stopZ + 1, "ทางข้าม", "crossing");
    } else {
      const trunk = mainRoads.find(r => r.id === roadId);
      street(id + "-link", "ทางเชื่อม" + trunk.name, frame, 11.4,
        [[-lateral, junctionZ], [Math.sign(lateral) * 34, junctionZ]]);
      stripe(frame, -2.85, stopLineZ, 5.3, .32);
      sign(frame, -6.6, stopLineZ + 1, "หยุด", "stop");
    }
  }
  function layBy(id, districtId, name, roadId, segment, fraction, box) {
    const road = mainRoads.find(r => r.id === roadId);
    const offset = road.width / 2 + 6;
    const frame = site(id, districtId, name, roadId, segment, fraction, -offset);
    street(id, name, frame, 6.4, [[offset, 44], [0, 25], [0, -29], [offset, -48]]);
    for (const side of [-1, 1]) {
      stripe(frame, side * box.w / 2, box.z, .13, box.d);
      stripe(frame, 0, box.z + side * box.d / 2, box.w, .13);
    }
    sign(frame, -3.8, box.z - 1, id === "parking" ? "ที่จอดรถ" : "จุดพักรถ", "road");
  }
  site("cabin", "siam", "ถนนพระรามที่ 1", "rama1", 1, .44, -5.5);
  site("start-stop", "yaowarat", "ถนนเยาวราช", "yaowarat", 1, .32, -1.5);
  neighbourhood("left-turn", "ari", "ซอยย่านอารีย์", "phahonyothin", 2, .35, -52);
  neighbourhood("junction", "rattanakosin", "ซอยบำรุงเมือง", "bamrung", 1, .51, 49);
  layBy("parking", "thonburi", "ช่องจอดริมถนนกรุงธนบุรี", "krungthon", 1, .43, targets.bay);
  site("pace", "ratchada", "ถนนรัชดาภิเษก", "ratchada", 2, .42, -6.7);
  layBy("refuge", "silom", "จุดพักรถริมถนนสีลม", "silom", 0, .52, targets.refuge);
  neighbourhood("right-turn", "sukhumvit", "ซอยย่านอโศก", "asok", 1, .48, -54);
  neighbourhood("zebra", "chatuchak", "ทางเข้าตลาดจตุจักร", "phahonyothin", 3, .53, -75, true);
  return { sites, streets, paint, signs };
}
