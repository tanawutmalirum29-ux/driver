import { cityDetails } from "./city-details.js";
import { buildCitySites } from "./city-sites.js";

// A playable geographic sketch of central Bangkok. Main-road anchors retain
// their relative compass positions; distance is compressed 1:4, lane widths are
// intentionally full size. See docs/bangkok-map.md for scope and references.
const ORIGIN = { lon: 100.534, lat: 13.746 };
export const cityScale = 0.25;
export function cityProject(lon, lat) {
  return { x: (lon - ORIGIN.lon) * 111320 * Math.cos(ORIGIN.lat * Math.PI / 180) * cityScale,
    z: (ORIGIN.lat - lat) * 111320 * cityScale };
}
const anchorCoordinates = {
  palace: [100.492,13.751], royalNorth: [100.492,13.759], democracy: [100.501,13.756],
  phanfa: [100.506,13.756], lanluang: [100.515,13.755], mahanak: [100.515,13.749],
  yotse: [100.516,13.745], national: [100.530,13.746], siam: [100.534,13.746],
  ratchaprasong: [100.540,13.744], ploenchit: [100.548,13.743], nana: [100.555,13.741],
  asok: [100.560,13.737], phromphong: [100.570,13.730], thonglo: [100.578,13.724],
  ekkamai: [100.585,13.719], phrakhanong: [100.592,13.715], onnut: [100.601,13.705],
  samyot: [100.502,13.747], yaowarat: [100.509,13.740], hualamphong: [100.517,13.738],
  charoenNorth: [100.498,13.743], talatnoi: [100.510,13.735], siphraya: [100.515,13.730],
  bangrak: [100.516,13.725], saphantaksin: [100.514,13.718], charoenSouth: [100.509,13.704],
  samyan: [100.529,13.733], saladaeng: [100.537,13.730], lumphini: [100.546,13.724],
  khlongtoei: [100.558,13.720], rama4east: [100.574,13.711], queenSirikit: [100.561,13.729],
  chongnonsi: [100.529,13.723], surasak: [100.522,13.720], sathonEast: [100.539,13.727],
  ratchathewi: [100.532,13.751], phayathai: [100.534,13.756], victory: [100.537,13.765],
  sanampao: [100.542,13.772], ari: [100.544,13.779], saphankhwai: [100.547,13.794],
  mochit: [100.553,13.802], latphrao: [100.559,13.817],
  pratunam: [100.540,13.752], makkasan: [100.553,13.751], phetAsok: [100.563,13.748],
  thongPhet: [100.581,13.742], phetEast: [100.593,13.740],
  rama9west: [100.553,13.762], rama9: [100.565,13.758], cultural: [100.570,13.769],
  huaykhwang: [100.573,13.778], sutthisan: [100.576,13.790], ratchadaLat: [100.579,13.806],
  dusit: [100.514,13.769], ratchawithi: [100.515,13.776],
  rama8east: [100.499,13.769], rama8west: [100.484,13.773], borom: [100.478,13.775],
  arunNorth: [100.480,13.761], arun: [100.482,13.747], itsaraphap: [100.483,13.738],
  phutEast: [100.501,13.742], phutWest: [100.491,13.732], wongwian: [100.494,13.725],
  wongBts: [100.494,13.720], krungthon: [100.504,13.720], charoennakhon: [100.503,13.727],
  phetkasem: [100.475,13.722], phoNimit: [100.485,13.718],
};
export const cityAnchors = Object.fromEntries(Object.entries(anchorCoordinates).map(([k,p]) => [k,cityProject(...p)]));
const point = p => typeof p === "string" ? { ...cityAnchors[p] } : cityProject(...p);
const roads = [];
function road(id, name, width, list, more = {}) {
  const result = { id, name, width, kind: "main", points: list.map(point), ...more };
  roads.push(result);
  return result;
}
road("rama1", "ถนนพระรามที่ 1", 24, ["yotse", "national", "siam", "ratchaprasong"], { rail: true });
road("ploenchit", "ถนนเพลินจิต", 24, ["ratchaprasong", "ploenchit", "nana"], { rail: true });
road("sukhumvit", "ถนนสุขุมวิท", 26, ["nana", "asok", "phromphong", "thonglo", "ekkamai", "phrakhanong", "onnut"], { rail: true });
road("phayathai", "ถนนพญาไท", 22, ["samyan", "national", "ratchathewi", "phayathai", "victory"], { rail: true });
road("phahonyothin", "ถนนพหลโยธิน", 24, ["victory", "sanampao", "ari", "saphankhwai", "mochit", "latphrao"], { rail: true });
road("phetchaburi", "ถนนเพชรบุรี", 24, ["lanluang", "ratchathewi", "pratunam", "makkasan", "phetAsok", "thongPhet", "phetEast"]);
road("ratchadamri", "ถนนราชดำริ", 24, ["pratunam", "ratchaprasong", [100.540,13.737], "saladaeng"], { rail: true });
road("wireless", "ถนนวิทยุ", 18, ["ploenchit", [100.547,13.734], "lumphini"]);
road("rama4", "ถนนพระรามที่ 4", 26, ["hualamphong", "samyan", "saladaeng", "sathonEast", "lumphini", "khlongtoei", "rama4east", "phrakhanong"]);
road("asok", "ถนนอโศกมนตรี", 22, ["phetAsok", "asok", "queenSirikit", "khlongtoei"]);
road("ratchada", "ถนนรัชดาภิเษก", 26, ["phetAsok", "rama9", "cultural", "huaykhwang", "sutthisan", "ratchadaLat"]);
road("rama9", "ถนนพระรามที่ 9", 26, ["victory", "rama9west", "rama9", [100.590,13.758]]);
road("dinDaeng", "ถนนดินแดง–ประชาสงเคราะห์", 20, ["sanampao", [100.553,13.774], "cultural"]);
road("sutthisan", "ถนนสุทธิสารวินิจฉัย", 18, ["saphankhwai", [100.559,13.790], "sutthisan"]);
road("latphrao", "ถนนลาดพร้าว", 24, ["latphrao", [100.567,13.812], "ratchadaLat"]);
road("thonglo", "ถนนทองหล่อ", 16, ["thonglo", [100.580,13.733], "thongPhet"]);
road("ekkamai", "ถนนเอกมัย", 16, ["ekkamai", [100.589,13.731], "phetEast"]);
road("silom", "ถนนสีลม", 22, ["bangrak", [100.526,13.728], "saladaeng"]);
road("sathon", "ถนนสาทร", 26, ["saphantaksin", "surasak", "chongnonsi", "sathonEast"], { rail: true });
road("narathiwas", "ถนนนราธิวาสราชนครินทร์", 22, [[100.526,13.728], "chongnonsi", [100.532,13.709]]);
road("surawong", "ถนนสุรวงศ์", 18, ["siphraya", [100.526,13.731], "samyan"]);
road("charoenkrung", "ถนนเจริญกรุง", 17, ["charoenNorth", "samyot", [100.509,13.743], "hualamphong", "talatnoi", "siphraya", "bangrak", "saphantaksin", "charoenSouth"]);
road("yaowarat", "ถนนเยาวราช", 17, ["charoenNorth", "yaowarat", "hualamphong"]);
road("bamrung", "ถนนบำรุงเมือง", 17, ["palace", [100.499,13.751], [100.507,13.750], "mahanak", "yotse"]);
road("mahaChai", "ถนนมหาไชย", 16, ["phanfa", [100.506,13.750], "samyot", "phutEast"]);
road("ratchadamnoen", "ถนนราชดำเนิน", 26, ["royalNorth", "democracy", "phanfa", "dusit"]);
road("sanamchai", "ถนนสนามไชย", 18, ["royalNorth", "palace", "charoenNorth", "phutEast"]);
road("lanluang", "ถนนหลานหลวง", 20, ["phanfa", "lanluang", "mahanak"]);
road("ratchawithi", "ถนนราชวิถี", 22, ["ratchawithi", [100.528,13.771], "victory"]);
road("samsen", "ถนนสามเสน", 18, ["royalNorth", "rama8east", "dusit", "ratchawithi"]);
road("rama8", "สะพานพระราม 8", 22, ["rama8east", "rama8west", "borom"], { bridge: true });
road("arunAmarin", "ถนนอรุณอมรินทร์", 18, ["borom", "arunNorth", "arun", "itsaraphap", "wongwian"]);
road("itsaraphap", "ถนนอิสรภาพ", 18, ["arun", [100.488,13.738], "phutWest", "wongwian"]);
road("phutBridge", "สะพานพระพุทธยอดฟ้า", 20, ["phutEast", "phutWest"], { bridge: true });
road("prajadhipok", "ถนนประชาธิปก", 22, ["phutWest", "wongwian", "wongBts"]);
road("phetkasem", "ถนนเพชรเกษม", 20, ["wongwian", "phetkasem", "phoNimit", "wongBts"]);
road("krungthon", "ถนนกรุงธนบุรี", 24, ["phoNimit", "wongBts", "krungthon"], { rail: true });
road("taksinBridge", "สะพานตากสิน", 24, ["krungthon", "saphantaksin"], { bridge: true, rail: true });
road("charoennakhon", "ถนนเจริญนคร", 18, ["phutWest", "charoennakhon", "krungthon", [100.497,13.706]]);

