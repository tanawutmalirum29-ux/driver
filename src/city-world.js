import * as THREE from "three";
import { cityMap, roadSegments, cityAnchors, nearestRoad, otherStreetAt, sidewalkRuns } from "./city-map.js";

// Street-level detail is instanced by material in spatial chunks. A phone only
// submits the neighbourhood around the player, rather than the entire city.
const CHUNK = 384;
const shopNames = ["ข้าวแกง", "ร้านกาแฟ", "ก๋วยเตี๋ยว", "อาหารตามสั่ง", "ร้านยา", "ร้านหนังสือ",
  "ผลไม้สด", "ซ่อมจักรยาน", "ข้าวมันไก่", "เบเกอรี่", "ตลาดสด", "ร้านดอกไม้"];
function texture(width,height,paint) {
  const canvas=document.createElement("canvas");canvas.width=width;canvas.height=height;
  paint(canvas.getContext("2d"),width,height);
  const map=new THREE.CanvasTexture(canvas);map.colorSpace=THREE.SRGBColorSpace;
  map.anisotropy=2;return map;
}
function facade(kind) {
  return texture(128,256,(c,w,h)=>{
    c.fillStyle=kind==="tower"?"#91a3ae":"#ddd5c4";c.fillRect(0,0,w,h);
    const columns=kind==="tower"?7:4,rows=kind==="shophouse"?5:10;
    const cw=w/columns,rh=h/rows;
    for(let r=0;r<rows;r++) for(let col=0;col<columns;col++) {
      const lit=(r*11+col*7)%9<2;
      c.fillStyle=lit?"#d4caa4":kind==="tower"?"#566e7e":"#51686b";
      c.fillRect(col*cw+2,r*rh+4,cw-4,rh-7);
      c.fillStyle=lit?"#e9d6a6":"#7d9398";
      c.fillRect(col*cw+3,r*rh+5,cw-6,2);
      if(kind!=="tower") {
        c.fillStyle="#c3c1b9";c.fillRect(col*cw,r*rh+rh-3,cw,3);
        c.fillStyle="#424f50";c.fillRect(col*cw+3,r*rh+rh-9,cw-6,2);
      }
    }
    if(kind==="shophouse") {
      c.fillStyle="#4e6764";c.fillRect(2,h-45,w-4,43);
      for(let x=9;x<w;x+=13){c.fillStyle="#d6cfb3";c.fillRect(x,h-42,2,40);}
    }
  });
}
class CityBatches {
  constructor(parent,materials,geometries) {this.parent=parent;this.materials=materials;this.geometries=geometries;this.chunks=new Map();}
  chunk(x,z) {
    const gx=Math.floor(x/CHUNK),gz=Math.floor(z/CHUNK),key=gx+":"+gz;
    if(!this.chunks.has(key)) {
      const group=new THREE.Group();group.name="city-chunk-"+key;this.parent.add(group);
      this.chunks.set(key,{group,x:(gx+.5)*CHUNK,z:(gz+.5)*CHUNK,batches:new Map(),signs:[]});
    }
    return this.chunks.get(key);
  }
  put(geo,mat,x,y,z,w,h,d,color,yaw=0,pitch=0) {
    const chunk=this.chunk(x,z),key=geo+":"+mat;
    if(!chunk.batches.has(key))chunk.batches.set(key,{geo,mat,entries:[]});
    chunk.batches.get(key).entries.push({x,y,z,w,h,d,color,yaw,pitch});
  }
  box(x,y,z,w,h,d,color,yaw=0,mat="solid") {this.put("box",mat,x,y,z,w,h,d,color,yaw);}
  line(a,b,y,width,height,color,mat="solid") {
    const dx=b.x-a.x,dz=b.z-a.z;
    this.box((a.x+b.x)/2,y,(a.z+b.z)/2,width,height,Math.hypot(dx,dz),color,Math.atan2(dx,dz),mat);
  }
  sign(label,x,y,z,w,h,yaw=0,style="road") {this.chunk(x,z).signs.push({label,x,y,z,w,h,yaw,style});}
  flush(signMaterial,atlas) {
    const dummy=new THREE.Object3D(),color=new THREE.Color();
    for(const chunk of this.chunks.values()) {
      for(const {geo,mat,entries} of chunk.batches.values()) {
        const mesh=new THREE.InstancedMesh(this.geometries[geo],this.materials[mat],entries.length);
        entries.forEach((e,i)=>{
          dummy.position.set(e.x,e.y,e.z);dummy.rotation.set(e.pitch,e.yaw,0,"YXZ");dummy.scale.set(e.w,e.h,e.d);dummy.updateMatrix();
          mesh.setMatrixAt(i,dummy.matrix);mesh.setColorAt(i,color.set(e.color));
        });
        mesh.castShadow=false;mesh.receiveShadow=false;mesh.computeBoundingSphere();mesh.matrixAutoUpdate=false;
        chunk.group.add(mesh);
      }
      chunk.batches.clear();
      if(chunk.signs.length) {
        const positions=[],uvs=[];
        for(const s of chunk.signs) {
          const rect=atlas.get(s.style+":"+s.label),co=Math.cos(s.yaw),si=Math.sin(s.yaw);
          for(const [u,v] of [[0,0],[1,0],[1,1],[0,0],[1,1],[0,1]]) {
            const x=(u-.5)*s.w;
            positions.push(s.x+co*x,s.y+(v-.5)*s.h,s.z-si*x);
            uvs.push(rect.u+u*rect.w,rect.v+v*rect.h);
          }
        }
        const geometry=new THREE.BufferGeometry();
        geometry.setAttribute("position",new THREE.Float32BufferAttribute(positions,3));
        geometry.setAttribute("uv",new THREE.Float32BufferAttribute(uvs,2));
        geometry.computeVertexNormals();geometry.computeBoundingSphere();
        const mesh=new THREE.Mesh(geometry,signMaterial);mesh.matrixAutoUpdate=false;chunk.group.add(mesh);
      }
    }
  }
}
function makeSignAtlas(batches) {
  const labels=new Map();
  for(const chunk of batches.chunks.values()) for(const s of chunk.signs)labels.set(s.style+":"+s.label,s);
  const columns=4,cellW=384,cellH=96,rows=Math.max(1,Math.ceil(labels.size/columns)),atlas=new Map();
  const map=texture(columns*cellW,rows*cellH,(c,w,h)=>{
    let i=0;
    for(const [key,s] of labels) {
      const x=(i%columns)*cellW,y=Math.floor(i/columns)*cellH;
      const palettes={stop:["#ae3433","#fff6df"],crossing:["#276088","#fff7d9"],road:["#244c46","#f2efdc"],shop:["#963d32","#fff1cc"],cafe:["#345e60","#f2e7c4"],station:["#256746","#ffffff"],landmark:["#7d5634","#ffedb7"]};
      const [bg,fg]=palettes[s.style]??palettes.road;
      c.fillStyle=bg;c.fillRect(x,y,cellW,cellH);
      c.strokeStyle=fg;c.lineWidth=2;c.strokeRect(x+6,y+6,cellW-12,cellH-12);
      c.fillStyle=fg;c.textAlign="center";c.textBaseline="middle";
      c.font="600 34px NotoThai, sans-serif";
      c.fillText(s.label,x+cellW/2,y+cellH*.47,cellW-24);
      if(s.style==="road"||s.style==="station"){
        c.font="12px sans-serif";c.globalAlpha=.8;c.fillText(s.style==="station"?"BANGKOK CITY RAIL":"KRUNG THEP MAHA NAKHON",x+cellW/2,y+cellH*.81);c.globalAlpha=1;
      }
      atlas.set(key,{u:(x+1)/w,v:1-(y+cellH-1)/h,w:(cellW-2)/w,h:(cellH-2)/h});i++;
    }
  });
  return {map,atlas};
}
function pointOn(s,t,offset=0) {return {x:s.ax+s.dx*t+s.nx*offset,z:s.az+s.dz*t+s.nz*offset};}

