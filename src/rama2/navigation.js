import { clamp, pointOnRoute, projectSegment, spatialIndex } from "./spatial.js";

const distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z, (a.y || 0) - (b.y || 0));
const travelDirections = route => route.direction === -1 ? [-1] :
  route.oneway || route.direction === 1 ? [1] : [1, -1];
const divided = route => route.kind === "flyover" || route.kind === "expressway";
const ordinaryGround = route => !(route.level > 0) && !["main", "frontage", "expressway"].includes(route.kind);
const yawOf = (a, b) => Math.atan2(b.x - a.x, a.z - b.z);

class MinHeap {
  values = [];
  push(item) {
    let i = this.values.length;
    this.values.push(item);
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if (this.values[parent][0] <= item[0]) break;
      this.values[i] = this.values[parent];
      i = parent;
    }
    this.values[i] = item;
  }
  pop() {
    const first = this.values[0], last = this.values.pop();
    if (this.values.length) {
      let i = 0;
      while (i * 2 + 1 < this.values.length) {
        let child = i * 2 + 1;
        if (child + 1 < this.values.length && this.values[child + 1][0] < this.values[child][0]) child++;
        if (last[0] <= this.values[child][0]) break;
        this.values[i] = this.values[child];
        i = child;
      }
      this.values[i] = last;
    }
    return first;
  }
}