const river = [[100.525,13.829],[100.515,13.810],[100.510,13.799],[100.505,13.787],
  [100.499,13.777],[100.490,13.767],[100.487,13.757],[100.486,13.749],
  [100.490,13.742],[100.500,13.734],[100.507,13.729],[100.512,13.723],
  [100.511,13.715],[100.501,13.705],[100.497,13.695],[100.508,13.687],
  [100.525,13.681],[100.546,13.680],[100.557,13.686]].map(p=>cityProject(...p));
const riverWidth = 64;
const parks = [
  ["สวนลุมพินี",100.5427,13.7315,104,148],
  ["สวนเบญจกิติ",100.5577,13.7273,64,132],
  ["สวนจตุจักร",100.5515,13.8075,79,184],
  ["สนามหลวง",100.4905,13.7555,58,112],
  ["สวนเบญจสิริ",100.5687,13.7282,40,48],
].map(([name,lon,lat,w,d]) => ({ name,...cityProject(lon,lat),w,d }));
const landmarks = [
  ["grand-palace","พระบรมมหาราชวัง",100.4898,13.7501,"temple",24],
  ["wat-arun","วัดอรุณราชวราราม",100.4872,13.7437,"prang",46],
  ["democracy","อนุสาวรีย์ประชาธิปไตย",100.5021,13.7569,"monument",21],
  ["golden-mount","ภูเขาทอง",100.5073,13.7538,"pagoda",33],
  ["yaowarat-gate","ซุ้มประตูเยาวราช",100.5120,13.7379,"gate",12],
  ["siam-center","ย่านสยาม",100.535,13.7474,"mall",22],
  ["mahanakhon","มหานคร",100.5264,13.7252,"pixel-tower",96],
  ["victory-monument","อนุสาวรีย์ชัยสมรภูมิ",100.5345,13.7644,"obelisk",27],
  ["riverside","ย่านริมแม่น้ำเจ้าพระยา",100.5050,13.7246,"mall",30],
  ["chatuchak-market","ตลาดนัดจตุจักร",100.5491,13.7991,"market",8],
].map(([id,name,lon,lat,kind,h])=>({id,name,...cityProject(lon,lat),kind,h}));
const bounds = { minX:-1740,maxX:1920,minZ:-2160,maxZ:1360 };
let seed = 1926;
const random = () => { seed = (Math.imul(seed,1664525)+1013904223)>>>0; return seed/4294967296; };
const lerp=(a,b,t)=>a+(b-a)*t;
const clamp=(v,a,b)=>Math.min(b,Math.max(a,v));
function makeSegments(list) {
  return list.flatMap(r=>r.points.slice(1).map((b,i)=>{
    const a=r.points[i],dx=b.x-a.x,dz=b.z-a.z,length=Math.hypot(dx,dz);
    return {ax:a.x,az:a.z,bx:b.x,bz:b.z,dx,dz,length,nx:dz/length,nz:-dx/length,
      angle:Math.atan2(-dz,dx),width:r.width,road:r};
  }).filter(s=>s.length>0.1));
}
function distanceToSegment(x,z,s) {
  const t=clamp(((x-s.ax)*s.dx+(z-s.az)*s.dz)/(s.length*s.length),0,1);
  const px=s.ax+t*s.dx,pz=s.az+t*s.dz;
  return {distance:Math.hypot(x-px,z-pz),x:px,z:pz,t};
}
const riverSegments=makeSegments([{points:river,width:riverWidth,id:"river"}]);
function riverDistance(x,z) {
  let distance=Infinity;
  for(const s of riverSegments) distance=Math.min(distance,distanceToSegment(x,z,s).distance);
  return distance;
}
function inPark(x,z,padding=0) {
  return parks.some(p=>Math.abs(x-p.x)<p.w/2+padding && Math.abs(z-p.z)<p.d/2+padding);
}
function insideBounds(x,z,padding=0) {
  return x>bounds.minX+padding && x<bounds.maxX-padding && z>bounds.minZ+padding && z<bounds.maxZ-padding;
}
// Short connected loops create a dense walkable local network. These are game
// streets, not a claim to reproduce the name/geometry of every real Bangkok soi.
const trunkSegments=makeSegments(roads);
const lessonStreets = buildCitySites(roads);
roads.push(...lessonStreets.streets);
const authoredSegments = makeSegments(lessonStreets.streets);
function overlapsLessonStreet(segment) {
  return authoredSegments.some(s => {
    // Both segments are straight. Sampling by less than half a lane also
    // reserves space for pavements at the mouths of the new streets.
    for (let d = 0; d <= segment.length + 5; d += 5) {
      const t = Math.min(1, d / segment.length);
      if (distanceToSegment(segment.ax + segment.dx * t, segment.az + segment.dz * t, s).distance <
          (segment.width + s.width) / 2 + 2) return true;
    }
    return false;
  });
}
let soiNumber=0;
for(const s of trunkSegments) {
  if(s.road.bridge||s.length<85) continue;
  const count=Math.floor(s.length/88);
  for(let i=0;i<count;i++) for(const side of [-1,1]) {
    if(random()<0.23) continue;
    const start=(i+0.22)/count,end=Math.min(0.94,start+49/s.length),depth=35+random()*20;
    const a={x:lerp(s.ax,s.bx,start),z:lerp(s.az,s.bz,start)},b={x:lerp(s.ax,s.bx,end),z:lerp(s.az,s.bz,end)};
    const pts=[a,{x:a.x+s.nx*depth*side,z:a.z+s.nz*depth*side},
      {x:b.x+s.nx*depth*side,z:b.z+s.nz*depth*side},b];
    if(pts.some(p=>riverDistance(p.x,p.z)<riverWidth/2+16||inPark(p.x,p.z,8)||!insideBounds(p.x,p.z,18))) continue;
    const parts=makeSegments([{points:pts,width:8.4}]);
    if(parts.some(overlapsLessonStreet)) continue;
    if(parts.some(part=>landmarks.some(l=>distanceToSegment(l.x,l.z,part).distance<
      (["mall","market"].includes(l.kind)?26:18))))continue;
    roads.push({id:"soi-"+(++soiNumber),name:s.road.name.replace(/^ถนน/,"")+" · ซอย "+soiNumber,
      width:8.4,kind:"soi",points:pts});
  }
}
export const roadSegments=makeSegments(roads);
const CELL=64;
const key=(x,z)=>Math.floor(x/CELL)+":"+Math.floor(z/CELL);
function indexBounds(index,item,minX,maxX,minZ,maxZ) {
  for(let x=Math.floor(minX/CELL);x<=Math.floor(maxX/CELL);x++)
    for(let z=Math.floor(minZ/CELL);z<=Math.floor(maxZ/CELL);z++) {
      const k=x+":"+z;
      if(!index.has(k)) index.set(k,[]);
      index.get(k).push(item);
    }
}
const roadIndex=new Map(),buildingIndex=new Map();
for(const s of roadSegments) {
  const pad=s.width/2+12;
  indexBounds(roadIndex,s,Math.min(s.ax,s.bx)-pad,Math.max(s.ax,s.bx)+pad,Math.min(s.az,s.bz)-pad,Math.max(s.az,s.bz)+pad);
}
function nearby(index,x,z,r=0) {
  if(r===0) return index.get(key(x,z))??[];
  const result=new Set();
  for(let a=Math.floor((x-r)/CELL);a<=Math.floor((x+r)/CELL);a++)
    for(let b=Math.floor((z-r)/CELL);b<=Math.floor((z+r)/CELL);b++)
      for(const item of index.get(a+":"+b)??[]) result.add(item);
  return [...result];
}
export function otherStreetAt(s, x, z, margin = 0) {
  return nearby(roadIndex,x,z).some(other => other.road !== s.road &&
    distanceToSegment(x,z,other).distance <= other.width/2 + margin);
}

