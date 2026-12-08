import { createElevatedTransport } from './transport-scene.mjs';
import { createCentralRama2, CENTRAL_REPLACED_BUILDINGS } from './central-landmark.mjs';
/* Rama II / Bang Khun Thian map v3. Units: metres; Y up.
 * Static, single-surface ground: all overlaps resolved before triangulation.
 * Inject your game's THREE instance. No camera or vehicle is created here. */
import layoutData from './layout.json' with { type: 'json' };
export const MAP_LAYOUT = layoutData;
import surfaceData from './surfaces.json' with { type: 'json' };
export const MAP_SURFACES = surfaceData;
const TAU=Math.PI*2;
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const rad=d=>d*Math.PI/180;
function randomFor(id){let s=(id+1)*2654435761>>>0;return()=>{s=(1664525*s+1013904223)>>>0;return s/4294967296;};}
export function latLonToWorld(lat,lon,layout=MAP_LAYOUT){const o=layout.origin,e=(lon-o.lon)*o.metersPerLon,s=(o.lat-lat)*o.metersPerLat;return{x:o.cos*e-o.sin*s,y:0,z:o.sin*e+o.cos*s};}
export function worldToLatLon(x,z,layout=MAP_LAYOUT){const o=layout.origin,q=o.cos*o.cos+o.sin*o.sin;return{lat:o.lat-(-o.sin*x+o.cos*z)/q/o.metersPerLat,lon:o.lon+(o.cos*x+o.sin*z)/q/o.metersPerLon};}
export function footprint(b){if(b.points)return b.points;const a=rad(b.angle||0),c=Math.cos(a),s=Math.sin(a);return[[-1,-1],[1,-1],[1,1],[-1,1]].map(([u,v])=>[b.x+c*u*b.w/2-s*v*b.d/2,b.z+s*u*b.w/2+c*v*b.d/2]);}
function inside(x,z,p){let c=false;for(let i=0,j=p.length-1;i<p.length;j=i++){const a=p[i],b=p[j];if((a[1]>z)!==(b[1]>z)&&x<(b[0]-a[0])*(z-a[1])/(b[1]-a[1])+a[0])c=!c;}return c;}
function segmentDistance(x,z,a,b){const dx=b[0]-a[0],dz=b[1]-a[1],t=clamp(((x-a[0])*dx+(z-a[1])*dz)/(dx*dx+dz*dz||1),0,1);return Math.hypot(x-a[0]-dx*t,z-a[1]-dz*t);}
function bounds(p){let x=Infinity,z=Infinity,X=-Infinity,Z=-Infinity;for(const a of p){x=Math.min(x,a[0]);X=Math.max(X,a[0]);z=Math.min(z,a[1]);Z=Math.max(Z,a[1]);}return[x,z,X,Z];}
function grid(items,size=64){const g=new Map();for(const a of items){const[x,z,X,Z]=a.aabb;for(let i=Math.floor(x/size);i<=Math.floor(X/size);i++)for(let j=Math.floor(z/size);j<=Math.floor(Z/size);j++){const k=i+','+j;if(!g.has(k))g.set(k,[]);g.get(k).push(a);}}return(x,z,r=0)=>{const s=new Set();for(let i=Math.floor((x-r)/size);i<=Math.floor((x+r)/size);i++)for(let j=Math.floor((z-r)/size);j<=Math.floor((z+r)/size);j++)for(const a of g.get(i+','+j)||[])s.add(a);return[...s];};}
function polygonHit(x,z,r,p){if(inside(x,z,p))return true;return r>0&&p.some((a,i)=>segmentDistance(x,z,a,p[(i+1)%p.length])<r);}
function pointAlong(p,distance){let remain=distance;for(let i=1;i<p.length;i++){const a=p[i-1],b=p[i],l=Math.hypot(b[0]-a[0],b[1]-a[1]);if(remain<=l||i===p.length-1){const t=clamp(remain/(l||1),0,1);return{x:a[0]+(b[0]-a[0])*t,z:a[1]+(b[1]-a[1])*t,dx:(b[0]-a[0])/(l||1),dz:(b[1]-a[1])/(l||1)};}remain-=l;}return{x:p[0][0],z:p[0][1],dx:1,dz:0};}
function lengthOf(p){return p.slice(1).reduce((s,b,i)=>s+Math.hypot(b[0]-p[i][0],b[1]-p[i][1]),0);}
export function createRama2Map(THREE,options={}){
 const layout=options.layout||MAP_LAYOUT,terrain=options.terrain||(layout===MAP_LAYOUT?MAP_SURFACES:null),detail=options.detail||'balanced';
 const group=new THREE.Group();group.name='Rama2_BangKhunThian_v3';
 const roadGroup=new THREE.Group(),buildingGroup=new THREE.Group(),natureGroup=new THREE.Group(),propGroup=new THREE.Group(),labelGroup=new THREE.Group(),detailGroup=new THREE.Group();
 for(const [g,n]of[[roadGroup,'SingleSurfaceTerrain'],[buildingGroup,'Buildings'],[natureGroup,'Trees'],[propGroup,'StreetFurniture'],[labelGroup,'PlaceLabels'],[detailGroup,'CloseDetails']]){g.name=n;group.add(g);}
 const owned=new Set(),instances=[],cellSize=512;let disposed=false;
 const own=o=>(owned.add(o),o),color=new THREE.Color(),dummy=new THREE.Object3D();
 const mat=(c,extra={})=>own(new THREE.MeshLambertMaterial({color:c,...extra}));
 const solid=mat(0xffffff),roofMaterial=mat(0xffffff),trunkMaterial=mat(0xffffff);
 const colliders=layout.buildings.filter(b=>!layout.transport||!CENTRAL_REPLACED_BUILDINGS.includes(b.name)).map(b=>{const p=footprint(b);return{type:'building',name:b.name||'',kind:b.kind,height:b.h,points:p,aabb:bounds(p),x:b.x,z:b.z,w:b.w,d:b.d,angle:b.angle||0};});
 const roadSegments=layout.roads.flatMap(r=>r.points.slice(1).map((b,i)=>{const a=r.points[i],w=r.width/2;return{a,b,width:r.width,name:r.name,kind:r.kind,aabb:[Math.min(a[0],b[0])-w,Math.min(a[1],b[1])-w,Math.max(a[0],b[0])+w,Math.max(a[1],b[1])+w]};}));
 let nearBuildings=grid(colliders);const nearRoads=grid(roadSegments),water=layout.areas.filter(a=>a.kind==='water').map(a=>({...a,aabb:bounds(a.points)})),nearWater=grid(water);
 let transportMap=null,centralModel=null;
 const isBlocked=(x,z,r=0,y=0,clearance=2)=>nearBuildings(x,z,r).some(b=>y<b.height&&polygonHit(x,z,r,b.points))||!!transportMap?.isBlocked(x,z,r,y,clearance);
 const onRoad=(x,z,r=0)=>nearRoads(x,z,Math.abs(r)).some(s=>segmentDistance(x,z,s.a,s.b)<=Math.max(0,s.width/2-r));
 const isWater=(x,z)=>!onRoad(x,z)&&nearWater(x,z).some(a=>inside(x,z,a.points));
 // One geometry with exact disjoint polygons. All triangles have y = 0.
 const terrainCells=new Map(),terrainMaterial=mat(0xffffff,{vertexColors:true});let terrainTriangles=0;
 function emitSurface(poly,c){const outer=(poly.outer||poly.points||poly).map(v=>[Math.fround(v[0]),Math.fround(v[1])]),holes=(poly.holes||[]).map(p=>p.map(v=>[Math.fround(v[0]),Math.fround(v[1])]));if(outer.length<3)return;const contour=outer.map(v=>new THREE.Vector2(v[0],-v[1])),holeVecs=holes.map(p=>p.map(v=>new THREE.Vector2(v[0],-v[1]))),tri=THREE.ShapeUtils.triangulateShape(contour,holeVecs),all=[...outer,...holes.flat()];
  const bb=bounds(outer),key=Math.floor((bb[0]+bb[2])/(2*cellSize))+','+Math.floor((bb[1]+bb[3])/(2*cellSize));if(!terrainCells.has(key))terrainCells.set(key,{pos:[],col:[]});const q=terrainCells.get(key);color.set(c);
  for(const ids of tri){let[a,b,d]=ids.map(i=>all[i]);const cross=(b[1]-a[1])*(d[0]-a[0])-(b[0]-a[0])*(d[1]-a[1]);if(Math.abs(cross)<1e-7)continue;if(cross<0)[b,d]=[d,b];q.pos.push(a[0],0,a[1],b[0],0,b[1],d[0],0,d[1]);for(let j=0;j<3;j++)q.col.push(color.r,color.g,color.b);terrainTriangles++;}
 }
 if(terrain?.groups){for(const g of terrain.groups)for(const p of g.polygons)emitSurface(p,g.color);}
 else if(typeof document!=='undefined'){
  // Imported layouts: one baked texture plane, still no stacked ground meshes.
  const b=layout.bounds,cv=document.createElement('canvas');cv.width=cv.height=2048;const c=cv.getContext('2d');c.fillStyle='#a3aa96';c.fillRect(0,0,2048,2048);const sx=2048/(b[2]-b[0]),sz=2048/(b[3]-b[1]);c.setTransform(sx,0,0,sz,-b[0]*sx,-b[1]*sz);
  const path=p=>{c.beginPath();p.forEach((v,i)=>i?c.lineTo(v[0],v[1]):c.moveTo(v[0],v[1]));};
  for(const a of layout.areas){path(a.points);c.closePath();c.fillStyle=a.kind==='water'?'#527c84':a.kind==='park'?'#718f71':'#929d85';c.fill();}c.lineJoin='round';c.lineCap='round';for(const r of layout.roads){path(r.points);c.lineWidth=r.width+3;c.strokeStyle='#b4b3a8';c.stroke();}for(const r of layout.roads){path(r.points);c.lineWidth=r.width;c.strokeStyle='#454d52';c.stroke();}
  const t=own(new THREE.CanvasTexture(cv));t.colorSpace=THREE.SRGBColorSpace;t.minFilter=THREE.LinearMipmapLinearFilter;t.generateMipmaps=true;t.anisotropy=4;const g=own(new THREE.PlaneGeometry(b[2]-b[0],b[3]-b[1]));g.rotateX(-Math.PI/2);const m=own(new THREE.MeshLambertMaterial({map:t})),o=new THREE.Mesh(g,m);o.position.set((b[0]+b[2])/2,0,(b[1]+b[3])/2);roadGroup.add(o);terrainTriangles=2;
 } else emitSurface({outer:[[layout.bounds[0],layout.bounds[1]],[layout.bounds[2],layout.bounds[1]],[layout.bounds[2],layout.bounds[3]],[layout.bounds[0],layout.bounds[3]]]},'#9ba38f');
 for(const[k,q]of terrainCells){const g=own(new THREE.BufferGeometry());g.setAttribute('position',new THREE.Float32BufferAttribute(q.pos,3));g.setAttribute('color',new THREE.Float32BufferAttribute(q.col,3));g.computeVertexNormals();g.computeBoundingSphere();const m=new THREE.Mesh(g,terrainMaterial);m.name='terrain_'+k;roadGroup.add(m);}
 // Side walls omit top/bottom faces. Roofs never lie on another roof surface.
 const wallBox=own(new THREE.BoxGeometry(1,1,1));const wallIndices=[];for(const g of wallBox.groups)if(g.materialIndex!==2&&g.materialIndex!==3)for(let i=g.start;i<g.start+g.count;i++)wallIndices.push(wallBox.index.array[i]);wallBox.setIndex(wallIndices);wallBox.clearGroups();
 const box=own(new THREE.BoxGeometry(1,1,1)),cylinder=own(new THREE.CylinderGeometry(.5,.5,1,6)),leaf=own(new THREE.IcosahedronGeometry(.5,1));
 const roof=own(new THREE.BufferGeometry());const verts=[[-.5,0,-.5],[.5,0,-.5],[-.5,0,.5],[.5,0,.5],[0,1,-.5],[0,1,.5]],idx=[0,2,5,0,5,4,1,4,5,1,5,3,0,4,1,2,3,5];roof.setAttribute('position',new THREE.Float32BufferAttribute(idx.flatMap(i=>verts[i]),3));roof.computeVertexNormals();
 const batches=new Map(),terraceWalls=new Map();
 function terraceGeometry(units){const n=clamp(Math.round(units||1),1,8);if(n===1)return wallBox;if(!terraceWalls.has(n)){const g=own(wallBox.clone()),uv=g.getAttribute('uv'),normal=g.getAttribute('normal');for(let i=0;i<uv.count;i++)if(Math.abs(normal.getZ(i))>.5)uv.setX(i,uv.getX(i)*n);uv.needsUpdate=true;terraceWalls.set(n,g);}return terraceWalls.get(n);}
 function add(kind,geo,material,parent,x,y,z,w,h,d,angle=0,c='#ffffff'){const cx=Math.floor(x/cellSize),cz=Math.floor(z/cellSize),key=kind+':'+cx+','+cz;if(!batches.has(key))batches.set(key,{geo,material,parent,items:[]});batches.get(key).items.push([x,y,z,w,h,d,angle,c]);}
 function cube(kind,parent,x,y,z,w,h,d,a,c){add(kind,box,solid,parent,x,y,z,w,h,d,a,c);}
 function texture(make,w=128,h=128){if(typeof document==='undefined')return null;const cv=document.createElement('canvas');cv.width=w;cv.height=h;make(cv.getContext('2d'),w,h);const t=own(new THREE.CanvasTexture(cv));t.colorSpace=THREE.SRGBColorSpace;t.minFilter=THREE.LinearMipmapLinearFilter;t.magFilter=THREE.LinearFilter;t.generateMipmaps=true;t.wrapS=THREE.RepeatWrapping;t.anisotropy=Math.min(4,options.maxAnisotropy||4);return t;}
 const facades=new Map();
 function facade(kind){kind=['warehouse','mall','homepro','bigc','fuel'].includes(kind)?'industrial':['hotel','apartment','office'].includes(kind)?'midrise':kind==='row'||kind==='shop'?'shophouse':'house';if(!facades.has(kind)){const t=texture((c,w,h)=>{c.fillStyle='#efede7';c.fillRect(0,0,w,h);if(kind==='industrial'){c.fillStyle='#d0d5d4';for(let x=0;x<w;x+=16)c.fillRect(x,0,1,h);c.fillStyle='#839497';c.fillRect(7,h*.15,w-14,h*.13);c.fillStyle='#79888d';for(let x=12;x<w-8;x+=32)c.fillRect(x,h*.62,24,h*.37);return;}const rows=kind==='midrise'?6:kind==='shophouse'?3:2,cols=kind==='midrise'?4:2;for(let r=0;r<rows;r++){const y=r*h/rows;for(let k=0;k<cols;k++){const x=k*w/cols+w/cols*.18;c.fillStyle='#b5bcb7';c.fillRect(x-2,y+h/rows*.22-2,w/cols*.62+4,h/rows*.43+4);c.fillStyle='#647f89';c.fillRect(x,y+h/rows*.22,w/cols*.62,h/rows*.43);c.fillStyle='#9eafb1';c.fillRect(x+1,y+h/rows*.22+1,w/cols*.58,2);}c.fillStyle='#d4d3ca';c.fillRect(0,y+h/rows-2,w,2);}if(kind==='shophouse'){c.fillStyle='#7e8987';c.fillRect(7,h*.79,w-14,h*.21);c.fillStyle='#b8bdb5';for(let y=h*.81;y<h;y+=5)c.fillRect(7,y,w-14,1);}},128,128);facades.set(kind,mat(0xffffff,t?{map:t}:{}));}return{kind,material:facades.get(kind)};}
 function physicalSign(b,text,bg){const t=texture((c,w,h)=>{c.fillStyle=bg;c.fillRect(0,0,w,h);c.fillStyle='#f7f4e8';c.textAlign='center';c.textBaseline='middle';c.font='bold 52px system-ui,sans-serif';c.fillText(text,w/2,h/2,w-28);},512,128);if(!t)return;const a=-rad(b.angle||0),w=Math.min(b.w*.79,70),h=Math.min(b.h*.23,6.5),o=new THREE.Mesh(own(new THREE.PlaneGeometry(w,h)),own(new THREE.MeshBasicMaterial({map:t})));o.position.set(b.x+Math.sin(a)*(b.d/2+.4),b.h*.73,b.z+Math.cos(a)*(b.d/2+.4));o.rotation.y=a;buildingGroup.add(o);}
 const roofs=['#718188','#807a70','#6f7e82','#8f765f','#6d818a'];
 layout.buildings.forEach((b,id)=>{if(layout.transport&&['เซ็นทรัล พระราม 2','อาคารฝั่งตะวันตก','อาคารฝั่งตะวันออก'].includes(b.name))return;const rnd=randomFor(id),a=-rad(b.angle||0),f=facade(b.kind),rc=b.roofColor||roofs[Math.floor(rnd()*roofs.length)],accent=['#668c8b','#9e8268','#7d8c75','#a5aaa0'][Math.floor(rnd()*4)],hasAC=rnd()<.18;
  if(b.points){const shape=new THREE.Shape(b.points.map(p=>new THREE.Vector2(p[0],-p[1])));const g=own(new THREE.ExtrudeGeometry(shape,{depth:b.h,bevelEnabled:false}));g.rotateX(-Math.PI/2);const m=new THREE.Mesh(g,mat(b.color||'#c2c4b8'));buildingGroup.add(m);return;}
  add('walls_'+f.kind+(b.joinedTerrace?'_u'+clamp(Math.round(b.units||1),1,8):''),b.joinedTerrace?terraceGeometry(b.units):wallBox,f.material,buildingGroup,b.x,b.h/2,b.z,b.w,b.h,b.d,a,b.color||'#c4c4b9');
  if(b.roof==='gable'){add('gable',roof,roofMaterial,buildingGroup,b.x,b.h,b.z,b.w+.35,clamp(b.w*.20,1,5.7),b.d+.35,a,rc);}else cube('roof',buildingGroup,b.x,b.h+.12,b.z,b.w+.18,.24,b.d+.18,a,rc);
  if(hasAC&&b.h>10)cube('AC',detailGroup,b.x,b.h+.7,b.z,Math.min(3.5,b.w*.2),.9,Math.min(2.4,b.d*.2),a,'#b6bfbf');
  if(b.kind==='row'||b.kind==='shop'){cube('awning',detailGroup,b.x+Math.sin(a)*(b.d/2+.65),3.1,b.z+Math.cos(a)*(b.d/2+.65),b.w-.25,.17,1.4,a,accent);}
  if(b.kind==='temple'){add('temple_roof',roof,roofMaterial,buildingGroup,b.x,b.h+1,b.z,b.w+2,5,b.d+2,a,'#9b483c');add('temple_roof',roof,roofMaterial,buildingGroup,b.x,b.h+4.8,b.z,b.w*.7,3.8,b.d*.8,a,'#b68c44');}
  const n=b.name||'';if(n.includes('เซ็นทรัล พระราม'))physicalSign(b,'CENTRAL RAMA 2','#8d2838');else if(b.kind==='bigc')physicalSign(b,'Big C','#43844c');else if(b.kind==='homepro')physicalSign(b,'HomePro','#355c85');else if(/BMW/.test(n))physicalSign(b,'BMW EUROPA','#375a70');else if(/ZEEKR|Zeekr/i.test(n))physicalSign(b,'ZEEKR','#4b5557');else if(n==='KFC')physicalSign(b,'KFC','#9e3a36');else if(b.kind==='fuel')physicalSign(b,'FUEL','#406b85');
 });
 if(layout.transport){transportMap=createElevatedTransport(THREE,layout);group.add(transportMap.group);const anchor=layout.buildings.find(b=>b.name==='เซ็นทรัล พระราม 2');if(anchor){centralModel=createCentralRama2(THREE,{x:anchor.x,z:anchor.z});group.add(centralModel.group);colliders.push(...centralModel.colliders);nearBuildings=grid(colliders);}}
 function tree(x,z,h,id){const r=randomFor(id);add('trunk',cylinder,trunkMaterial,natureGroup,x,h*.32,z,.35,h*.64,.35,0,'#756b54');add('crown',leaf,solid,natureGroup,x,h*.75,z,h*.68,h*.72,h*.64,r()*TAU,['#648367','#708d64','#577762','#859665'][Math.floor(r()*4)]);}
 let treeCount=0;const rnd=randomFor(84343);
 for(const area of layout.areas){if(!['field','park'].includes(area.kind))continue;const b=bounds(area.points),step=area.kind==='park'?19:31;for(let x=b[0]+8;x<b[2];x+=step)for(let z=b[1]+8;z<b[3];z+=step){const xx=x+rnd()*8,zz=z+rnd()*8;if(!inside(xx,zz,area.points)||onRoad(xx,zz,-4)||isWater(xx,zz)||isBlocked(xx,zz,3)||rnd()<.26)continue;tree(xx,zz,5+rnd()*5,treeCount++);}}
 // Trees on selected street edges, kept clear of building and water footprints.
 for(const r of layout.roads.filter(r=>['rama','collector','arterial','frontage'].includes(r.kind))){const len=lengthOf(r.points);for(let d=35;d<len-20;d+=64){const p=pointAlong(r.points,d);for(const s of[-1,1]){const off=s*(r.width/2+4.3),x=p.x-p.dz*off,z=p.z+p.dx*off;if(onRoad(x,z,-1)||isBlocked(x,z,2)||isWater(x,z))continue;tree(x,z,5.5+rnd()*2.5,treeCount++);}}}
 let lampCount=0;
 for(const r of layout.roads.filter(r=>r.kind==='frontage'||(!layout.transport&&(r.kind==='rama'||r.kind==='arterial'||r.width>=16)))){const len=lengthOf(r.points);for(let d=22;d<len-20;d+=53){const p=pointAlong(r.points,d);for(const s of[-1,1]){const off=s*(r.width/2+1.0),x=p.x-p.dz*off,z=p.z+p.dx*off;if(isBlocked(x,z,1)||onRoad(x,z,.0))continue;add('lamp',cylinder,solid,propGroup,x,4.4,z,.19,8.8,.19,0,'#717b7c');cube('lamp_top',propGroup,x,8.85,z,.45,.16,1.7,Math.atan2(-p.dz,p.dx),'#c8cfca');lampCount++;}}}
 // Simple bridge parapets along canal crossings. Ground road already spans water.
 for(const bridge of layout.bridges||[]){const p=bridge.points;if(!p||p.length<2)continue;const a=p[0],b=p[p.length-1],len=Math.hypot(b[0]-a[0],b[1]-a[1]),yaw=-Math.atan2(b[1]-a[1],b[0]-a[0]);cube('bridge_rail',propGroup,(a[0]+b[0])/2,.65,(a[1]+b[1])/2,len,1.3,.24,yaw,'#a4aaa4');}
 const labelSprites=[];
 if(options.labels!==false){for(const m of layout.markers){const t=texture((c,w,h)=>{c.fillStyle='#22343b';c.fillRect(0,0,w,h);c.font='bold 29px system-ui';c.fillStyle='#f5f3e8';c.textAlign='center';c.textBaseline='middle';c.fillText(m.name,w/2,h/2,w-20);},512,64);if(!t)continue;const b=layout.buildings.find(b=>b.name===m.name),s=new THREE.Sprite(own(new THREE.SpriteMaterial({map:t,transparent:false,depthWrite:false,depthTest:false})));s.position.set(m.x,(b?.h||0)+14,m.z);s.scale.set(83,10.4,1);s.renderOrder=10;labelSprites.push(s);labelGroup.add(s);}}
 for(const[key,b]of batches){const m=own(new THREE.InstancedMesh(b.geo,b.material,b.items.length));m.name=key;for(let i=0;i<b.items.length;i++){const[x,y,z,w,h,d,a,c]=b.items[i];dummy.position.set(x,y,z);dummy.rotation.set(0,a,0);dummy.scale.set(w,h,d);dummy.updateMatrix();m.setMatrixAt(i,dummy.matrix);m.setColorAt(i,color.set(c));}m.instanceMatrix.needsUpdate=true;m.instanceColor.needsUpdate=true;m.computeBoundingSphere();b.parent.add(m);instances.push(m);}
 detailGroup.visible=detail!=='low';
 const spawnPoints=[];
 for(const r of layout.roads.filter(r=>r.kind==='rama'||r.kind==='arterial'||(r.kind==='collector'&&r.width>=20))){const len=lengthOf(r.points);for(const t of[.19,.44,.68,.87]){const p=pointAlong(r.points,len*t),off=r.kind==='rama'?-8:-r.width*.23,x=p.x-p.dz*off,z=p.z+p.dx*off;if(!isBlocked(x,z,2)&&onRoad(x,z,1))spawnPoints.push({x,y:.02,z,yaw:Math.atan2(-p.dx,-p.dz),road:r.name});}}
 if(!spawnPoints.length&&roadSegments.length){const s=roadSegments[0];spawnPoints.push({x:(s.a[0]+s.b[0])/2,y:.02,z:(s.a[1]+s.b[1])/2,yaw:Math.atan2(s.a[0]-s.b[0],s.a[1]-s.b[1])});}
 if(transportMap){spawnPoints.length=0;spawnPoints.push(...transportMap.spawnPoints);}
 const medianPolys=(terrain?.groups||[]).filter(g=>/median/.test(g.kind)).flatMap(g=>g.polygons.map(p=>({...p,aabb:bounds(p.outer)}))),nearMedians=grid(medianPolys);
 const isMedian=(x,z)=>nearMedians(x,z).some(p=>inside(x,z,p.outer)&&!(p.holes||[]).some(h=>inside(x,z,h)));
 return{group,layout,terrain,roadGroup,buildingGroup,natureGroup,propGroup,labelGroup,detailGroup,colliders,roadSegments,spawnPoints,spawn:spawnPoints[0]||{x:0,y:.02,z:0,yaw:0},
  stats:{transport:transportMap?.stats,central:centralModel?.stats,buildings:layout.buildings.length,roads:layout.roads.length,areas:layout.areas.length,markers:layout.markers.length,terrainTriangles,terrainMeshes:terrainCells.size,instanceBatches:instances.length,trees:treeCount,lamps:lampCount},
  isBlocked,isWater:(x,z,y=0)=>y<1&&!transportMap?.getSurface(x,z,y,{requireRoad:true})&&isWater(x,z),isMedian,isDrivable:(x,z,margin=0,y=0)=>!isBlocked(x,z,margin,y,2)&&(transportMap?transportMap.isDrivable(x,z,margin,y):(onRoad(x,z,margin)&&!isMedian(x,z))),getGroundHeight:(x,z,currentY=0)=>transportMap?(transportMap.getSurface(x,z,currentY)?.height??null):0,getRoadSurface:(x,z,currentY=0,opts={})=>transportMap?.getSurface(x,z,currentY,opts)||null,transport:transportMap,navigationGraph:transportMap?.navigationGraph||null,queryColliders:(x,z,r=15)=>[...nearBuildings(x,z,r),...(transportMap?.queryColliders(x,z,r)||[])],latLonToWorld:(a,b)=>latLonToWorld(a,b,layout),worldToLatLon:(a,b)=>worldToLatLon(a,b,layout),
  setLabelsVisible:v=>{labelGroup.visible=!!v;},setDetail:v=>{detailGroup.visible=v!=='low';},
  dispose(){if(disposed)return;disposed=true;transportMap?.dispose();centralModel?.dispose();group.removeFromParent();for(const r of owned)r.dispose?.();group.clear();owned.clear();},
 };
}
// Optional OSM import retains exact way geometry. Missing heights are estimates.
export const OSM_BBOX=[13.644,100.407,13.683,100.458];
export function overpassQuery(bbox=OSM_BBOX){const b=bbox.join(',');return`[out:json][timeout:60];(way[highway](${b});way[building](${b});way[natural=water](${b});way[leisure=park](${b}););out geom;`;}
export async function fetchOSM({bbox=OSM_BBOX,signal}={}){let err;for(const endpoint of['https://overpass-api.de/api/interpreter','https://overpass.kumi.systems/api/interpreter'])try{const r=await fetch(endpoint+'?data='+encodeURIComponent(overpassQuery(bbox)),{signal});if(!r.ok)throw Error('HTTP '+r.status);return await r.json();}catch(e){err=e;if(signal?.aborted)throw e;}throw err;}
export function layoutFromOSM(json,base=MAP_LAYOUT){
 if(!Array.isArray(json?.elements))throw Error('ต้องเป็น Overpass JSON ที่มี elements');
 if(json.elements.length>70000)throw Error('ข้อมูลใหญ่เกินไป กรุณาเลือกพื้นที่เล็กลง');
 const buildings=[],roads=[],areas=[],markers=[],box=base.bounds;
 const protectedBuildings=base.transport?base.buildings.filter(b=>CENTRAL_REPLACED_BUILDINGS.includes(b.name)):[];
 const protectedBounds=protectedBuildings.map(b=>bounds(footprint(b)));
 for(const e of json.elements){
  if(e.type!=='way'||!e.geometry?.length||e.geometry.length>20000)continue;
  const t=e.tags||{},p=e.geometry.filter(g=>Number.isFinite(g.lat)&&Number.isFinite(g.lon)).map(g=>{const q=latLonToWorld(g.lat,g.lon,base);return[q.x,q.z];});
  if(p.length<2)continue;const b=bounds(p);if(b[2]<box[0]||b[0]>box[2]||b[3]<box[1]||b[1]>box[3])continue;const name=t['name:th']||t.name||'';
  // Keep the researched, connected multi-level network when updating buildings.
  if(t.highway){if(!base.transport&&!['footway','path','steps','cycleway','proposed','construction'].includes(t.highway)){const lanes=parseInt(t.lanes)||2;roads.push({name,points:p,width:clamp(parseFloat(t.width)||lanes*3.2,3,45),kind:['trunk','primary','secondary','tertiary'].includes(t.highway)?'collector':'local',lanes});}continue;}
  if(p.length<4||Math.hypot(p[0][0]-p.at(-1)[0],p[0][1]-p.at(-1)[1])>1)continue;p.pop();
  if(t.building){if(protectedBounds.some(a=>b[0]<a[2]+2&&b[2]>a[0]-2&&b[1]<a[3]+2&&b[3]>a[1]-2))continue;const x=(b[0]+b[2])/2,z=(b[1]+b[3])/2,h=clamp(parseFloat(t.height)||parseFloat(t['building:levels'])*3.2||8,3,150);buildings.push({name,x,z,w:b[2]-b[0],d:b[3]-b[1],h,points:p,kind:'osm',color:'#bbc0b8',osmId:e.id});if(name&&markers.length<36)markers.push({name,x,z,kind:'osm',verified:true});}
  else if(t.natural==='water'||t.leisure==='park')areas.push({name,points:p,kind:t.natural==='water'?'water':'park'});
 }
 if(!buildings.length)throw Error('ไม่พบอาคารแบบ way ในกรอบแมพ กรุณาใช้ Overpass JSON ที่มี geometry');
 buildings.push(...protectedBuildings);
 if(base.transport)markers.unshift(...base.markers.filter(m=>m.name==='เซ็นทรัล พระราม 2'||m.kind==='junction'));
 return{...base,name:'OSM buildings / Bang Khun Thian',roads:base.transport?base.roads:roads,buildings,areas:areas.length?areas:base.areas,markers,parking:[],bridges:base.bridges||[],source:'OpenStreetMap building ways; heights inferred where absent; researched v3 transport retained'};
}
