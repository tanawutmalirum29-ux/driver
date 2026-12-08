import layout from "./rama2/layout.json" with { type: "json" };
import collision from "./rama2/collision.json" with { type: "json" };
import { boundsOf, spatialIndex, projectSegment, polygonHit, buildingFootprint,
  prepareRoute, pointOnRoute } from "./rama2/spatial.js";
import { createNavigation } from "./rama2/navigation.js";

// The supplied v3 map is shared by WebGL, Canvas, collision and navigation.
// Distances are metres. Rotated axes keep Rama II horizontal in the atlas.
export const cityScale = 1;
export function cityProject(lon, lat) {
  const o=layout.origin,e=(lon-o.lon)*o.metersPerLon,s=(o.lat-lat)*o.metersPerLat;
  return {x:o.cos*e-o.sin*s,z:o.sin*e+o.cos*s};
}
export function cityUnproject(x,z) {
  const o=layout.origin,n=o.cos*o.cos+o.sin*o.sin;
  return {lon:o.lon+(o.cos*x+o.sin*z)/n/o.metersPerLon,lat:o.lat-(-o.sin*x+o.cos*z)/n/o.metersPerLat};
}
export const rama2Routes=[...layout.roads,...layout.transport.elevatedRoutes].map(prepareRoute);
const byId=new Map(rama2Routes.map(r=>[r.id,r]));
const roads=rama2Routes.map(r=>({...r,bridge:r.level>0,points:r.points.map(([x,z],i)=>({x,z,y:r.heights[i]}))}));
const roadById=new Map(roads.map(r=>[r.id,r]));
export const roadSegments=rama2Routes.flatMap(r=>r.points.slice(1).map((b,i)=>{
  const a=r.points[i],dx=b[0]-a[0],dz=b[1]-a[1],length=Math.hypot(dx,dz),half=r.width/2;
  return {a,b,ax:a[0],az:a[1],bx:b[0],bz:b[1],dx,dz,length,nx:dz/(length||1),nz:-dx/(length||1),angle:Math.atan2(-dz,dx),
    h0:r.heights[i],h1:r.heights[i+1],width:r.width,road:roadById.get(r.id),route:r,
    aabb:[Math.min(a[0],b[0])-half,Math.min(a[1],b[1])-half,Math.max(a[0],b[0])+half,Math.max(a[1],b[1])+half]};
}).filter(s=>s.length>.001));
const nearRoads=spatialIndex(roadSegments);
const replaced=new Set(collision.central.map(b=>b.name));
const buildingColliders=[...layout.buildings.filter(b=>!replaced.has(b.name)).map(b=>{
  const points=buildingFootprint(b);return {...b,points,height:b.h,aabb:boundsOf(points)};
}),...collision.central];
const nearBuildings=spatialIndex(buildingColliders),nearObstacles=spatialIndex(collision.obstacles);
const water=layout.areas.filter(a=>a.kind==="water").map(a=>({...a,aabb:boundsOf(a.points)})),nearWater=spatialIndex(water);
const bounds={minX:layout.bounds[0],minZ:layout.bounds[1],maxX:layout.bounds[2],maxZ:layout.bounds[3]};
const insideBounds=(x,z,r=0)=>x>bounds.minX+r&&x<bounds.maxX-r&&z>bounds.minZ+r&&z<bounds.maxZ-r;
function nearestByRoute(x,z,radius=0) {
  const found=new Map();
  for(const s of nearRoads(x,z,radius)) {
    const p=projectSegment(x,z,s.a,s.b),old=found.get(s.road.id);
    if(!old||p.distance<old.p.distance-1e-7)found.set(s.road.id,{s,p});
  }
  return [...found.values()];
}
/** Reachable surface only: crossing in plan never jumps to another deck. */
export function citySurface(x,z,currentY=0,options={}) {
  if(![x,z,currentY].every(Number.isFinite))return null;
  const up=options.maxStep??.45,down=options.maxDrop??.6,margin=options.margin??0,surfaces=[];
  for(const {s,p} of nearestByRoute(x,z,Math.abs(margin))) {
    if(p.distance>s.width/2-margin+.015)continue;
    const height=s.h0+(s.h1-s.h0)*p.t;
    if(height>currentY+up||height<currentY-down)continue;
    surfaces.push({height,y:height,routeId:s.road.id,name:s.road.name,kind:s.road.kind,level:s.road.level||0,direction:s.road.direction,offset:p.signed,road:true});
  }
  if(!options.requireRoad&&currentY<=down&&currentY>=-up)surfaces.push({height:0,y:0,routeId:null,kind:"terrain",level:0,road:false});
  surfaces.sort((a,b)=>b.height-a.height||Number(b.road)-Number(a.road));
  return surfaces[0]||null;
}
export const cityGroundHeight=(x,z,currentY=0)=>citySurface(x,z,currentY)?.height??null;
export function cityIsBlocked(x,z,radius=0,y=0,clearance=1.85) {
  if(nearBuildings(x,z,radius).some(b=>y<b.height-.02&&polygonHit(x,z,radius,b.points)))return true;
  if(nearObstacles(x,z,radius).some(o=>y+clearance>o.minY+.03&&y<o.maxY-.03&&projectSegment(x,z,o.a,o.b).distance<o.width/2+radius))return true;
  return nearestByRoute(x,z,radius).some(({s,p})=>{
    if(!(s.road.level>0)||p.distance>s.width/2+radius)return false;
    const top=s.h0+(s.h1-s.h0)*p.t,underside=Math.max(.005,top-(s.route.deckThickness??1.2));
    return top>y+.12&&y+clearance>underside+.03;
  });
}
export function cityCanWalk(x,z,radius=.28,currentY=0) {
  if(![x,z,radius,currentY].every(Number.isFinite)||radius<0||!insideBounds(x,z,radius))return false;
  const s=citySurface(x,z,currentY,{margin:radius});
  if(!s||cityIsBlocked(x,z,radius,s.height,1.75))return false;
  if(!s.road&&nearWater(x,z,radius).some(a=>polygonHit(x,z,radius,a.points)))return false;
  return true;
}
export function cityCanDrive(x,z,yaw,currentY=0) {
  if(![x,z,yaw,currentY].every(Number.isFinite)||!insideBounds(x,z,2.4))return false;
  const center=citySurface(x,z,currentY,{requireRoad:true});if(!center)return false;
  const si=Math.sin(yaw),co=Math.cos(yaw);
  const local=p=>[(p[0]-x)*co+(p[1]-z)*si,(p[0]-x)*si-(p[1]-z)*co];
  const segmentHitsBody=(a,b,pad=0)=>{
    const A=local(a),B=local(b);let low=0,high=1;
    for(const [p,d,h] of [[A[0],B[0]-A[0],.92+pad],[A[1],B[1]-A[1],2.12+pad]]) {
      if(Math.abs(d)<1e-9){if(Math.abs(p)>h)return false;continue;}
      const u=(-h-p)/d,v=(h-p)/d;low=Math.max(low,Math.min(u,v));high=Math.min(high,Math.max(u,v));
      if(low>high)return false;
    }
    return true;
  };
  // One broad-phase lookup for the entire oriented body. A capsule/box test
  // catches even a thin divider between wheel samples without 45 full scans.
  if(nearObstacles(x,z,2.6).some(o=>center.height+1.7>o.minY+.03&&center.height-.16<o.maxY-.03&&
    segmentHitsBody(o.a,o.b,o.width/2+.04)))return false;
  if(nearBuildings(x,z,2.6).some(b=>center.height<b.height-.02&&
    (polygonHit(x,z,0,b.points)||b.points.some((a,i)=>segmentHitsBody(a,b.points[(i+1)%b.points.length],.04)))))return false;
  const candidates=nearRoads(x,z,2.6);
  // Wheel/corner support is checked against the same level at all nine points.
  for(const side of [-.92,0,.92])for(const ahead of [-2.12,0,2.12]) {
    const px=x+co*side+si*ahead,pz=z+si*side-co*ahead;
    const nearest=new Map();
    for(const s of candidates) {
      const p=projectSegment(px,pz,s.a,s.b),old=nearest.get(s.road.id);
      if(!old||p.distance<old.p.distance-1e-7)nearest.set(s.road.id,{s,p});
    }
    let supported=false;
    for(const {s,p} of nearest.values()) {
      if(p.distance>s.width/2+.015)continue;
      const height=s.h0+(s.h1-s.h0)*p.t;
      if(Math.abs(height-center.height)<=.25)supported=true;
      const underside=Math.max(.005,height-(s.route.deckThickness??1.2));
      if(s.road.level>0&&height>center.height+.25&&center.height+1.55>underside+.03)return false;
    }
    if(!supported)return false;
  }
  return true;
}
export function nearestRoad(x,z,currentY=0) {
  if(![x,z,currentY].every(Number.isFinite))return null;
  let best=null,score=Infinity;
  const local=nearRoads(x,z,100),list=local.length?local:roadSegments;
  for(const s of list) {
    const p=projectSegment(x,z,s.a,s.b),y=s.h0+(s.h1-s.h0)*p.t,cost=p.distance+Math.abs(y-currentY)*100;
    if(cost<score){score=cost;best={...p,y,height:y,id:s.road.id,routeId:s.road.id,name:s.road.name,level:s.road.level||0,road:s.road,segment:s};}
  }
  return best;
}
export function rama2PointAt(id,distance,offset=0) {const r=byId.get(id);return r?pointOnRoute(r,distance,offset):null;}
function spawn(id,name,subtitle,roadId,fraction,direction=1) {
  const r=byId.get(roadId),travel=r.direction===-1?-1:direction;
  const twoWay=!r.oneway&&r.direction!==1&&r.direction!==-1,offset=twoWay?-travel*r.width*.25:0;
  for(const delta of [0,6,-6,12,-12,22,-22,36,-36,60,-60]) {
    const p=pointOnRoute(r,r.length*fraction+delta,offset),yaw=Math.atan2(p.dx*travel,-p.dz*travel);
    if(!cityCanDrive(p.x,p.z,yaw,p.y))continue;
    const co=Math.cos(yaw),si=Math.sin(yaw);
    if(![-1,1].every(s=>cityCanWalk(p.x+co*s*1.62,p.z+si*s*1.62,.28,p.y)))continue;
    return {id,name,subtitle,x:p.x,y:p.y,z:p.z,yaw,roadId,kind:r.kind,level:r.level||0,
      isolated:r.kind==="expressway"||(r.kind==="main"&&!layout.transport.mainAccessPoints?.length)};
  }
  throw new Error("No clear Rama II spawn: "+id);
}
const districts=[
  spawn("central-rama2","เซ็นทรัล พระราม 2","ทางเข้าห้าง · ฟาซาดสีเขียวและสวน","local_10_0",.20),
  spawn("bangkhunthian","บางขุนเทียน","ถนนบางขุนเทียนและทางเข้าสะพาน","bkt_north_ground",.74),
  spawn("frontage-west","คู่ขนานฝั่งตะวันตก","ขาเข้า · ผ่านแยกบางขุนเทียนไปเซ็นทรัล","rama2_frontage_north",.12),
  spawn("frontage-east","คู่ขนานหน้าเซ็นทรัล","ขาออก · ร้านค้าและทางเข้าชุมชน","rama2_frontage_south",.76),
  spawn("thakham","ท่าข้าม","ถนนท่าข้ามและซอยชุมชน · แนวจำลอง","local_22_0",.26),
  spawn("samaedam","เทียนทะเล–แสมดำ","ถนนบางขุนเทียนชายทะเลด้านใต้","thianthale_south_ground",.36),
  spawn("flyover","สะพานบางขุนเทียน","สะพานข้ามพระราม 2 · ขับลงสู่ถนนได้","bkt-flyover",.40),
  spawn("rama2-inbound","พระราม 2 ขาเข้า","ทางหลักไปดาวคะนอง · แยกจากคู่ขนาน","rama2_main_in",.55),
  spawn("rama2-outbound","พระราม 2 ขาออก","ทางหลักไปสมุทรสาคร · แยกจากคู่ขนาน","rama2_main_out",.69),
  spawn("expressway","ทางพิเศษชั้นบน","จุดเริ่มขับแยก · ไม่มีทางขึ้นในกรอบแมพ","rama3-expressway",.66),
];
export function districtAt(x,z,y=0) {
  return districts.reduce((best,d)=>(d.x-x)**2+(d.z-z)**2+(d.y-y)**2*1600<(best.x-x)**2+(best.z-z)**2+(best.y-y)**2*1600?d:best,districts[0]);
}
const areas=layout.areas.map(a=>({...a,points:a.points.map(([x,z])=>({x,z}))}));
const parks=layout.areas.filter(a=>a.kind==="park").map(a=>{
  const [x,z,X,Z]=boundsOf(a.points);return {name:a.name,x:(x+X)/2,z:(z+Z)/2,w:X-x,d:Z-z};
});
const buildings=layout.buildings.map((b,i)=>({...b,id:"building-"+i,rotation:-(b.angle||0)*Math.PI/180}));
const landmarks=layout.markers.map((m,i)=>({...m,id:"landmark-"+i,h:layout.buildings.find(b=>b.name===m.name)?.h||8}));
export const cityAnchors=Object.fromEntries(districts.map(d=>[d.id,{x:d.x,z:d.z,y:d.y}]));
export const cityMap={id:"rama2",name:"พระราม 2 · บางขุนเทียน",description:"ผังพระราม 2 รอบเซ็นทรัล · ถนนแยกระดับ",
  bounds,roads,buildings,landmarks,districts,areas,parks,waterAreas:areas.filter(a=>a.kind==="water"),transportObstacles:collision.obstacles,
  river:[],riverWidth:0,scale:1,origin:layout.origin,northYaw:Math.atan2(layout.origin.sin,layout.origin.cos),layout,
  source:"© OpenStreetMap contributors · BMA / EXAT · Imaginary Objects / Central Pattana",attributionUrl:"https://www.openstreetmap.org/copyright"};
let navigation;
export function findCityRoute(from,toOrDistrictId) {
  const to=typeof toOrDistrictId==="string"?districts.find(d=>d.id===toOrDistrictId):toOrDistrictId;
  if(!from||!to)return [];
  navigation??=createNavigation(rama2Routes,layout.transport.groundConnections,{cityCanWalk,cityCanDrive});
  return navigation.find(from,to);
}