// Raised sidewalks and their red/white curbs must leave openings at intersecting streets.
export function sidewalkRuns(s, side, width) {
  const offset = side * (s.width/2 + width/2);
  const count = Math.ceil(s.length / 2), runs = [];
  let start = null;
  for (let i=0;i<=count;i++) {
    const t = (i+.5)/count;
    const open = i<count && !otherStreetAt(s,s.ax+s.dx*t+s.nx*offset,s.az+s.dz*t+s.nz*offset,width/2);
    if (open && start === null) start=i/count;
    if (!open && start !== null) { runs.push([start,i/count]); start=null; }
  }
  return runs;
}
export function nearestRoad(x,z,yaw) {
  let found=null,best=Infinity;
  const local=nearby(roadIndex,x,z,96), list=local.length?local:roadSegments;
  for(const s of list) {
    const d=distanceToSegment(x,z,s);
    let score = d.distance;
    if (Number.isFinite(yaw) && d.distance <= s.width/2) {
      const alignment = Math.abs((Math.sin(yaw)*s.dx - Math.cos(yaw)*s.dz)/s.length);
      score = d.distance / s.width - 1 - 2*alignment;
    }
    if(score<best) {best=score;found={...d,id:s.road.id,name:s.road.name,road:s.road,segment:s};}
  }
  return found;
}
const districtSpecs=[
  ["rattanakosin","รัตนโกสินทร์","วัด พระราชวัง และถนนเมืองเก่า","ratchadamnoen",0,0.30],
  ["yaowarat","เยาวราช","ตึกแถว ป้ายร้านค้า และย่านอาหาร","yaowarat",1,0.40],
  ["siam","สยาม","ศูนย์กลางเมืองและทางรถไฟฟ้า","rama1",1,0.56],
  ["silom","สีลม–สาทร","ย่านธุรกิจและตึกสูง","sathon",1,0.42],
  ["sukhumvit","สุขุมวิท–อโศก","ถนนใหญ่ ทางรถไฟฟ้า และซอยเชื่อม","sukhumvit",1,0.28],
  ["thonburi","ธนบุรี","ฝั่งตะวันตกของแม่น้ำและสะพาน","krungthon",1,0.38],
  ["ari","อารีย์","ย่านอยู่อาศัยและร้านริมทาง","phahonyothin",2,0.22],
  ["chatuchak","จตุจักร","สวนสาธารณะและย่านตลาด","phahonyothin",4,0.35],
  ["ratchada","รัชดาภิเษก","ถนนสายหลักฝั่งตะวันออก","ratchada",2,0.46],
];
const districts=districtSpecs.map(([id,name,subtitle,roadId,i,t])=>{
  const r=roads.find(r=>r.id===roadId),a=r.points[i],b=r.points[i+1];
  const dx=b.x-a.x,dz=b.z-a.z,l=Math.hypot(dx,dz),lane=r.width*0.23;
  return {id,name,subtitle,x:lerp(a.x,b.x,t)+dz/l*lane,z:lerp(a.z,b.z,t)-dx/l*lane,
    yaw:Math.atan2(dx,-dz),roadId};
});
export function districtAt(x,z) {
  let closest=districts[0],distance=Infinity;
  for(const d of districts) {const n=(d.x-x)**2+(d.z-z)**2;if(n<distance){distance=n;closest=d;}}
  return closest;
}
function segmentHitsBuilding(s,b,margin=0) {
  const co=Math.cos(b.rotation),si=Math.sin(b.rotation);
  const x0=(s.ax-b.x)*co-(s.az-b.z)*si,z0=(s.ax-b.x)*si+(s.az-b.z)*co;
  const dx=s.dx*co-s.dz*si,dz=s.dx*si+s.dz*co;
  let low=0,high=1;
  for(const [p,d,h] of [[x0,dx,b.w/2+margin],[z0,dz,b.d/2+margin]]) {
    if(Math.abs(d)<1e-9){if(Math.abs(p)>h)return false;continue;}
    const a=(-h-p)/d,c=(h-p)/d;low=Math.max(low,Math.min(a,c));high=Math.min(high,Math.max(a,c));
    if(low>high)return false;
  }
  return true;
}
function buildingsOverlap(a,b,margin=0.7) {
  const dx=b.x-a.x,dz=b.z-a.z;
  const axes=[a.rotation,b.rotation].flatMap(t=>[[Math.cos(t),-Math.sin(t)],[Math.sin(t),Math.cos(t)]]);
  const radius=(b,x,z)=>Math.abs(x*Math.cos(b.rotation)-z*Math.sin(b.rotation))*b.w/2+
    Math.abs(x*Math.sin(b.rotation)+z*Math.cos(b.rotation))*b.d/2;
  return axes.every(([x,z])=>Math.abs(dx*x+dz*z)<radius(a,x,z)+radius(b,x,z)+margin);
}
const buildings=[];
function addBuilding(b) {
  const radius=Math.hypot(b.w,b.d)/2;
  if(!insideBounds(b.x,b.z,radius+4)||riverDistance(b.x,b.z)<riverWidth/2+radius+3||
    inPark(b.x,b.z,radius+2)||landmarks.some(l=>Math.hypot(l.x-b.x,l.z-b.z)<radius+20)||
    districts.some(d=>Math.hypot(d.x-b.x,d.z-b.z)<11))return;
  if(nearby(roadIndex,b.x,b.z,radius+18).some(s=>segmentHitsBuilding(s,b,s.width/2+2.5)))return;
  if(nearby(buildingIndex,b.x,b.z,radius+25).some(other=>buildingsOverlap(b,other)))return;
  b.id="building-"+buildings.length;
  buildings.push(b);
  indexBounds(buildingIndex,b,b.x-radius-1,b.x+radius+1,b.z-radius-1,b.z+radius+1);
}
const shopColors=["#e0c8a4","#c6d0bc","#d1b0a2","#b8cbd0","#e3d7bb","#c2bcb4"];
const towerColors=["#adc1c7","#a8b5bc","#d1cfc3","#9cabb3","#b7b7bb"];
for(const s of roadSegments) {
  if(s.road.bridge)continue;
  const step=s.road.kind==="soi"?13:21;
  for(let t=10;t<s.length-9;t+=step) for(const side of [-1,1]) {
    const along=t/s.length,baseX=lerp(s.ax,s.bx,along),baseZ=lerp(s.az,s.bz,along);
    const district=districtAt(baseX,baseZ).id;
    const old=["rattanakosin","yaowarat","thonburi"].includes(district);
    const tower=!old&&s.road.kind!=="soi"&&random()<0.24;
    const kind=tower?"tower":s.road.kind==="soi"&&random()<0.35?"apartment":"shophouse";
    const w=tower?22+random()*15:kind==="apartment"?12+random()*5:8+random()*5;
    const d=tower?23+random()*14:12+random()*8;
    const offset=s.width/2+4.2+d/2;
    const h=tower?32+random()*68:kind==="apartment"?15+random()*13:9+Math.floor(random()*4)*3;
    addBuilding({x:baseX+s.nx*offset*side,z:baseZ+s.nz*offset*side,w,d,h,kind,
      rotation:s.angle,color:(tower?towerColors:shopColors)[Math.floor(random()*(tower?towerColors:shopColors).length)],
      district,front:side});
  }
}
// Back streets contain courtyards and apartments instead of leaving the city
// empty behind the first row of shops. Each footprint shares the collision map.
for(let x=bounds.minX+45;x<bounds.maxX-45;x+=47) for(let z=bounds.minZ+45;z<bounds.maxZ-45;z+=47) {
  if(random()<0.18)continue;
  const px=x+(random()-.5)*20,pz=z+(random()-.5)*20,r=nearestRoad(px,pz);
  if(r.distance>150||r.distance<28)continue;
  const area=districtAt(px,pz).id,old=["rattanakosin","yaowarat","thonburi"].includes(area),tower=!old&&random()<0.24;
  addBuilding({x:px,z:pz,w:15+random()*17,d:15+random()*20,h:tower?40+random()*60:10+random()*17,
    kind:tower?"tower":"apartment",color:(tower?towerColors:shopColors)[Math.floor(random()*(tower?towerColors:shopColors).length)],
    rotation:r.segment.angle,district:area,front:1});
}
// Orient each set of zebra stripes across its own approach, including
// oblique junctions. The same markings are visible through either renderer.
function junctionPaint() {
  const junctions = new Map(), paint = [];
  for (const s of trunkSegments) {
    for (const end of [0, 1]) {
      const x = end ? s.bx : s.ax, z = end ? s.bz : s.az;
      const key = x.toFixed(2) + "," + z.toFixed(2);
      if (!junctions.has(key)) junctions.set(key, []);
      junctions.get(key).push({ x, z, yaw: Math.atan2(s.dx, -s.dz) + end * Math.PI, width: s.width });
    }
  }
  for (const arms of junctions.values()) {
    if (arms.length < 3) continue;
    const setback = Math.max(...arms.map(a => a.width)) / 2 + 4;
    for (const {x, z, yaw, width} of arms) {
      const sin = Math.sin(yaw), cos = Math.cos(yaw);
      for (let side = -width/2 + 1; side < width/2 - .5; side += 1.35)
        paint.push({x: x + sin * setback + cos * side, z: z - cos * setback + sin * side,
          yaw, w: .58, d: 2.8, color: "#e9e6d6"});
    }
  }
  return paint;
}
export const cityMap={id:"bangkok",name:"กรุงเทพฯ",description:"กรุงเทพฯ ฉบับย่อ · อิงแนวถนนหลัก",bounds,
  roads,river,riverWidth,parks,buildings,landmarks,districts,scale:cityScale,
  details: cityDetails(trunkSegments), lessonSites:lessonStreets.sites,paint:[...junctionPaint(), ...lessonStreets.paint],signs:lessonStreets.signs};

