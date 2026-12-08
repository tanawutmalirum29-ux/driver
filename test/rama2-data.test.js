import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import collision from "../src/rama2/collision.json" with { type: "json" };
import layout from "../src/rama2/layout.json" with { type: "json" };
import terrain from "../src/rama2/surfaces.json" with { type: "json" };

test("collision snapshot matches the map layout being shipped", () => {
  const bytes=readFileSync(new URL("../src/rama2/layout.json",import.meta.url));
  assert.equal(collision.layoutSha256,createHash("sha256").update(bytes).digest("hex"),
    "Run npm run build:rama2-collision after changing map geometry");
  assert.ok(collision.obstacles.some(o=>o.type==="pier"));
  assert.equal(collision.central.length,3,"Detailed Central replaces the three original block footprints");
});

test("all shipped deck points have valid elevations and ground connections", () => {
  const ids=new Set(layout.roads.map(r=>r.id));
  for(const r of layout.transport.elevatedRoutes) {
    assert.equal(r.points.length,r.heights.length,r.id);
    assert.ok(r.heights.every(y=>Number.isFinite(y)&&y>=0&&y<40),r.id);
    for(const c of r.connections||[])assert.ok(ids.has(c.roadId),r.id+" missing ground approach "+c.roadId);
  }
  assert.ok(terrain.groups.length>5);
  for(const group of terrain.groups)for(const polygon of group.polygons) {
    assert.ok(polygon.outer.length>=3,group.kind);
    assert.ok(polygon.outer.every(p=>p.length===2&&p.every(Number.isFinite)),group.kind);
  }
});