export function createCityWorld(parentScene, asphalt) {
  const group=new THREE.Group();group.name="bangkok-city";parentScene.add(group);
  const maps={tower:facade("tower"),apartment:facade("apartment"),shophouse:facade("shophouse")};
  const materials={
    road:new THREE.MeshLambertMaterial({map:asphalt, color:0xf0f1ed}),
    solid:new THREE.MeshLambertMaterial({color:0xffffff}),
    tower:new THREE.MeshLambertMaterial({map:maps.tower,color:0xffffff,emissiveMap:maps.tower,emissive:0xffdeaa,emissiveIntensity:.03}),
    apartment:new THREE.MeshLambertMaterial({map:maps.apartment,color:0xffffff,emissiveMap:maps.apartment,emissive:0xffd49b,emissiveIntensity:.02}),
    shophouse:new THREE.MeshLambertMaterial({map:maps.shophouse,color:0xffffff,emissiveMap:maps.shophouse,emissive:0xffc77a,emissiveIntensity:.02}),
    glow:new THREE.MeshBasicMaterial({color:0xffffff}),
    water:new THREE.MeshPhongMaterial({color:0xffffff,shininess:65,specular:0x728c8b}),
  };
  // Sample in street metres so connected and differently sized instanced
  // strips (including their circular ends) meet without stretched asphalt.
  materials.road.onBeforeCompile = shader => {
    shader.vertexShader = shader.vertexShader.replace("#include <uv_vertex>",
      "#include <uv_vertex>\n vMapUv = (instanceMatrix * vec4(position, 1.0)).xz / 5.4;");
  };
  const geometries={box:new THREE.BoxGeometry(1,1,1),foliage:new THREE.IcosahedronGeometry(1,1),
    cone:new THREE.ConeGeometry(1,1,6),cylinder:new THREE.CylinderGeometry(1,1,1,10)};
  const batches=new CityBatches(group,materials,geometries);
  const {bounds}=cityMap;
  // A quiet soil tone behind the detailed streets avoids the former fenced
  // training-ground look. Every park adds its own lawn and pedestrian paths.
  const ground=new THREE.Mesh(new THREE.PlaneGeometry(bounds.maxX-bounds.minX,bounds.maxZ-bounds.minZ),
    new THREE.MeshLambertMaterial({color:0xaca99a}));
  ground.rotation.x=-Math.PI/2;ground.position.set((bounds.minX+bounds.maxX)/2,-.28,(bounds.minZ+bounds.maxZ)/2);
  group.add(ground);
  // River ribbons meet through overlapping end disks. Ground-level bridges
  // share the exact drivable width used by the collision and navigation model.
  cityMap.river.forEach((p,i)=>{
    if(i)batches.line(cityMap.river[i-1],p,-.16,cityMap.riverWidth,.10,"#6d8e8d","water");
    batches.put("cylinder","water",p.x,-.16,p.z,cityMap.riverWidth/2,.10,cityMap.riverWidth/2,"#6d8e8d");
  });
  const mainSegments=roadSegments.filter(s=>s.road.kind!=="soi");
  for(const s of roadSegments) {
    const r=s.road,isMain=r.kind!=="soi",half=r.width/2,sidewalk=isMain?3.2:1.5;
    batches.line({x:s.ax,z:s.az},{x:s.bx,z:s.bz},-.06,r.width+sidewalk*2,.08,"#b9b6a9");
    batches.line({x:s.ax,z:s.az},{x:s.bx,z:s.bz},.032,r.width,.08,r.bridge?"#cad0d0":"#f0f0e9","road");
    for (const side of [-1,1]) {
      for (const [start,end] of sidewalkRuns(s,side,sidewalk)) {
        batches.line(pointOn(s,start,side*(half+sidewalk/2)),pointOn(s,end,side*(half+sidewalk/2)),
          .035,sidewalk,.14,"#b9b6a9");
        if (isMain) batches.line(pointOn(s,start,side*(half+.12)),pointOn(s,end,side*(half+.12)),
          .14,.20,.20,"#e8e1cc");
      }
    }
    // Circular road joints prevent visible cracks where two geographic segments
    // meet at an angle; the capsule matches the collision model at junctions.
    {
      batches.put("cylinder","road",s.ax,.035,s.az,half,.085,half,"#f0f0e9");
      batches.put("cylinder","road",s.bx,.035,s.bz,half,.085,half,"#f0f0e9");
    }
    for(let distance=10;distance<s.length-8;distance+=isMain?9:13) {
      const t=distance/s.length,p=pointOn(s,t),length=isMain?4.5:3;
      // Keep junction boxes clean. Minor road markings remain subordinate.
      if(isMain) {
        for(const offset of [-.18,.18]) {
          const q=pointOn(s,t,offset);batches.box(q.x,.084,q.z,.1,.012,length,"#e6c36a",Math.atan2(s.dx,s.dz));
        }
        if(r.width>=22) for(const offset of [-r.width*.25,r.width*.25]) {
          const q=pointOn(s,t,offset);batches.box(q.x,.085,q.z,.10,.012,length,"#ede9d8",Math.atan2(s.dx,s.dz));
        }
      } else batches.box(p.x,.085,p.z,.08,.012,length,"#c1bc9c",Math.atan2(s.dx,s.dz));
    }
    if(!isMain)continue;
    // Short red-and-white curb runs at the ends are visually familiar without
    // implying a surveyed parking rule for this simplified street network.
    for(const side of [-1,1]) {
      for(let at=5;at<Math.min(s.length-5,29);at+=5) {
        const p=pointOn(s,at/s.length,side*(half+.13));
        if(otherStreetAt(s,p.x,p.z,1.5))continue;
        batches.box(p.x,.15,p.z,.22,.22,2.3,"#ac4d42",Math.atan2(s.dx,s.dz));
      }
      for(let at=25;at<s.length-16;at+=47) {
        const p=pointOn(s,at/s.length,side*(half+2.6));
        if(otherStreetAt(s,p.x,p.z,1))continue;
        batches.box(p.x,3.5,p.z,.16,7,.16,"#4d5957");
        const q=pointOn(s,at/s.length,side*(half+.7));
        batches.line(p,q,7.03,.12,.14,"#4d5957");
        batches.box(q.x,6.96,q.z,.65,.1,1.25,"#ffe8ad",Math.atan2(s.dx,s.dz),"glow");
        if(at%3<1) {
          // Compact green trees in sidewalk pockets, away from the carriageway.
          const tree=pointOn(s,(at+9)/s.length,side*(half+2.2));
          batches.box(tree.x,1.8,tree.z,.24,3.6,.24,"#75654c");
          batches.put("foliage","solid",tree.x,4.2,tree.z,2,2.5,2,"#71896a");
        }
      }
      if(r.bridge) {
        const a=pointOn(s,0,side*(half+2.4)),b=pointOn(s,1,side*(half+2.4));
        batches.line(a,b,.56,.4,1.1,"#bbc2ba");
        batches.line(a,b,1.1,.22,.14,"#616e6e");
      }
    }
    const sign=pointOn(s,.16,half+1.8),yaw=Math.atan2(s.dx,s.dz);
    if(s.length>45 && !otherStreetAt(s,sign.x,sign.z,1)) {
      batches.box(sign.x,2.7,sign.z,.1,5.4,.1,"#586963");
      batches.sign(r.name,sign.x,5.0,sign.z,5.5,1.28,yaw,"road");
    }
    if(r.rail) {
      // This simplified viaduct uses roadside supports so centre-line route
      // guidance never silently directs the player into a concrete pier.
      batches.line({x:s.ax,z:s.az},{x:s.bx,z:s.bz},9.1,6.1,.8,"#b4b9b1");
      for(const offset of [-2.6,2.6])batches.line(pointOn(s,0,offset),pointOn(s,1,offset),9.8,.30,.7,"#899694");
      for(let at=14;at<s.length;at+=40) {
        for(const side of [-1,1]) {
          const p=pointOn(s,at/s.length,side*(half+2.6));
          if(otherStreetAt(s,p.x,p.z,1))continue;
          batches.box(p.x,4.2,p.z,.65,8.4,.9,"#aab1a7");
        }
        const p=pointOn(s,at/s.length);batches.box(p.x,8.4,p.z,r.width+5.8,.55,1.3,"#a5afa7",Math.atan2(s.dx,s.dz));
      }
    }
  }
  for (const {a,b,width,color} of cityMap.details.beams) {
    const dx=b.x-a.x, dy=b.y-a.y, dz=b.z-a.z;
    batches.put("box","solid",(a.x+b.x)/2,(a.y+b.y)/2,(a.z+b.z)/2,
      width,width,Math.hypot(dx,dy,dz),color,Math.atan2(dx,dz),-Math.atan2(dy,Math.hypot(dx,dz)));
  }
  for (const {x,y,z} of cityMap.details.lanterns) {
    batches.put("foliage","glow",x,y,z,.43,.5,.43,"#db5140");
    batches.put("cylinder","solid",x,y-.49,z,.14,.12,.14,"#dca944");
    batches.box(x,y-.66,z,.065,.32,.065,"#d4a351");
  }
  for (const p of cityMap.paint) batches.box(p.x, .115, p.z, p.w, .012, p.d, p.color, -p.yaw);
  for (const s of cityMap.signs) {
    batches.box(s.x, 1.35, s.z, .07, 2.7, .07, "#657169");
    batches.sign(s.label, s.x, 2.5, s.z, 1.4, .65, -s.yaw, s.style);
  }
  const awnings=["#b8654a","#36797a","#c7a75e","#6e7f63","#8a4f56"];
  cityMap.buildings.forEach((b,i)=>{
    batches.box(b.x,b.h/2,b.z,b.w,b.h,b.d,b.color,b.rotation,b.kind);
    batches.box(b.x,b.h+.18,b.z,b.w+.45,.4,b.d+.45,"#aaa99c",b.rotation);
    if(b.kind==="tower") {
      batches.box(b.x,b.h+1.7,b.z,b.w*.37,3,b.d*.48,"#78878b",b.rotation);
      batches.box(b.x,b.h+5,b.z,.15,5,.15,"#778581");
    } else if(b.kind==="shophouse") {
      const co=Math.cos(b.rotation),si=Math.sin(b.rotation),front=b.front??1;
      const x=b.x+si*(b.d/2+.65)*front,z=b.z+co*(b.d/2+.65)*front;
      batches.box(x,3.05,z,b.w+1,.22,1.6,awnings[i%awnings.length],b.rotation);
      batches.sign(shopNames[i%shopNames.length],x,3.85,z,b.w*.85,.87,b.rotation+(front<0?Math.PI:0),i%3===0?"cafe":"shop");
      if(i%3===0) {
        const tx=x+Math.cos(b.rotation)*b.w*.3,tz=z-Math.sin(b.rotation)*b.w*.3;
        batches.box(tx,.6,tz,.8,1.2,.7,"#b49b75",b.rotation);
        batches.put("foliage","solid",tx,1.4,tz,.65,.8,.65,"#708b58");
      }
    } else if(i%2===0) {
      batches.box(b.x+b.w*.2,b.h+.7,b.z,2.2,1.1,1.4,"#bac2bb",b.rotation);
    }
  });
  function tree(x,z,h=7) {
    const road = nearestRoad(x,z);
    if (road.distance <= road.road.width/2+1.5) return;
    batches.box(x,h*.28,z,.35,h*.56,.35,"#786a51");
    batches.put("foliage","solid",x,h*.73,z,h*.34,h*.40,h*.34,"#6d8c61");
  }
  for(const park of cityMap.parks) {
    batches.box(park.x,-.14,park.z,park.w,.10,park.d,"#779664");
    batches.box(park.x,-.075,park.z,park.w-5,.025,3,"#d9d1ac");
    batches.box(park.x,-.075,park.z,3,.025,park.d-5,"#d9d1ac");
    for(let x=-park.w/2+7;x<park.w/2;x+=13)for(const z of [-park.d/2+7,park.d/2-7])tree(park.x+x,park.z+z,5.5+(x%4)*.3);
    for(let z=-park.d/2+20;z<park.d/2-10;z+=19)for(const x of [-park.w/2+8,park.w/2-8])tree(park.x+x,park.z+z,7.2);
    for(const offset of [-.27,.27]) {
      batches.box(park.x+park.w*offset,.47,park.z+4,3,.13,.72,"#8b7555");
      batches.box(park.x+park.w*offset,.85,park.z+4.35,3,.65,.12,"#7f6b50");
    }
    batches.sign(park.name,park.x,2.5,park.z+park.d/2+1,7,1.5,0,"station");
  }
  for(const d of cityMap.districts) {
    const forward={x:Math.sin(d.yaw),z:-Math.cos(d.yaw)},right={x:Math.cos(d.yaw),z:Math.sin(d.yaw)};
    const x=d.x+forward.x*32+right.x*13,z=d.z+forward.z*32+right.z*13;
    batches.box(x,3,z,.16,6,.16,"#526b62");
    batches.sign(d.name,x,5.6,z,6.5,1.5,-d.yaw,"road");
  }
  // Distinct silhouettes keep old town, the river and the business district
  // legible from the map and at street level. These are original simplified
  // models rather than copies of architectural plans.
  for(const l of cityMap.landmarks) {
    const {x,z,h}=l;
    if(["temple","pagoda","prang"].includes(l.kind)) {
      batches.box(x,1,z,14,2,14,"#cbbd9a");
      if(l.kind==="temple") {
        batches.box(x,5,z,12,8,9,"#e9ddbf");
        for(let i=0;i<3;i++)batches.put("cone","solid",x,11+i*3.2,z,11-i*2,5,8-i*1.3,i%2?"#d6b25b":"#b7553c",Math.PI/6);
        batches.put("cone","solid",x,22,z,.65,8,.65,"#d8b358");
      } else {
        for(let i=0;i<7;i++) {
          const y=2+i*h*.105,r=7.6-i*.9;
          batches.put("cylinder","solid",x,y,z,r,h*.08,r,l.kind==="prang"?"#ddd2b6":"#bfa467");
          batches.put("cone","solid",x,y+h*.05,z,r,h*.12,r,l.kind==="prang"?"#e6d9bc":"#d3b15d");
        }
        batches.put("cone","solid",x,h*.87,z,2,h*.3,2,"#d6b969");
      }
    } else if(l.kind==="pixel-tower") {
      batches.box(x,h/2,z,15,h,15,"#a6c5cb",0,"tower");
      for(let i=2;i<13;i++){
        const angle=i*.6;batches.box(x+Math.cos(angle)*6,h*(i/14),z+Math.sin(angle)*6,6,7,6,"#536f7b");
      }
      batches.box(x,h+1,z,17,2,17,"#99a8aa");
    } else if(l.kind==="obelisk"||l.kind==="monument") {
      batches.put("cylinder","solid",x,1,z,8,2,8,"#b7b6a8");
      if(l.kind==="obelisk")batches.put("cone","solid",x,h/2+2,z,2.3,h,2.3,"#cdc9b8");
      else for(const [a,b]of[[-5,-5],[5,-5],[-5,5],[5,5]])batches.box(x+a,h/2,z+b,2,h,2,"#d5d1bd");
    } else if(l.kind==="gate") {
      for(const dx of [-5,5])batches.box(x+dx,4,z,1.1,8,1.1,"#b3523d");
      batches.box(x,8,z,13,1.2,2.5,"#b5523d");batches.put("cone","solid",x,10,z,9,4,3,"#c89b4c",Math.PI/6);
    } else if(l.kind==="market") {
      for(let a=-12;a<=12;a+=6)for(let b=-9;b<=9;b+=6) {
        batches.box(x+a,1.2,z+b,4,2.4,4,"#b99b79");
        batches.put("cone","solid",x+a,3.3,z+b,3.8,1.8,3.8,awnings[Math.abs(a+b)%awnings.length],Math.PI/4);
      }
    } else {
      batches.box(x,h/2,z,30,h,24,"#e0d8c4",0,"tower");
      batches.box(x,h+.35,z,32,.7,26,"#c7c6bc");
      for(let i=-12;i<=12;i+=4)batches.box(x+i,3,z+12.5,.4,6,.7,"#d9ccaf");
    }
    batches.sign(l.name,x,4.5,z+18,9.5,1.7,0,"landmark");
  }
  // BTS-style stations are recognisable overhead canopies, leaving the normal
  // road network and footways underneath usable.
  const stations=["siam","asok","phromphong","ari","mochit","chongnonsi","wongBts"];
  for(const id of stations) {
    const p=cityAnchors[id],segment=mainSegments.find(s=>s.road.rail&&Math.hypot(s.ax-p.x,s.az-p.z)<1)??mainSegments.find(s=>s.road.rail&&Math.hypot(s.bx-p.x,s.bz-p.z)<1);
    if(!segment)continue;
    const yaw=Math.atan2(segment.dx,segment.dz);
    batches.box(p.x,10.1,p.z,11,.55,32,"#c0c6b9",yaw);
    batches.box(p.x,14,p.z,12,.35,34,"#9caea8",yaw);
    for(const side of [-1,1])for(const at of [-12,0,12]) {
      const dx=Math.cos(yaw)*side*4.7+Math.sin(yaw)*at,dz=-Math.sin(yaw)*side*4.7+Math.cos(yaw)*at;
      batches.box(p.x+dx,12,p.z+dz,.2,4,.2,"#7f9390");
    }
    const name=cityMap.districts.find(d=>id.includes(d.id))?.name??({asok:"อโศก",phromphong:"พร้อมพงษ์",mochit:"หมอชิต",chongnonsi:"ช่องนนทรี",wongBts:"วงเวียนใหญ่"}[id]??"รถไฟฟ้า");
    batches.sign(name,p.x+Math.cos(yaw)*5.8,12,p.z-Math.sin(yaw)*5.8,8,1.6,yaw+Math.PI/2,"station");
  }
  const {map:signMap,atlas}=makeSignAtlas(batches);
  const signMaterial=new THREE.MeshBasicMaterial({map:signMap,side:THREE.DoubleSide});
  batches.flush(signMaterial,atlas);
  // Moving trains and boats supply scale and city ambience without invisible
  // traffic collisions on the drivable road surface.
  const animated=new THREE.Group();group.add(animated);
  const train=new THREE.Group(),trainMat=new THREE.MeshLambertMaterial({color:0xe5e4d8});
  const accentMat=new THREE.MeshBasicMaterial({color:0x367b79});
  for(let i=0;i<3;i++) {
    const body=new THREE.Mesh(new THREE.BoxGeometry(2.7,2.7,9.2),trainMat);body.position.set(0,11.6,i*10);train.add(body);
    const stripe=new THREE.Mesh(new THREE.BoxGeometry(2.75,.8,8.9),accentMat);stripe.position.set(0,11.8,i*10);train.add(stripe);
  }
  animated.add(train);
  const trainSegments=mainSegments.filter(s=>["rama1","ploenchit","sukhumvit"].includes(s.road.id));
  const trainLength=trainSegments.reduce((sum,s)=>sum+s.length,0);
  const boat=new THREE.Group();
  const hull=new THREE.Mesh(new THREE.BoxGeometry(3,.8,10),new THREE.MeshLambertMaterial({color:0x705644}));hull.position.y=.3;boat.add(hull);
  const canopy=new THREE.Mesh(new THREE.BoxGeometry(2.8,.2,7),new THREE.MeshLambertMaterial({color:0xca9d62}));canopy.position.y=2;boat.add(canopy);animated.add(boat);
  const rainCount=500,rainPositions=new Float32Array(rainCount*6),rainSeeds=[];
  let rainSeed=91;const rand=()=>{rainSeed=(Math.imul(rainSeed,1664525)+1013904223)>>>0;return rainSeed/4294967296;};
  for(let i=0;i<rainCount;i++)rainSeeds.push([rand()*80-40,rand()*30,rand()*80-40]);
  const rainGeo=new THREE.BufferGeometry();rainGeo.setAttribute("position",new THREE.BufferAttribute(rainPositions,3));
  const rainMaterial=new THREE.LineBasicMaterial({color:0xd0e0e7,transparent:true,opacity:.33,depthWrite:false});
  const rain=new THREE.LineSegments(rainGeo,rainMaterial);rain.frustumCulled=false;rain.visible=false;group.add(rain);
  let atmosphere="daylight",lastChunkKey="",lastTime=0;
  function setAtmosphere(name) {
    atmosphere=["daylight","sunset","night","rain"].includes(name)?name:"daylight";
    const night=atmosphere==="night",sunset=atmosphere==="sunset",wet=atmosphere==="rain";
    materials.tower.emissiveIntensity=night?.58:sunset?.12:.03;
    materials.apartment.emissiveIntensity=night?.42:sunset?.10:.02;
    materials.shophouse.emissiveIntensity=night?.36:sunset?.10:.02;
    materials.solid.color.set(wet?0xc5ced2:night?0xb6c7d3:0xffffff);
    materials.road.color.set(wet?0xa1b1b5:0xf0f1ed);
    materials.glow.color.set(night?0xfff1c7:0xd8d7bd);
    materials.water.color.set(night?0x3c6471:wet?0x6e838c:sunset?0xc3b0a2:0xffffff);
    signMaterial.color.set(night?0xe5d7b4:0xffffff);rain.visible=wet;
  }
  setAtmosphere(atmosphere);
  return {
    group,
    setAtmosphere,
    update({x=0,z=0,time=0,quality=1,atmosphere:requested}={}) {
      if(requested&&requested!==atmosphere)setAtmosphere(requested);
      const radius=[520,780,1080][Math.max(0,Math.min(2,quality))]??780;
      const chunkKey=Math.floor(x/70)+":"+Math.floor(z/70)+":"+quality;
      if(chunkKey!==lastChunkKey) {
        for(const chunk of batches.chunks.values())chunk.group.visible=Math.hypot(x-chunk.x,z-chunk.z)<radius+CHUNK*.71;
        lastChunkKey=chunkKey;
      }
      let travel=(time*12)%trainLength;
      for(const s of trainSegments) {
        if(travel>s.length){travel-=s.length;continue;}
        train.position.set(s.ax+s.dx*travel/s.length,0,s.az+s.dz*travel/s.length);
        train.rotation.y=Math.atan2(s.dx,s.dz);break;
      }
      const river=cityMap.river,cycle=(time*.008)%1,section=cycle*(river.length-1),i=Math.floor(section),t=section-i;
      if(river[i+1]){const a=river[i],b=river[i+1];boat.position.set(a.x+(b.x-a.x)*t,0,a.z+(b.z-a.z)*t);boat.rotation.y=Math.atan2(b.x-a.x,b.z-a.z);}
      if(rain.visible&&time!==lastTime) {
        rainSeeds.forEach(([a,b,c],i)=>{
          const y=((b-time*13)%30+30)%30;
          rainPositions.set([x+a,y,z+c,x+a-.18,y+1.4,z+c+.18],i*6);
        });rainGeo.attributes.position.needsUpdate=true;
      }
      lastTime=time;
      return rain.visible || Math.hypot(train.position.x-x,train.position.z-z)<260 ||
        Math.hypot(boat.position.x-x,boat.position.z-z)<210;
    },
    dispose() {
      group.removeFromParent();
      const geometriesToDispose=new Set(),materialsToDispose=new Set(),texturesToDispose=new Set();
      group.traverse(o=>{if(o.geometry)geometriesToDispose.add(o.geometry);if(o.material)materialsToDispose.add(o.material);});
      for(const m of materialsToDispose){if(m.map)texturesToDispose.add(m.map);if(m.emissiveMap)texturesToDispose.add(m.emissiveMap);m.dispose();}
      for(const g of geometriesToDispose)g.dispose();for(const t of texturesToDispose)t.dispose();
    },
  };
}
