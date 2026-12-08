import test from "node:test";
import assert from "node:assert/strict";
import { cityMap, cityProject, roadSegments, cityCanDrive, cityCanWalk, nearestRoad,
  districtAt, findCityRoute, rama2Routes, rama2PointAt } from "../src/city-map.js";

const near = (actual, expected, tolerance = 0.01) => assert.ok(
  Math.abs(actual - expected) <= tolerance, `${actual} should be within ${tolerance} of ${expected}`);

function assertDrivableRoute(route, label) {
  assert.ok(route.length, label + " has no route");
  for (let i = 1; i < route.length; i++) {
    const a = route[i - 1], b = route[i];
    const dx = b.x - a.x, dz = b.z - a.z, length = Math.hypot(dx, dz), yaw = Math.atan2(dx, -dz);
    assert.ok([a.x, a.z, a.y ?? 0, b.x, b.z, b.y ?? 0].every(Number.isFinite));
    if (length < 0.1) continue;
    assert.ok(Math.abs((b.y ?? 0) - (a.y ?? 0)) / length < 0.14,
      label + " route jumps vertically between crossing road layers");
    // Navigation normally emits points less than 2m apart. Always check the
    // segment midpoint too, rather than skipping all of these short segments.
    const samples = Math.max(1, Math.ceil(length / 3));
    for (let n = 0; n < samples; n++) {
      const t = (n + 0.5) / samples;
      const x = a.x + dx * t, z = a.z + dz * t, y = (a.y ?? 0) + ((b.y ?? 0) - (a.y ?? 0)) * t;
      assert.ok(cityCanDrive(x, z, yaw, y), label + " route is blocked at " + [x, y, z].join(","));
    }
  }
}

test("Rama II replaces the compressed Bangkok grid and keeps the pack's real metre scale", () => {
  assert.equal(cityMap.id, "rama2");
  assert.match(cityMap.name, /Rama|พระราม/i);
  assert.equal(cityMap.scale, 1);
  assert.deepEqual(cityProject(100.438, 13.6622), { x: 0, z: 0 });
  const east = cityProject(100.439, 13.6622), north = cityProject(100.438, 13.6632);
  // Pack coordinates rotate the geographic frame to follow Rama II. North is
  // diagonally upper-right, not the top of an unrotated Bangkok grid.
  assert.ok(east.x > 0 && east.z > 0 && north.x > 0 && north.z < 0);
  near(Math.hypot(east.x, east.z), 108.1, 0.1);
  near(Math.hypot(north.x, north.z), 110.65, 0.1);
  assert.ok(cityMap.bounds.maxX - cityMap.bounds.minX > 3000);
  assert.ok(cityMap.bounds.maxZ - cityMap.bounds.minZ > 2000);
  assert.deepEqual(cityMap.river, [], "A Chao Phraya river must not be drawn over the Rama II pack");
  for (const id of ["central-rama2", "bangkhunthian", "frontage-west", "frontage-east", "thakham", "samaedam", "expressway"])
    assert.ok(cityMap.districts.some(d => d.id === id), "Missing Rama II start: " + id);
  assert.equal(new Set(cityMap.districts.map(d => d.id)).size, cityMap.districts.length);
});

test("every destination starts on its actual road layer with space to leave the vehicle", () => {
  for (const d of cityMap.districts) {
    assert.ok([d.x, d.y, d.z, d.yaw].every(Number.isFinite), d.id + " has an invalid pose");
    assert.ok(cityCanDrive(d.x, d.z, d.yaw, d.y), d.id + " spawn is not drivable");
    const road = nearestRoad(d.x, d.z, d.y);
    assert.ok(road && road.distance < 8, d.id + " must spawn on a road");
    assert.equal(road.level, d.level, d.id + " resolves to the wrong road or bridge level");
    if (d.level > 0) assert.equal(road.id, d.roadId, d.id + " selects a different elevated deck");
    assert.equal(districtAt(d.x, d.z, d.y).id, d.id);
    if (d.id === "expressway") continue;
    const co = Math.cos(d.yaw), si = Math.sin(d.yaw);
    assert.ok([-1, 1].some(side => cityCanWalk(d.x + side * co * 1.55, d.z + side * si * 1.55, 0.28, d.y)),
      d.id + " has no clear door exit on its own road level");
  }
});

