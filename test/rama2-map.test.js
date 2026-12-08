import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { cityGroundHeight, citySurface, cityCanDrive, cityCanWalk, nearestRoad } from "../src/city-map.js";

// Source geometry is the fixture: assertions exercise the game's collision and
// height adapter, not a second copy of its spatial-index implementation.
const source = JSON.parse(readFileSync(new URL("../src/rama2/layout.json", import.meta.url), "utf8"));
const route = id => source.transport.elevatedRoutes.find(r => r.id === id);
const close = (a, b, message, tolerance = 0.08) => assert.ok(Number.isFinite(a) && Math.abs(a - b) < tolerance,
  `${message}: ${a} instead of ${b}`);
function lanePoint(r, index, t, offset = 0) {
  const a = r.points[index], b = r.points[index + 1];
  const dx = b[0] - a[0], dz = b[1] - a[1], length = Math.hypot(dx, dz);
  return { x: a[0] + dx * t - dz / length * offset, z: a[1] + dz * t + dx / length * offset,
    y: (r.heights?.[index] ?? 0) * (1 - t) + (r.heights?.[index + 1] ?? 0) * t,
    yaw: Math.atan2(dx, -dz), dx, dz, length };
}
function cross(a, b, c, d) {
  const vx = b.x - a.x, vz = b.z - a.z, wx = d.x - c.x, wz = d.z - c.z;
  const determinant = vx * wz - vz * wx;
  if (Math.abs(determinant) < 1e-8) return null;
  const t = ((c.x - a.x) * wz - (c.z - a.z) * wx) / determinant;
  const u = ((c.x - a.x) * vz - (c.z - a.z) * vx) / determinant;
  return t >= 0 && t <= 1 && u >= 0 && u <= 1 ?
    { x: a.x + t * vx, z: a.z + t * vz, y: a.y + t * (b.y - a.y) } : null;
}

test("generated terrain and transport collision belong to the same current map", () => {
  const hash = createHash("sha256").update(readFileSync(new URL("../src/rama2/layout.json", import.meta.url))).digest("hex");
  const surfaces = JSON.parse(readFileSync(new URL("../src/rama2/surfaces.json", import.meta.url), "utf8"));
  const collision = JSON.parse(readFileSync(new URL("../src/rama2/collision.json", import.meta.url), "utf8"));
  assert.equal(surfaces.stats.sourceSha256, hash, "Rebuild planar terrain after editing the layout");
  assert.equal(collision.layoutSha256, hash, "Rebuild physical barriers and decks after editing the layout");
  assert.equal(surfaces.stats.invalidPolygons, 0);
  assert.ok(surfaces.stats.coverageErrorM2 < 0.02 && surfaces.stats.overlapAreaM2 < 0.02);
  assert.equal(source.transport.elevatedRoutes.length, 5);
});

test("both sourced U-turns and all their approaches support a full vehicle continuously", () => {
  const ids = [...source.transport.uturnImport.addedGroundRoads,
    ...source.transport.uturnImport.addedElevatedRoutes];
  const roads = [...source.roads, ...source.transport.elevatedRoutes];
  for (const id of ids) {
    const road = roads.find(r => r.id === id);
    assert.ok(road && road.oneway && road.direction === 1, id + " must preserve the source direction");
    if (road.heights) {
      close(Math.max(...road.heights), 5.8, id + " modeled deck height");
      assert.equal(road.heights[0], 0);
      assert.equal(road.heights.at(-1), 0);
    }
    for (let i = 0; i < road.points.length - 1; i++) {
      const length = lanePoint(road, i, 0).length;
      if (length < 0.01) continue;
      const samples = Math.max(1, Math.ceil(length));
      for (let n = 0; n < samples; n++) {
        const p = lanePoint(road, i, (n + 0.5) / samples);
        close(cityGroundHeight(p.x, p.z, p.y), p.y, id + " wheel height");
        assert.ok(cityCanDrive(p.x, p.z, p.yaw, p.y),
          id + " deck, barrier or approach blocks the vehicle at " + JSON.stringify(p));
      }
    }
  }
});