function onBridge(x,z,radius=0) {
  return nearby(roadIndex,x,z,radius).some(s=>s.road.bridge&&distanceToSegment(x,z,s).distance<=s.width/2+2.0-radius);
}
export function cityCanWalk(x,z,radius=0.28) {
  if(!Number.isFinite(x)||!Number.isFinite(z)||!insideBounds(x,z,radius))return false;
  if(riverDistance(x,z)<riverWidth/2+radius&&!onBridge(x,z,radius))return false;
  for(const b of nearby(buildingIndex,x,z,radius)) {
    const co=Math.cos(b.rotation),si=Math.sin(b.rotation),dx=x-b.x,dz=z-b.z;
    const a=Math.max(0,Math.abs(dx*co-dz*si)-b.w/2),c=Math.max(0,Math.abs(dx*si+dz*co)-b.d/2);
    if(a*a+c*c<=radius*radius)return false;
  }
  // Landmark cores are solid; their plazas remain open to pedestrians.
  for(const l of landmarks) if(Math.hypot(x-l.x,z-l.z)<(["market","mall"].includes(l.kind)?20:10)+radius)return false;
  return true;
}
function roadContains(x,z) {
  return nearby(roadIndex,x,z).some(s=>distanceToSegment(x,z,s).distance<=s.width/2+0.12&&
    (s.road.bridge||riverDistance(x,z)>=riverWidth/2));
}
export function cityCanDrive(x,z,yaw) {
  if(!Number.isFinite(x)||!Number.isFinite(z)||!Number.isFinite(yaw)||!insideBounds(x,z,2.3))return false;
  const si=Math.sin(yaw),co=Math.cos(yaw);
  for(const side of [-0.91,0,0.91]) for(const end of [-2.12,0,2.12]) {
    const px=x+side*co+end*si,pz=z+side*si-end*co;
    if(!roadContains(px,pz))return false;
  }
  return true;
}

