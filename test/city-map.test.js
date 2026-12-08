import test from "node:test";
import assert from "node:assert/strict";
import { cityMap, cityProject, roadSegments, cityCanDrive, cityCanWalk, nearestRoad,
  districtAt, findCityRoute } from "../src/city-map.js";

test("Bangkok's geographic layout keeps east/north and spans connected neighbourhoods", () => {
  const siam=cityMap.districts.find(d=>d.id==="siam"),west=cityMap.districts.find(d=>d.id==="thonburi");
  const east=cityMap.districts.find(d=>d.id==="sukhumvit"),north=cityMap.districts.find(d=>d.id==="chatuchak");
  assert.ok(west.x<siam.x&&siam.x<east.x);
  assert.ok(north.z<siam.z&&cityMap.districts.find(d=>d.id==="silom").z>siam.z);
  assert.ok(cityMap.bounds.maxX-cityMap.bounds.minX>3000);
  assert.ok(cityMap.bounds.maxZ-cityMap.bounds.minZ>3000);
  assert.deepEqual(cityProject(100.534,13.746),{x:0,z:0});
});

test("every district starts in a valid driving lane with room to leave either door", () => {
  for(const d of cityMap.districts) {
    assert.ok(cityCanDrive(d.x,d.z,d.yaw),d.id+" spawn is not drivable");
    const co=Math.cos(d.yaw),si=Math.sin(d.yaw);
    for(const side of [-1,1])
      assert.ok(cityCanWalk(d.x+side*co*1.55,d.z+side*si*1.55,.28),d.id+" door is obstructed");
    assert.equal(districtAt(d.x,d.z).id,d.id);
    assert.ok(nearestRoad(d.x,d.z).distance<7);
  }
});

test("road routes to all nine districts are traversable and never cut across the river", () => {
  const from=cityMap.districts.find(d=>d.id==="siam");
  for(const d of cityMap.districts) {
    const route=findCityRoute(from,d.id);
    assert.ok(route.length,d.id+" is disconnected");
    for(let i=1;i<route.length;i++) {
      const a=route[i-1],b=route[i],dx=b.x-a.x,dz=b.z-a.z,length=Math.hypot(dx,dz),yaw=Math.atan2(dx,-dz);
      for(let distance=2;distance<length-2;distance+=3) {
        const x=a.x+dx*distance/length,z=a.z+dz*distance/length;
        assert.ok(cityCanDrive(x,z,yaw),d.id+" route leaves the driveable road at "+x+","+z);
        assert.ok(cityCanWalk(x,z),d.id+" road contains a solid landmark or building");
      }
    }
  }
  assert.deepEqual(findCityRoute(from,"missing-district"),[]);
});

test("the river blocks walking and vehicles, while all three bridges carry both", () => {
  const river=cityMap.river[7];
  assert.equal(cityCanWalk(river.x,river.z),false);
  assert.equal(cityCanDrive(river.x,river.z,0),false);
  for(const id of ["rama8","phutBridge","taksinBridge"]) {
    const segments=roadSegments.filter(s=>s.road.id===id);
    for(const s of segments) {
      const yaw=Math.atan2(s.dx,-s.dz);
      for(let t=.1;t<1;t+=.1) {
        const x=s.ax+s.dx*t,z=s.az+s.dz*t;
        assert.ok(cityCanDrive(x,z,yaw),id+" deck is not connected");
        assert.ok(cityCanWalk(x,z),id+" bridge does not carry walking");
      }
    }
  }
});

test("building interiors and the outer boundary block pedestrians", () => {
  assert.ok(cityMap.buildings.length>1000);
  for(let i=0;i<cityMap.buildings.length;i+=17) {
    const b=cityMap.buildings[i];
    assert.equal(cityCanWalk(b.x,b.z),false,b.id);
    assert.equal(cityCanWalk(b.x,b.z,0),false,b.id+" point collision");
  }
  assert.equal(cityCanWalk(cityMap.bounds.maxX+1,0),false);
  assert.equal(cityCanDrive(0,cityMap.bounds.maxZ+2,0),false);
  assert.equal(cityCanDrive(NaN,0,0),false);
  assert.equal(cityCanWalk(0,Infinity),false);
});

test("geographic trunk roads have no water gaps between their endpoints", () => {
  for(const s of roadSegments.filter(s=>s.road.kind==="main")) {
    const yaw=Math.atan2(s.dx,-s.dz);
    for(let t=.05;t<1;t+=.05)
      assert.ok(cityCanDrive(s.ax+s.dx*t,s.az+s.dz*t,yaw),s.road.name+" at "+t);
  }
});
