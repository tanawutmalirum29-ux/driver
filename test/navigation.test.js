import test from "node:test";
import assert from "node:assert/strict";
import { CityNavigation, routeProgress } from "../src/city-navigation.js";
import { cityMap } from "../src/city-map.js";

test("guidance measures the remaining road legs and gives the next turn in travel direction", () => {
  const route = [{x:0,z:0},{x:0,z:-100},{x:70,z:-100},{x:70,z:-140}];
  const first = routeProgress(route,{x:4,z:-35});
  assert.deepEqual(first.path[0],{x:0,z:-35});
  assert.equal(first.remaining,175);
  assert.deepEqual(first.turn,{side:"right",distance:65});
  const second = routeProgress(route,{x:20,z:-99});
  assert.equal(second.remaining,90);
  assert.deepEqual(second.turn,{side:"left",distance:50});
  assert.deepEqual(routeProgress([],route[0]),null);
});

test("a detour rebuilds guidance, and a landmark is reached at its street access", () => {
  const [west, , siam, silom] = cityMap.districts;
  const navigation = new CityNavigation();
  const destination = {x:10000,z:10000,access:siam};
  navigation.select(destination,west);
  assert.ok(navigation.progress.remaining > 100);
  const firstPath = navigation.points;
  navigation.update(silom);
  assert.notEqual(navigation.points, firstPath);
  assert.equal(navigation.arrived,false);
  navigation.update(siam);
  assert.equal(navigation.arrived,true);
  navigation.clear();
  assert.equal(navigation.destination,null);
  assert.equal(navigation.progress,null);
});