// Navigation follows the road graph, including crossing segments and the loop
// endpoints inside trunk segments. A straight-line arrow would point across the
// river or through buildings, so route positions are always road-centre points.
let graph;
function buildGraph() {
  const cuts=roadSegments.map(()=>[0,1]);
  for(let i=0;i<roadSegments.length;i++) {
    const a=roadSegments[i];
    for(let j=i+1;j<roadSegments.length;j++) {
      const b=roadSegments[j];
      if(Math.max(a.ax,a.bx)+.01<Math.min(b.ax,b.bx)||Math.max(b.ax,b.bx)+.01<Math.min(a.ax,a.bx)||
        Math.max(a.az,a.bz)+.01<Math.min(b.az,b.bz)||Math.max(b.az,b.bz)+.01<Math.min(a.az,a.bz))continue;
      const cross=a.dx*b.dz-a.dz*b.dx;
      if(Math.abs(cross)<1e-6)continue;
      const qx=b.ax-a.ax,qz=b.az-a.az,t=(qx*b.dz-qz*b.dx)/cross,u=(qx*a.dz-qz*a.dx)/cross;
      if(t>=-1e-7&&t<=1+1e-7&&u>=-1e-7&&u<=1+1e-7){cuts[i].push(clamp(t,0,1));cuts[j].push(clamp(u,0,1));}
    }
  }
  const nodes=[],byKey=new Map(),segmentNodes=[];
  const node=(x,z)=>{const k=x.toFixed(2)+":"+z.toFixed(2);if(!byKey.has(k)){byKey.set(k,nodes.length);nodes.push({x,z,edges:[]});}return byKey.get(k);};
  for(let i=0;i<roadSegments.length;i++) {
    const s=roadSegments[i],ts=[...new Set(cuts[i].map(t=>+t.toFixed(8)))].sort((a,b)=>a-b),ids=[];
    for(const t of ts)ids.push(node(s.ax+s.dx*t,s.az+s.dz*t));
    for(let k=1;k<ids.length;k++) {
      const a=ids[k-1],b=ids[k],weight=Math.hypot(nodes[a].x-nodes[b].x,nodes[a].z-nodes[b].z);
      if(weight<.001)continue;
      nodes[a].edges.push([b,weight]);nodes[b].edges.push([a,weight]);
    }
    segmentNodes.push(ids);
  }
  return {nodes,segmentNodes};
}
export function findCityRoute(from,toOrDistrictId) {
  const to=typeof toOrDistrictId==="string"?districts.find(d=>d.id===toOrDistrictId):toOrDistrictId;
  if(!to||!from)return [];
  graph??=buildGraph();
  const start=nearestRoad(from.x,from.z,from.yaw),end=nearestRoad(to.x,to.z,to.yaw);
  if(!start||!end)return [];
  if(start.segment===end.segment)return Math.hypot(start.x-end.x,start.z-end.z)<.1
    ? [{x:start.x,z:start.z}] : [{x:start.x,z:start.z},{x:end.x,z:end.z}];
  const {nodes,segmentNodes}=graph,dist=new Float64Array(nodes.length).fill(Infinity),prev=new Int32Array(nodes.length).fill(-1),visited=new Uint8Array(nodes.length);
  for(const id of segmentNodes[roadSegments.indexOf(start.segment)])dist[id]=Math.hypot(nodes[id].x-start.x,nodes[id].z-start.z);
  const targets=new Set(segmentNodes[roadSegments.indexOf(end.segment)]);
  let winner=-1,best=Infinity;
  for(let count=0;count<nodes.length;count++) {
    let current=-1,d=Infinity;
    for(let i=0;i<nodes.length;i++)if(!visited[i]&&dist[i]<d){current=i;d=dist[i];}
    if(current<0||d>best)break;
    visited[current]=1;
    if(targets.has(current)){const total=d+Math.hypot(nodes[current].x-end.x,nodes[current].z-end.z);if(total<best){best=total;winner=current;}}
    for(const [next,weight] of nodes[current].edges)if(d+weight<dist[next]){dist[next]=d+weight;prev[next]=current;}
  }
  if(winner<0)return [];
  const route=[{x:end.x,z:end.z}];
  for(let i=winner;i>=0;i=prev[i])route.push({x:nodes[i].x,z:nodes[i].z});
  route.push({x:start.x,z:start.z});
  return route.reverse().filter((p,i,a)=>i===0||Math.hypot(p.x-a[i-1].x,p.z-a[i-1].z)>.1);
}