test("the local flyover carries both driving lanes continuously from ground to deck and back", () => {
  const flyover = route("bkt-flyover");
  assert.equal(flyover.lanes, 4);
  assert.equal(flyover.level, 2);
  for (const lane of flyover.laneDirections) {
    let minimum = Infinity, maximum = -Infinity;
    for (let i = 0; i < flyover.points.length - 1; i++) {
      const length = lanePoint(flyover, i, 0).length;
      if (length < 0.1) continue;
      const samples = Math.max(1, Math.ceil(length / 2));
      for (let n = 0; n < samples; n++) {
        const p = lanePoint(flyover, i, (n + 0.5) / samples, lane.offset);
        const yaw = p.yaw + (lane.direction === -1 ? Math.PI : 0);
        close(cityGroundHeight(p.x, p.z, p.y), p.y, "Flyover wheel height");
        assert.ok(cityCanDrive(p.x, p.z, yaw, p.y), "Blocked flyover lane at " + JSON.stringify(p));
        minimum = Math.min(minimum, p.y); maximum = Math.max(maximum, p.y);
      }
    }
    assert.ok(minimum < 0.1 && maximum > 10, "The real map fixture must include ramps and raised deck");
  }
});

test("a shared X/Z crossing resolves independently to highway, local bridge, and upper expressway", () => {
  const flyover = route("bkt-flyover"), highway = source.roads.find(r => r.id === "rama2_main_in");
  let crossing, highwayYaw, bridgeYaw;
  for (let i = 0; i < flyover.points.length - 1 && !crossing; i++) {
    const a = lanePoint(flyover, i, 0, -4.14), b = lanePoint(flyover, i, 1, -4.14);
    if (a.y < 10 || b.y < 10) continue;
    for (let j = 0; j < highway.points.length - 1; j++) {
      const c = lanePoint(highway, j, 0), d = lanePoint(highway, j, 1);
      crossing = cross(a, b, c, d);
      if (crossing) { highwayYaw = c.yaw; bridgeYaw = a.yaw; break; }
    }
  }
  assert.ok(crossing, "The source flyover must really cross the highway");
  const { x, z, y } = crossing;
  close(cityGroundHeight(x, z, 0), 0, "Ground vehicle must stay below the bridge");
  close(cityGroundHeight(x, z, y), y, "Flyover vehicle must stay on its deck");
  assert.ok(cityCanDrive(x, z, highwayYaw, 0));
  assert.ok(cityCanDrive(x, z, bridgeYaw, y));
  assert.equal(nearestRoad(x, z, 0).id, "rama2_main_in");
  assert.equal(nearestRoad(x, z, y).id, "bkt-flyover");
  const upper = cityGroundHeight(x, z, 20.3);
  assert.ok(upper > y + 5, "The upper EXAT deck must remain above the local flyover");
  assert.equal(nearestRoad(x, z, upper).id, "rama3-expressway");
  assert.ok(citySurface(x, z, 0) && citySurface(x, z, y) && citySurface(x, z, upper));
});

test("leaving an elevated deck cannot silently select the ground underneath", () => {
  const flyover = route("bkt-flyover");
  const i = flyover.heights.findIndex((y, i) => y > 11 && flyover.heights[i + 1] > 11);
  assert.ok(i >= 0);
  const outside = lanePoint(flyover, i, 0.5, flyover.width / 2 + 4);
  assert.equal(cityGroundHeight(outside.x, outside.z, outside.y), null,
    "No supported surface exists at the flyover height beyond its rail");
  assert.equal(cityCanDrive(outside.x, outside.z, outside.yaw, outside.y), false);
  assert.equal(cityCanWalk(outside.x, outside.z, 0.28, outside.y), false);
});

test("the central highway barrier blocks crossing between opposite main carriageways", () => {
  const median = source.transport.barriers.find(b => b.id === "main_median");
  assert.ok(median && median.points.length > 2);
  // Several distant locations catch a collision index restricted to one cell.
  for (const fraction of [0.2, 0.5, 0.8]) {
    const i = Math.floor((median.points.length - 1) * fraction);
    const p = lanePoint(median, i, 0.5);
    assert.equal(cityCanWalk(p.x, p.z, 0.28, 0), false, "Median must block a pedestrian");
    assert.equal(cityCanDrive(p.x, p.z, p.yaw, 0), false, "Median must block a vehicle");
  }
});
