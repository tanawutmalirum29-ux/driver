export const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));
export function boundsOf(points) {
  const xs = points.map(p => p[0]), zs = points.map(p => p[1]);
  return [Math.min(...xs), Math.min(...zs), Math.max(...xs), Math.max(...zs)];
}
export function spatialIndex(items, cell = 64) {
  const grid = new Map();
  for (const item of items) {
    const [x, z, X, Z] = item.aabb;
    for (let i = Math.floor(x / cell); i <= Math.floor(X / cell); i++) {
      for (let j = Math.floor(z / cell); j <= Math.floor(Z / cell); j++) {
        const key = i + "," + j;
        if (!grid.has(key)) grid.set(key, []);
        grid.get(key).push(item);
      }
    }
  }
  return (x, z, radius = 0) => {
    if (!Number.isFinite(x) || !Number.isFinite(z) || !Number.isFinite(radius) || radius < 0) return [];
    const found = new Set();
    for (let i = Math.floor((x - radius) / cell); i <= Math.floor((x + radius) / cell); i++) {
      for (let j = Math.floor((z - radius) / cell); j <= Math.floor((z + radius) / cell); j++) {
        for (const item of grid.get(i + "," + j) || []) found.add(item);
      }
    }
    return [...found];
  };
}
export function projectSegment(x, z, a, b) {
  const dx = b[0] - a[0], dz = b[1] - a[1], length = Math.hypot(dx, dz) || 1;
  const t = clamp(((x - a[0]) * dx + (z - a[1]) * dz) / (length * length), 0, 1);
  const px = a[0] + dx * t, pz = a[1] + dz * t;
  return { x: px, z: pz, t, distance: Math.hypot(x - px, z - pz),
    signed: (x - px) * (-dz / length) + (z - pz) * (dx / length) };
}
export function insidePolygon(x, z, points) {
  let inside = false;
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const a = points[i], b = points[j];
    if ((a[1] > z) !== (b[1] > z) && x < (b[0] - a[0]) * (z - a[1]) / (b[1] - a[1]) + a[0]) inside = !inside;
  }
  return inside;
}
export function polygonHit(x, z, radius, points) {
  return insidePolygon(x, z, points) || (radius > 0 && points.some((a, i) =>
    projectSegment(x, z, a, points[(i + 1) % points.length]).distance <= radius));
}
export function buildingFootprint(b) {
  if (b.points) return b.points;
  const angle = (b.angle || 0) * Math.PI / 180, co = Math.cos(angle), si = Math.sin(angle);
  return [[-1,-1],[1,-1],[1,1],[-1,1]].map(([x,z]) =>
    [b.x + co * x * b.w / 2 - si * z * b.d / 2, b.z + si * x * b.w / 2 + co * z * b.d / 2]);
}
export function prepareRoute(r) {
  const heights = r.heights || r.points.map(() => 0), ds = [0], normals = [];
  for (let i = 1; i < r.points.length; i++) ds.push(ds.at(-1) + Math.hypot(r.points[i][0] - r.points[i-1][0], r.points[i][1] - r.points[i-1][1]));
  for (let i = 0; i < r.points.length; i++) {
    const a = r.points[Math.max(0, i-1)], b = r.points[Math.min(r.points.length-1, i+1)];
    const d = Math.hypot(b[0]-a[0], b[1]-a[1]) || 1;
    normals.push([-(b[1]-a[1])/d, (b[0]-a[0])/d]);
  }
  return { ...r, heights, ds, normals, length: ds.at(-1) };
}
export function pointOnRoute(r, distance, offset = 0) {
  const d = clamp(distance, 0, r.length);
  let i = 1;
  while (i < r.ds.length - 1 && r.ds[i] < d) i++;
  const a = r.points[i-1], b = r.points[i], t = (d-r.ds[i-1])/(r.ds[i]-r.ds[i-1] || 1);
  let nx = r.normals[i-1][0]*(1-t)+r.normals[i][0]*t;
  let nz = r.normals[i-1][1]*(1-t)+r.normals[i][1]*t;
  const norm = Math.hypot(nx,nz) || 1; nx /= norm; nz /= norm;
  return { x:a[0]+(b[0]-a[0])*t+nx*offset, z:a[1]+(b[1]-a[1])*t+nz*offset,
    y:r.heights[i-1]+(r.heights[i]-r.heights[i-1])*t, nx,nz,dx:nz,dz:-nx };
}
