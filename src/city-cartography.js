import { cityMap } from "./city-map.js";

export const mapColors = {
  ground: "#182a30", park: "#335a49", water: "#30788a", soi: "#485b5e",
  main: "#8c9c98", bridge: "#e5c691", rail: "#92cbbd", route: "#6ce6c2",
  player: "#ffad79", lesson: "#f7b16e", landmark: "#afbfdf",
};

// The cockpit and HUD share one north-up raster. Drawing hundreds of road
// paths for each mirror or steering movement is especially expensive on phones.
export function footprint(b) {
  const cos = Math.cos(b.rotation), sin = Math.sin(b.rotation);
  return [[-1,-1],[1,-1],[1,1],[-1,1]].map(([sx,sz]) => {
    const x=sx*b.w/2, z=sz*b.d/2;
    return {x:b.x+x*cos+z*sin, z:b.z-x*sin+z*cos};
  });
}
let base;
export function drawCityBase(ctx) {
  const { minX, minZ, maxX, maxZ } = cityMap.bounds;
  const width = maxX - minX, height = maxZ - minZ;
  if (!base) {
    base = document.createElement("canvas");
    base.width = Math.ceil(width / 2);
    base.height = Math.ceil(height / 2);
    const c = base.getContext("2d");
    c.scale(base.width / width, base.height / height);
    c.translate(-minX, -minZ);
    c.fillStyle = mapColors.ground;
    c.fillRect(minX, minZ, width, height);
    c.fillStyle = "#2b4145";
    c.beginPath();
    for (const b of cityMap.buildings) {
      footprint(b).forEach((p,i) => i ? c.lineTo(p.x,p.z) : c.moveTo(p.x,p.z));
      c.closePath();
    }
    c.fill();
    c.fillStyle = mapColors.park;
    for (const p of cityMap.parks) c.fillRect(p.x-p.w/2,p.z-p.d/2,p.w,p.d);
    c.lineCap = c.lineJoin = "round";
    function stroke(points, color, weight) {
      c.beginPath();
      points.forEach((p,i) => i ? c.lineTo(p.x,p.z) : c.moveTo(p.x,p.z));
      c.strokeStyle = color; c.lineWidth = weight; c.stroke();
    }
    stroke(cityMap.river, mapColors.water, cityMap.riverWidth);
    for (const kind of ["soi", "main"]) {
      for (const r of cityMap.roads.filter(r => r.kind === kind))
        stroke(r.points, r.bridge ? mapColors.bridge : mapColors[kind], r.width);
    }
    c.setLineDash([5, 7]);
    for (const r of cityMap.roads.filter(r => r.rail)) stroke(r.points, mapColors.rail, 2.5);
  }
  ctx.drawImage(base, minX, minZ, width, height);
}