/** A directed road graph. Overlapping decks are never an implicit junction. */
export function createNavigation(routes, connections = [], { cityCanWalk, cityCanDrive } = {}) {
  const canWalk = cityCanWalk || (() => true), canDrive = cityCanDrive || (() => true);
  const byId = new Map(routes.map(route => [route.id, route]));
  const segments = routes.flatMap(route => route.points.slice(1).map((b, i) => {
    const a = route.points[i], length = route.ds[i + 1] - route.ds[i];
    return { route, a, b, i, start: route.ds[i], length,
      aabb: [Math.min(a[0], b[0]) - 0.3, Math.min(a[1], b[1]) - 0.3,
        Math.max(a[0], b[0]) + 0.3, Math.max(a[1], b[1]) + 0.3] };
  }).filter(segment => segment.length > 0.001));
  const nearby = spatialIndex(segments, 80), junctions = new Map();
  function projection(route, x, z) {
    let best;
    for (let i = 1; i < route.points.length; i++) {
      const q = projectSegment(x, z, route.points[i - 1], route.points[i]);
      if (!best || q.distance < best.distance) best = { ...q,
        s: route.ds[i - 1] + (route.ds[i] - route.ds[i - 1]) * q.t };
    }
    return best;
  }
  function junction(a, sa, b, sb) {
    if (!a || !b || a === b) return;
    const pa = pointOnRoute(a, sa), pb = pointOnRoute(b, sb);
    if (Math.abs(pa.y - pb.y) > 0.3 || distance(pa, pb) > 1.2) return;
    const reverse = a.id > b.id;
    const key = reverse ? `${b.id}:${sb.toFixed(1)}|${a.id}:${sa.toFixed(1)}` :
      `${a.id}:${sa.toFixed(1)}|${b.id}:${sb.toFixed(1)}`;
    junctions.set(key, { a, sa, b, sb });
  }
  for (const connection of connections) {
    const a = byId.get(connection.fromRoad), b = byId.get(connection.toRoad), at = connection.at;
    if (!a || !b || !at) continue;
    const pa = projection(a, at[0], at[2]), pb = projection(b, at[0], at[2]);
    if (pa && pb && pa.distance < 1.2 && pb.distance < 1.2) junction(a, pa.s, b, pb.s);
  }
  // Only local roads may form an inferred at-grade crossing. Spatial buckets
  // bound the work; main carriageways and frontage links use the source data.
  for (let index = 0; index < segments.length; index++) segments[index].index = index;
  for (const a of segments) {
    if (!ordinaryGround(a.route)) continue;
    const ax = a.b[0] - a.a[0], az = a.b[1] - a.a[1];
    for (const b of nearby((a.a[0] + a.b[0]) / 2, (a.a[1] + a.b[1]) / 2, a.length / 2 + 0.3)) {
      if (b.index <= a.index || b.route === a.route || !ordinaryGround(b.route)) continue;
      if (a.aabb[2] < b.aabb[0] || b.aabb[2] < a.aabb[0] || a.aabb[3] < b.aabb[1] || b.aabb[3] < a.aabb[1]) continue;
      const bx = b.b[0] - b.a[0], bz = b.b[1] - b.a[1], cross = ax * bz - az * bx;
      const qx = b.a[0] - a.a[0], qz = b.a[1] - a.a[1];
      if (Math.abs(cross) > 1e-7) {
        const t = (qx * bz - qz * bx) / cross, u = (qx * az - qz * ax) / cross;
        if (t >= -1e-6 && t <= 1 + 1e-6 && u >= -1e-6 && u <= 1 + 1e-6)
          junction(a.route, a.start + clamp(t, 0, 1) * a.length, b.route, b.start + clamp(u, 0, 1) * b.length);
      }
      // Collinear joins and surveyed endpoints rounded to millimetres.
      for (const [source, target] of [[a, b], [b, a]]) for (const [p, t] of [[source.a, 0], [source.b, 1]]) {
        const q = projectSegment(p[0], p[1], target.a, target.b);
        if (q.distance <= 0.18) junction(source.route, source.start + t * source.length,
          target.route, target.start + q.t * target.length);
      }
    }
  }

  const tracks = [], tracksByRoute = new Map(), nodes = [];
  for (const route of routes) {
    const dirs = travelDirections(route);
    const list = dirs.map(direction => {
      // Separate left-driving lanes keep both directions away from a median.
      const offset = dirs.length === 2 ? -direction * route.width * 0.25 : 0;
      const track = { route, direction, offset, cuts: new Set(route.ds), nodes: [], id: tracks.length };
      tracks.push(track);
      return track;
    });
    tracksByRoute.set(route.id, list);
  }
  const lanePoint = (track, s) => {
    const p = pointOnRoute(track.route, s, track.offset);
    return { x: p.x, y: p.y, z: p.z, routeId: track.route.id, name: track.route.name,
      level: track.route.level || 0, direction: track.direction,
      yaw: Math.atan2(p.dx * track.direction, -p.dz * track.direction) };
  };
  const turns = [];
  for (const { a, sa, b, sb } of junctions.values()) for (const [source, s, target, t] of [[a, sa, b, sb], [b, sb, a, sa]]) {
    for (const from of tracksByRoute.get(source.id)) for (const to of tracksByRoute.get(target.id)) {
      const approach = from.direction > 0 ? s : source.length - s;
      const departure = to.direction > 0 ? target.length - t : t;
      if (approach < 0.3 || departure < 0.3) continue;
      const span = Math.max(4, Math.min(12, source.width * 0.8, target.width * 0.8));
      const start = s - from.direction * Math.min(span, approach), end = t + to.direction * Math.min(span, departure);
      from.cuts.add(start); to.cuts.add(end);
      turns.push({ from, to, start, end });
    }
  }
  const addEdge = (from, to, edge) => { nodes[from].edges.push({ from, to, ...edge }); };
  const keyAt = s => s.toFixed(6);
  for (const track of tracks) {
    track.lookup = new Map();
    const cuts = [...track.cuts].sort((a, b) => a - b).filter((s, i, all) => !i || s - all[i - 1] > 1e-5);
    for (const s of cuts) {
      const id = nodes.length;
      nodes.push({ id, track, s, point: lanePoint(track, s), edges: [] });
      track.nodes.push(id); track.lookup.set(keyAt(s), id);
    }
    for (let i = 1; i < track.nodes.length; i++) {
      const low = track.nodes[i - 1], high = track.nodes[i], from = track.direction > 0 ? low : high, to = from === low ? high : low;
      addEdge(from, to, { type: "road", track, start: nodes[from].s, end: nodes[to].s,
        cost: Math.abs(nodes[to].s - nodes[from].s) });
    }
  }
  for (const turn of turns) {
    const from = turn.from.lookup.get(keyAt(turn.start)), to = turn.to.lookup.get(keyAt(turn.end));
    if (from === undefined || to === undefined) continue;
    const a = nodes[from].point, b = nodes[to].point;
    addEdge(from, to, { type: "turn", a, b, cost: distance(a, b) + 2, routeId: b.routeId });
  }

  function edgePath(edge) {
    if (edge.path) return edge.path;
    const path = [];
    if (edge.type === "road") {
      const n = Math.max(1, Math.ceil(Math.abs(edge.end - edge.start) / 2));
      for (let i = 0; i <= n; i++) path.push(lanePoint(edge.track, edge.start + (edge.end - edge.start) * i / n));
    } else {
      const { a, b } = edge, span = distance(a, b), handle = Math.max(0.5, Math.min(14, span * 0.52));
      const p = { x: a.x + Math.sin(a.yaw) * handle, z: a.z - Math.cos(a.yaw) * handle };
      const q = { x: b.x - Math.sin(b.yaw) * handle, z: b.z + Math.cos(b.yaw) * handle };
      const n = Math.max(3, Math.ceil((span + handle) / 0.8));
      for (let i = 0; i <= n; i++) {
        const t = i / n, u = 1 - t;
        path.push({ x: u*u*u*a.x + 3*u*u*t*p.x + 3*u*t*t*q.x + t*t*t*b.x,
          z: u*u*u*a.z + 3*u*u*t*p.z + 3*u*t*t*q.z + t*t*t*b.z,
          y: a.y + (b.y - a.y) * t, routeId: t < 0.5 ? a.routeId : b.routeId,
          name: t < 0.5 ? a.name : b.name, level: t < 0.5 ? a.level : b.level });
      }
      if (Math.abs(a.y - b.y) > 0.001) for (const p of path) {
        const surfaces = [a.routeId, b.routeId].map(id => byId.get(id)).flatMap(route => {
          const q = projection(route, p.x, p.z);
          return q.distance <= route.width / 2 + 0.02 ? [pointOnRoute(route, q.s).y] : [];
        });
        if (surfaces.length) p.y = Math.max(...surfaces);
      }
      path.forEach((p, i) => { p.yaw = i === 0 ? a.yaw : i === n ? b.yaw : yawOf(path[i - 1], path[i + 1]); });
    }
    edge.path = path;
    return path;
  }
  function clearEdge(edge) {
    if (edge.clear !== undefined) return edge.clear;
    const path = edgePath(edge);
    edge.clear = path.every(p => canWalk(p.x, p.z, 0.12, p.y) && canDrive(p.x, p.z, p.yaw, p.y));
    return edge.clear;
  }
  function snap(pose, destination = false) {
    if (![pose?.x, pose?.z, pose?.y ?? 0].every(Number.isFinite)) return null;
    const y = pose.y || 0, candidates = nearby(pose.x, pose.z, 45), seen = new Map();
    for (const segment of candidates) {
      const q = projectSegment(pose.x, pose.z, segment.a, segment.b), r = segment.route;
      const h = r.heights[segment.i] + (r.heights[segment.i + 1] - r.heights[segment.i]) * q.t;
      if (Math.abs(h - y) > 0.7 || q.distance > r.width / 2 + 0.6) continue;
      const old = seen.get(r.id);
      if (!old || q.distance < old.distance) seen.set(r.id, { ...q, route: r, s: segment.start + q.t * segment.length });
    }
    let best = null, score = Infinity;
    for (const candidate of seen.values()) for (const track of tracksByRoute.get(candidate.route.id)) {
      if (divided(track.route) && candidate.signed * track.offset < -0.2) continue;
      // A Vehicle initially inherits its spawn's roadId; its live coordinates
      // determine the source road after it drives through an intersection.
      if (destination && pose.roadId && byId.has(pose.roadId) && pose.roadId !== track.route.id) continue;
      const point = lanePoint(track, candidate.s);
      if (!canWalk(point.x, point.z, 0.12, point.y) || !canDrive(point.x, point.z, point.yaw, point.y)) continue;
      const headingPenalty = Number.isFinite(pose.yaw) ? (1 - Math.cos(point.yaw - pose.yaw)) * 4 : 0;
      const cost = distance(pose, point) + headingPenalty;
      if (cost < score) { score = cost; best = { track, s: candidate.s, point }; }
    }
    return best;
  }
  function find(fromPose, toPose) {
    const from = snap(fromPose), to = snap(toPose, true);
    if (!from || !to) return [];
    const count = nodes.length, start = count, finish = count + 1, extra = new Map();
    const attach = (id, edge) => { if (!extra.has(id)) extra.set(id, []); extra.get(id).push(edge); };
    const roadEdge = (track, a, b, from, to) => ({ type: "road", track, start: a, end: b, from, to, cost: Math.abs(a - b) });
    const ahead = from.track.nodes.filter(id => (nodes[id].s - from.s) * from.track.direction >= -1e-6);
    const after = from.track.direction > 0 ? ahead[0] : ahead.at(-1);
    if (after !== undefined) attach(start, roadEdge(from.track, from.s, nodes[after].s, start, after));
    const behind = to.track.nodes.filter(id => (to.s - nodes[id].s) * to.track.direction >= -1e-6);
    const before = to.track.direction > 0 ? behind.at(-1) : behind[0];
    if (before !== undefined) attach(before, roadEdge(to.track, nodes[before].s, to.s, before, finish));
    if (from.track === to.track && (to.s - from.s) * from.track.direction >= -1e-6)
      attach(start, roadEdge(from.track, from.s, to.s, start, finish));
    const scores = new Float64Array(count + 2).fill(Infinity), previous = new Array(count + 2), heap = new MinHeap();
    scores[start] = 0; heap.push([0, start]);
    while (heap.values.length) {
      const [cost, current] = heap.pop();
      if (cost > scores[current]) continue;
      if (current === finish) break;
      for (const edge of [...(nodes[current]?.edges || []), ...(extra.get(current) || [])]) {
        const nextCost = cost + edge.cost;
        if (nextCost >= scores[edge.to] || !clearEdge(edge)) continue;
        scores[edge.to] = nextCost; previous[edge.to] = edge; heap.push([nextCost, edge.to]);
      }
    }
    if (!Number.isFinite(scores[finish])) return [];
    const edges = [];
    for (let id = finish; id !== start;) {
      const edge = previous[id];
      if (!edge) return [];
      edges.push(edge); id = edge.from;
    }
    const result = [];
    for (const edge of edges.reverse()) for (const point of edgePath(edge)) {
      if (!result.length || distance(result.at(-1), point) > 0.02) result.push({ ...point });
    }
    return result;
  }
  return { find };
}
