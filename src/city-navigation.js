import { findCityRoute } from "./city-map.js";

const gap = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

// Project onto the route so the distance and upcoming turn continue to update
// between junctions. Rebuild the graph path only when the player leaves it.
export function routeProgress(points, position) {
  if (!points.length) return null;
  if (points.length === 1) return { path: points, offset: gap(position, points[0]), remaining: 0, turn: null };
  let offset = Infinity, index = 0, projection;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1], b = points[i], dx = b.x - a.x, dz = b.z - a.z;
    const t = Math.max(0, Math.min(1, ((position.x - a.x) * dx + (position.z - a.z) * dz) / (dx * dx + dz * dz || 1)));
    const p = { x: a.x + dx * t, z: a.z + dz * t };
    const distance = gap(position, p);
    if (distance < offset) { offset = distance; index = i; projection = p; }
  }
  const path = [projection, ...points.slice(index)];
  let remaining = gap(projection, points[index]), turn = null;
  for (let i = index; i + 1 < points.length; i++) {
    const a = points[i - 1], b = points[i], c = points[i + 1];
    const angle = Math.atan2(c.x - b.x, b.z - c.z) - Math.atan2(b.x - a.x, a.z - b.z);
    const delta = Math.atan2(Math.sin(angle), Math.cos(angle));
    if (!turn && Math.abs(delta) >= Math.PI / 5)
      turn = { side: delta > 0 ? "right" : "left", distance: remaining };
    remaining += gap(b, c);
  }
  return { path, offset, remaining, turn };
}

export class CityNavigation {
  constructor() { this.clear(); }
  clear() {
    this.destination = null;
    this.points = [];
    this.progress = null;
    this.lastSearch = null;
    this.position = null;
    this.arrived = false;
  }
  select(destination, position) {
    this.clear();
    this.destination = destination;
    this.update(position);
  }
  update(position) {
    if (!this.destination) return;
    if (this.position && gap(this.position, position) < .3) {
      this.position.yaw = position.yaw;
      return;
    }
    const end = this.destination.access || this.destination;
    this.position = { x: position.x, z: position.z, yaw: position.yaw };
    this.progress = routeProgress(this.points, position);
    if (!this.lastSearch || ((!this.progress || this.progress.offset > 16) && gap(this.lastSearch, position) > 8)) {
      this.points = findCityRoute(position, end);
      this.progress = routeProgress(this.points, position);
      this.lastSearch = this.position;
    }
    this.arrived = Boolean(this.progress && this.progress.remaining < 14 && gap(position, end) < 16);
  }
}

export function distanceText(metres) {
  return metres < 1000 ? Math.round(metres) + " ม." : (metres / 1000).toFixed(1) + " กม.";
}

export function directionText(navigation) {
  if (navigation.arrived) return "ถึงจุดหมายแล้ว";
  const p = navigation.progress;
  if (!p) return "ยังหาเส้นทางถนนไม่ได้";
  if (p.offset > 18) return "กลับเข้าสู่ถนนเพื่อไปต่อ";
  const [here, next] = p.path;
  if (next && gap(here,next) > 4 && Number.isFinite(navigation.position.yaw)) {
    const heading = Math.atan2(next.x-here.x,here.z-next.z);
    if (Math.cos(heading-navigation.position.yaw) < -.7) return "เส้นทางอยู่ด้านหลัง";
  }
  if (p.turn && p.turn.distance < 150)
    return (p.turn.side === "left" ? "เลี้ยวซ้าย" : "เลี้ยวขวา") + "ใน " + distanceText(p.turn.distance);
  return "ตรงไปตามเส้นทาง";
}
