import test from "node:test";
import assert from "node:assert/strict";
import { createNavigation } from "../src/rama2/navigation.js";
import { prepareRoute } from "../src/rama2/spatial.js";

const route = (id, points, more = {}) => prepareRoute({ id, name: id, kind: "local", width: 8,
  points, heights: points.map(() => 0), ...more });
const pose = (x, z, yaw, y = 0) => ({ x, y, z, yaw });

test("one-way routes only connect increasing or decreasing distance as specified", () => {
  for (const direction of [1, -1]) {
    const r = route("main", [[0, 0], [100, 0]], { kind: "main", oneway: true, direction, width: 13.4 });
    const nav = createNavigation([r]);
    const a = pose(direction > 0 ? 20 : 80, 0, direction * Math.PI / 2);
    const b = pose(direction > 0 ? 80 : 20, 0, direction * Math.PI / 2);
    const path = nav.find(a, b);
    assert.ok(path.length > 2);
    assert.ok(path.slice(1).every((p, i) => (p.x - path[i].x) * direction > 0));
    assert.deepEqual(nav.find(b, a), []);
  }
});

test("opposing divided road lanes cannot cross the centre barrier or reverse", () => {
  const r = route("expressway", [[0, 0], [100, 0]], { kind: "expressway", level: 3,
    width: 24, direction: "both", heights: [20, 20] });
  const nav = createNavigation([r]);
  const path = nav.find(pose(20, -6, Math.PI / 2, 20), pose(80, -6, Math.PI / 2, 20));
  assert.ok(path.length > 2 && path.every(p => p.z === -6 && p.y === 20));
  assert.deepEqual(nav.find(pose(20, -6, Math.PI / 2, 20), pose(80, 6, -Math.PI / 2, 20)), []);
  assert.deepEqual(nav.find(pose(80, -6, Math.PI / 2, 20), pose(20, -6, Math.PI / 2, 20)), []);
  assert.ok(nav.find(pose(80, 6, -Math.PI / 2, 20), pose(20, 6, -Math.PI / 2, 20)).length > 2);
});

test("ground local intersections connect with a curved turn, but crossing decks do not", () => {
  const east = route("east", [[0, 0], [100, 0]]), north = route("north", [[50, -50], [50, 50]]);
  const nav = createNavigation([east, north]);
  const path = nav.find(pose(10, -2, Math.PI / 2), pose(48, -40, 0));
  assert.ok(path.length > 3);
  assert.equal(path[0].routeId, "east");
  assert.equal(path.at(-1).routeId, "north");
  assert.ok(path.some(p => p.x > 40 && p.x < 48 && p.z < -2 && p.z > -8));
  const flyover = route("flyover", [[50, -50], [50, 50]], { level: 2, kind: "flyover",
    width: 16, heights: [10, 10], direction: "both" });
  const separated = createNavigation([east, flyover]);
  assert.deepEqual(separated.find(pose(10, -2, Math.PI / 2), pose(54, 40, Math.PI, 10)), []);
});

test("explicit ramp links preserve lane direction and the ramp's actual height", () => {
  const ground = route("ground", [[0, -100], [0, 0]], { width: 20 });
  const ramp = route("ramp", [[0, 0], [0, 100]], { width: 16, kind: "flyover",
    level: 2, direction: "both", heights: [0, 6] });
  const links = [{ fromRoad: "ground", toRoad: "ramp", at: [0, 0, 0], kind: "ramp_to_ground" }];
  const nav = createNavigation([ground, ramp], links);
  const path = nav.find(pose(5, -40, Math.PI), pose(4, 80, Math.PI, 4.8));
  assert.ok(path.length > 2);
  assert.ok(path.every(p => p.x > 0));
  assert.ok(path.every(p => Math.abs(p.y - Math.max(0, p.z * 0.06)) < 1e-8));
  assert.ok(path.slice(1).every((p, i) => p.z >= path[i].z));
});

test("an impassable street returns no route instead of a straight-line fallback", () => {
  const r = route("blocked", [[0, 0], [100, 0]], { direction: 1, oneway: true });
  const nav = createNavigation([r], [], { cityCanWalk: () => true,
    cityCanDrive: x => x < 48 || x > 52 });
  assert.deepEqual(nav.find(pose(20, 0, Math.PI / 2), pose(80, 0, Math.PI / 2)), []);
});

test("geometric main/frontage crossings never fabricate a road access", () => {
  const main = route("main", [[0, 0], [100, 0]], { kind: "main", oneway: true, direction: 1 });
  const local = route("local", [[50, -50], [50, 50]]);
  const nav = createNavigation([main, local]);
  assert.deepEqual(nav.find(pose(20, 0, Math.PI / 2), pose(52, 40, Math.PI)), []);
});

test("rerouting uses the moving car's coordinates instead of its inherited spawn road", () => {
  const east = route("east", [[0, 0], [100, 0]]), south = route("south", [[50, -50], [50, 50]]);
  const nav = createNavigation([east, south]);
  const car = { ...pose(52, 20, Math.PI), roadId: "east" };
  const path = nav.find(car, { ...pose(52, 40, Math.PI), roadId: "south" });
  assert.ok(path.length > 2);
  assert.ok(path.every(p => p.routeId === "south"));
});