test("local destinations are reached through driveable roads instead of lines across buildings", () => {
  const from = cityMap.districts.find(d => d.id === "central-rama2");
  for (const d of cityMap.districts.filter(d => d.kind !== "main" && !d.isolated)) {
    const route = findCityRoute(from, d.id);
    assert.ok(route.length, d.id + " is disconnected from Central Rama II");
    assert.ok(Math.hypot(route[0].x - from.x, route[0].z - from.z) < 12,
      d.id + " route starts far from the player");
    assert.ok(Math.hypot(route.at(-1).x - d.x, route.at(-1).z - d.z) < 12,
      d.id + " route ends far from its destination");
    assertDrivableRoute(route, d.id);
  }
  assert.deepEqual(findCityRoute(from, "missing-district"), []);
  for (const isolated of cityMap.districts.filter(d => d.isolated))
    assert.deepEqual(findCityRoute(from, isolated.id), [],
      "Local navigation cannot invent an expressway access: " + isolated.id);
});

test("the sourced U-turns connect the correct frontage and main-carriageway directions", () => {
  const district = id => cityMap.districts.find(d => d.id === id);
  const central = district("central-rama2");
  const toSouth = findCityRoute(central, "frontage-east");
  assertDrivableRoute(toSouth, "Central to south frontage");
  assert.ok(toSouth.some(p => p.routeId === "thakham-uturn-east"));
  const toMainOut = findCityRoute(central, "rama2-outbound");
  assertDrivableRoute(toMainOut, "Central to outbound main road");
  assert.ok(toMainOut.some(p => p.routeId === "source-uturn-1458285688"),
    "Entry to the outbound main road must use the surveyed main exit");
  const fromMainIn = findCityRoute(district("rama2-inbound"), central);
  assertDrivableRoute(fromMainIn, "Inbound main road to Central");
  for (const id of ["source-uturn-1458285684", "thakham-uturn-east", "central-uturn-west"])
    assert.ok(fromMainIn.some(p => p.routeId === id), "Missing physical U-turn link: " + id);
  assert.deepEqual(findCityRoute(central, "rama2-inbound"), [],
    "The source contains no local entry onto the inbound main carriageway inside this map");
  assert.deepEqual(findCityRoute(central, "expressway"), [],
    "An open U-turn underneath EXAT does not provide access to the upper motorway");
});

test("building interiors and the outer boundary still block pedestrians and vehicles", () => {
  assert.ok(cityMap.buildings.length > 5000, "The supplied neighbourhood buildings must be retained");
  for (let i = 0; i < cityMap.buildings.length; i += 71) {
    const b = cityMap.buildings[i];
    assert.equal(cityCanWalk(b.x, b.z, 0.28, 0), false, b.id ?? b.name);
    assert.equal(cityCanWalk(b.x, b.z, 0, 0), false, (b.id ?? b.name) + " point collision");
  }
  assert.equal(cityCanWalk(cityMap.bounds.maxX + 1, 0), false);
  assert.equal(cityCanDrive(0, cityMap.bounds.maxZ + 2, 0), false);
  assert.equal(cityCanDrive(NaN, 0, 0), false);
  assert.equal(cityCanWalk(0, Infinity), false);
});

test("the two main highway carriageways remain continuous through the local flyover", () => {
  for (const id of ["rama2_main_in", "rama2_main_out"]) {
    const segments = roadSegments.filter(s => s.road.id === id);
    assert.ok(segments.length > 20, id + " must retain the curved source geometry");
    for (const s of segments) {
      if (s.length < 5) continue;
      const x = s.ax + s.dx * 0.5, z = s.az + s.dz * 0.5;
      if (x < cityMap.bounds.minX + 4 || x > cityMap.bounds.maxX - 4) continue;
      const yaw = Math.atan2(s.dx, -s.dz) + (s.road.direction === -1 ? Math.PI : 0);
      assert.ok(cityCanDrive(x, z, yaw, 0), id + " is interrupted at " + x + "," + z);
    }
  }
});

test("navigation respects the opposite one-way directions of the divided highway", () => {
  for (const id of ["rama2_main_in", "rama2_main_out"]) {
    const r = rama2Routes.find(r => r.id === id);
    const low = { ...rama2PointAt(id, r.length * 0.32), roadId: id };
    const high = { ...rama2PointAt(id, r.length * 0.38), roadId: id };
    const [from, to] = r.direction === -1 ? [high, low] : [low, high];
    const route = findCityRoute(from, to);
    assert.ok(route.length >= 2, id + " forward travel must be routable");
    const reverse = findCityRoute(to, from);
    if (reverse.length) {
      assert.ok(reverse.some(p => p.routeId?.includes("uturn")),
        id + " reverse journey must use a physical U-turn");
      assertDrivableRoute(reverse, id + " reverse journey through U-turns");
    }
    for (let i = 1; i < route.length; i++) {
      const a = route[i - 1], b = route[i];
      assert.ok((b.x - a.x) * r.direction > -0.05,
        id + " route reverses along its one-way carriageway");
    }
  }
});
