/**
 * Central Rama 2 – compact exterior reconstruction from primary photo references.
 * Signature pipe-screen façades: Imaginary Objects (completed project photographs).
 * Planted entrance/terraces: Archive Studio and Central Pattana 2025 photograph.
 * Overall dimensions and relative wing placement are fitted to the map's existing
 * plot, not surveyed/as-built dimensions. No remote assets or runtime fetches.
 */
export const CENTRAL_REPLACED_BUILDINGS = [
  'เซ็นทรัล พระราม 2', 'อาคารฝั่งตะวันตก', 'อาคารฝั่งตะวันออก'
];
export const CENTRAL_REFERENCE_URLS = [
  'https://www.imaginaryobjects.co/central-rama-ii',
  'https://www.imaginaryobjects.co/',
  'https://www.archivestudio.org/224-central-rama-2',
  'https://www.centralpattana.co.th/en/our-business/shopping-center/313/central-rama-2',
  'https://www.centralpattana.co.th/storage/shopping/event/2025/04/20250411-172627-12.jpg',
  'https://trustypm.co.th/en/project/centralplaza-rama-2-renovation/'
];

export function createCentralRama2(THREE, options = {}) {
  const originX = options.x ?? 126.18, originZ = options.z ?? -112.99;
  const includeWings = options.includeWings !== false;
  const group = new THREE.Group(); group.name = 'Central_Rama2_PhotoReferenced';
  group.position.set(originX, options.y ?? 0, originZ);
  group.userData = {
    landmark: 'Central Rama 2', references: CENTRAL_REFERENCE_URLS,
    provenance: 'Primary-photo-informed exterior, dimensions fitted to the existing map plot',
    replacedBuildings: CENTRAL_REPLACED_BUILDINGS.slice()
  };
  const owned = new Set(), batches = new Map(), buckets = new Map(), colliders = [];
  const own = obj => (owned.add(obj), obj);
  const tmp = new THREE.Object3D(), color = new THREE.Color();
  const box = own(new THREE.BoxGeometry(1, 1, 1));
  const pipe = own(new THREE.CylinderGeometry(.5, .5, 1, 6));
  const sphere = own(new THREE.IcosahedronGeometry(.5, 0));
  const solid = own(new THREE.MeshLambertMaterial({color: 0xffffff}));
  const vertexSolid = own(new THREE.MeshLambertMaterial({vertexColors: true}));
  const up = new THREE.Vector3(0, 1, 0);
  let triangleCount = 0, disposed = false;

  function texture(paint, w=256, h=256) {
    if (typeof document === 'undefined') return null;
    const cv = document.createElement('canvas'); cv.width=w; cv.height=h;
    paint(cv.getContext('2d'), w, h);
    const tex = own(new THREE.CanvasTexture(cv));
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.generateMipmaps = true; tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.magFilter = THREE.LinearFilter; tex.anisotropy = Math.min(options.maxAnisotropy || 4,4);
    return tex;
  }
  const glassTex = texture((c,w,h)=>{
    const gradient=c.createLinearGradient(0,0,w,h);gradient.addColorStop(0,'#72999b');gradient.addColorStop(.45,'#335c65');gradient.addColorStop(1,'#24434c');c.fillStyle=gradient;c.fillRect(0,0,w,h);
    for(let x=0;x<w;x+=32){c.fillStyle=x%64?'#a7c2bf30':'#9bb7b523';c.fillRect(x+2,2,28,h-4);c.fillStyle='#344f55';c.fillRect(x,0,2,h);}
    for(let y=0;y<h;y+=51){c.fillStyle='#78928f';c.fillRect(0,y,w,2);}
    c.fillStyle='#b2c6bf18';c.beginPath();c.moveTo(0,0);c.lineTo(w*.8,0);c.lineTo(w*.25,h);c.lineTo(0,h);c.closePath();c.fill();
  });
  const glass = own(new THREE.MeshLambertMaterial({color:0xffffff,...(glassTex?{map:glassTex}:{color:0x476b73})}));
  const stripeTex = texture((c,w,h)=>{
    c.fillStyle='#dedfda';c.fillRect(0,0,w,h);c.strokeStyle='#697675';c.lineWidth=10;
    for(let y=-h;y<h*2;y+=48){c.beginPath();c.moveTo(0,y);c.lineTo(w,y-h*.62);c.stroke();}
  });
  const stripe = own(new THREE.MeshLambertMaterial({color:0xffffff,...(stripeTex?{map:stripeTex}:{color:0xdedfd9})}));

  function tri(a,b,c,hex,bucket='solid',uv=null) {
    if(!buckets.has(bucket))buckets.set(bucket,{pos:[],color:[],uv:[]});
    const q=buckets.get(bucket);q.pos.push(...a,...b,...c);color.set(hex);
    for(let i=0;i<3;i++)q.color.push(color.r,color.g,color.b);
    q.uv.push(...(uv||[0,0,0,1,1,1]));triangleCount++;
  }
  function quad(a,b,c,d,hex,bucket='solid',uv=[0,0,0,1,1,1,1,0]) {
    tri(a,b,c,hex,bucket,uv.slice(0,6));tri(a,c,d,hex,bucket,[...uv.slice(0,2),...uv.slice(4,8)]);
  }
  function prism(points,y0,height,hex,frontGlass=false) {
    // points run counterclockwise in the XZ plane.
    const y1=y0+height;
    const t=THREE.ShapeUtils.triangulateShape(points.map(p=>new THREE.Vector2(p[0],-p[1])),[]);
    for(const ids of t){let[a,b,c]=ids.map(i=>points[i]);if((b[1]-a[1])*(c[0]-a[0])-(b[0]-a[0])*(c[1]-a[1])<0)[b,c]=[c,b];tri([a[0],y1,a[1]],[b[0],y1,b[1]],[c[0],y1,c[1]],hex);}
    for(let i=0;i<points.length;i++){const a=points[i],b=points[(i+1)%points.length],isFront=frontGlass&&a[1]>23&&b[1]>23;
      quad([a[0],y0,a[1]],[a[0],y1,a[1]],[b[0],y1,b[1]],[b[0],y0,b[1]],isFront?'#ffffff':hex,isFront?'glass':'solid');
    }
  }
  function add(name,geometry,x,y,z,w,h,d,hex,rotation=null) {
    const key=name;if(!batches.has(key))batches.set(key,{geometry,items:[]});
    batches.get(key).items.push({x,y,z,w,h,d,hex,rotation});
  }
  function cube(x,y,z,w,h,d,hex,rotation=null) { add('boxes',box,x,y,z,w,h,d,hex,rotation); }
  function beam(a,b,diameter,hex) {
    const delta=new THREE.Vector3(b[0]-a[0],b[1]-a[1],b[2]-a[2]);
    const h=delta.length();if(h<.001)return;
    const q=new THREE.Quaternion().setFromUnitVectors(up,delta.divideScalar(h));
    add('pipes',pipe,(a[0]+b[0])/2,(a[1]+b[1])/2,(a[2]+b[2])/2,diameter,h,diameter,hex,q);
  }
  function shrub(x,y,z,w,h,d,index=0){add('shrubs',sphere,x,y,z,w,h,d,['#527b4c','#6b8c50','#64884a','#779653'][((index%4)+4)%4]);}
  function roofCap(x,y,z,w,d,tilt=.045) {cube(x,y,z,w,.65,d,'#c7d0c9',new THREE.Quaternion().setFromEuler(new THREE.Euler(-tilt,0,0)));}
  function textSign(text,x,y,z,w,h,{bg='#426e71',fg='#f7f8ed',rotation=0}={}) {
    const t=texture((c,cw,ch)=>{
      c.fillStyle=bg;c.fillRect(0,0,cw,ch);c.fillStyle=fg;c.textAlign='center';c.textBaseline='middle';
      const lines=text.split('\n');c.font=`600 ${lines.length>1?72:78}px Arial,sans-serif`;
      lines.forEach((line,i)=>c.fillText(line,cw/2,ch*(i+.5)/lines.length,cw-32));
    },1024,text.includes('\n')?256:128);if(!t)return;
    const m=own(new THREE.MeshBasicMaterial({map:t})),g=own(new THREE.PlaneGeometry(w,h)),o=new THREE.Mesh(g,m);
    o.position.set(x,y,z);o.rotation.y=rotation;o.name='Sign_'+text.replace(/\n/g,'_');group.add(o);triangleCount+=2;
  }
  function collider(name,points,height){const world=points.map(p=>[p[0]+originX,p[1]+originZ]),xs=world.map(p=>p[0]),zs=world.map(p=>p[1]),aabb=[Math.min(...xs),Math.min(...zs),Math.max(...xs),Math.max(...zs)];colliders.push({type:'building',kind:'mall',name,points:world,aabb,x:(aabb[0]+aabb[2])/2,z:(aabb[1]+aabb[3])/2,w:aabb[2]-aabb[0],d:aabb[3]-aabb[1],angle:0,height,minY:options.y??0,maxY:(options.y??0)+height,provenance:'photo-informed fitted massing'});}
  const mainOutline=[[-82,-55.5],[86,-55.5],[86,33],[72,44],[52,49],[8,51],[-39,48],[-63,42],[-82,34]];
  prism(mainOutline,0,24.3,'#d4d7ce',true);
  // Upper retail/cinema mass steps back behind the lower curved façade.
  prism([[-73,-50],[71,-50],[71,17],[-73,17]],24.3,4.7,'#b9c4bf');
  cube(-2,29.35,-17,147,.6,70,'#a3b2af');
  // Roof plant and long skylights – low contrast, not a random flat slab.
  for(const x of[-49,-23,3,29,55]){cube(x,30.1,-28,13,1.2,11,'#889d9b');cube(x,30.8,-28,11,.2,8.5,'#667e80');}
  for(const x of[-36,19]){cube(x,29.75,-2,34,.5,4,'#65878a');for(let u=-15;u<=15;u+=5)cube(x+u,30.05,-2,.18,.16,4.2,'#becbc8');}

  function frontZ(x){
    const front=[[-82,34],[-63,42],[-39,48],[8,51],[52,49],[72,44],[86,33]];
    for(let i=1;i<front.length;i++){const a=front[i-1],b=front[i];if(x>=a[0]&&x<=b[0])return a[1]+(b[1]-a[1])*(x-a[0])/(b[0]-a[0]);}
    return 34;
  }
  // The road-facing pipe screen uses actual diagonal structural members,
  // following the architect's photographed self-supporting façade concept.
  for(let start=-86;start<62;start+=2.2){
    const x0=Math.max(-65,start),x1=Math.min(59,start+26);if(x1<=x0)continue;
    const cuts=[x0,...[-63,-39,8,52].filter(x=>x>x0&&x<x1),x1];
    for(let i=1;i<cuts.length;i++){
      const a=cuts[i-1],b=cuts[i],ya=8.2+(a-start)/26*15.3,yb=8.2+(b-start)/26*15.3;
      beam([a,ya,frontZ(a)+.65],[b,yb,frontZ(b)+.65],.33,'#71b3b3');
    }
  }
  for(const y of[8.0,13.1,18.2,23.6]){
    const xs=[-65,-39,8,52,61];for(let i=1;i<xs.length;i++)beam([xs[i-1],y,frontZ(xs[i-1])+.4],[xs[i],y,frontZ(xs[i])+.4],.21,'#568e92');
  }
  // Two taller end pylons with asymmetric roof caps form the recognizable skyline.
  prism([[-81,22],[-62,22],[-62,43],[-81,35]],0,31.5,'#658c91',true);
  prism([[61,24],[84,24],[84,36],[70,46],[61,48]],0,33.0,'#899f9e',true);
  roofCap(-71.5,32.2,32.3,24,27,-.065);roofCap(72.5,33.7,34.8,28,29,-.065);
  for(let x=-80;x<=-63;x+=1.7){const z=35+(x+81)/19*8+.35;beam([x,4,z],[x,30.8,z],.21,'#8dc5c1');}
  textSign('CENTRAL\nRAMA 2',77.23,26.6,41.33,17,7.8,{bg:'#718b8c',rotation:Math.atan2(10,14)});
  const leftSignAngle=-Math.atan2(8,19),leftSignX=-71.75,leftSignZ=39.55;
  textSign('CENTRAL',leftSignX,22.2,leftSignZ,16.5,3.0,{bg:'#5e9296',rotation:leftSignAngle});
  // Small procedural starburst: geometric brand cue, no downloaded logo asset.
  for(let i=0;i<12;i++){const a=i*Math.PI/6,dx=Math.cos(a),dy=Math.sin(a),ca=Math.cos(leftSignAngle),sa=-Math.sin(leftSignAngle);beam([leftSignX+dx*1.3*ca,26.1+dy*1.3,leftSignZ+dx*1.3*sa],[leftSignX+dx*3.1*ca,26.1+dy*3.1,leftSignZ+dx*3.1*sa],.43,'#f2f4e8');}
  // Central covered drop-off at the lower façade.
  cube(1,6.5,49.3,44,.65,10.5,'#d8dcd2');
  cube(1,6.1,49.3,39,.14,9.5,'#7f9692');
  for(const x of[-17,19])cube(x,3.1,53.2,.65,6.2,.65,'#b9c4b9');
  for(let i=0;i<4;i++)cube(1,.16+i*.16,53.4-i*.75,42,.32,1.5,'#b0b5a7');
  for(const x of[-42,-31,31,42]){cube(x,1.4,52,8,1.7,3.5,'#9aab94');shrub(x,2.7,52,8.2,1.7,3.4,Math.round(x));}

  // Planted Tree Chamber façade: tall ribs fold back to form a concave canopy.
  // Oriented onto the west flank while remaining inside the old mall plot.
  const westGlassX=-82.25;
  quad([westGlassX,0,31],[westGlassX,23.5,31],[westGlassX,23.5,-42],[westGlassX,0,-42],'#ffffff','glass');
  for(let z=-39;z<=28;z+=1.25){
    const f=(z+5.5)/33.5,lower=8.4+4.1*Math.pow(Math.cos(f*Math.PI),2);
    beam([-86.35,23.4,z],[-86.35,lower,z],.21,'#90bfc0');
    beam([-86.35,lower,z],[-82.7,lower-2.5,z],.21,'#74aeb0');
  }
  cube(-84.5,24.1,-5.5,6,.7,74,'#b6c1b2');
  for(let z=-40;z<=30;z+=2.7){shrub(-85.8,24.65,z,3.0,1.3,3.8,Math.round(z));const h=1.3+1.7*(.5+.5*Math.sin(z*2.7));cube(-86.5,23.5-h/2,z,.45,h,.5,'#6e8a4b');}
  for(let z=-29;z<=25;z+=10.8)cube(-83.2,3.1,z,.8,6.2,.8,'#b8c8c4');
  textSign('CENTRAL\nRAMA 2',-86.6,9.2,-5.5,18,4.8,{bg:'#689c9d',rotation:-Math.PI/2});

  // An articulated east end contains a contrasting curtain-wall strip.
  if(includeWings){
    const ex=100.82,ez=-20.01;
    prism([[ex-12.5,ez-30],[ex+12.5,ez-30],[ex+12.5,ez+24],[ex+6.5,ez+30],[ex-12.5,ez+30]],0,21.8,'#d2d8ce');
    cube(ex,22.1,ez,25,.6,60,'#a8b8b2');
    quad([ex+5.7,1,ez+30.25],[ex+5.7,20.5,ez+30.25],[ex-11.7,20.5,ez+30.25],[ex-11.7,1,ez+30.25],'#ffffff','glass');
    for(let y=4.2;y<=20;y+=4.2)cube(ex-3,y,ez+30.45,18,.3,.38,'#d6ddd2');
    collider('อาคารฝั่งตะวันออก',[[ex-12.5,ez-30],[ex+12.5,ez-30],[ex+12.5,ez+24],[ex+6.5,ez+30],[ex-12.5,ez+30]],22.4);

    // White diagonally striped, planted terrace/parking wing shown in 2021/2025 photos.
    const wx=-76.18,wz=-74.01;
    prism([[wx-37.5,wz-15.5],[wx+37.5,wz-15.5],[wx+37.5,wz+15.5],[wx-37.5,wz+15.5]],0,20.8,'#d8dcd3');
    quad([wx+37.4,0,wz+15.8],[wx+37.4,20.4,wz+15.8],[wx-37.4,20.4,wz+15.8],[wx-37.4,0,wz+15.8],'#ffffff','stripe',[0,0,0,1,3,1,3,0]);
    if(stripeTex){stripeTex.wrapS=THREE.RepeatWrapping;stripeTex.needsUpdate=true;}
    for(const y of[5.5,10.7,15.9]){
      cube(wx,y-.8,wz+16.05,73,1.7,.36,'#526b65');
      cube(wx,y+.45,wz+16.35,75,.55,.85,'#d6ded2');
      for(let x=wx-36;x<wx+36;x+=4.5){shrub(x,y+1.2,wz+16.15,5,1.2,1.3,Math.round(x));cube(x,y-.1,wz+16.55,.5,1.2,.35,'#7f964f');}
    }
    for(let x=wx-35;x<wx+37;x+=10)cube(x,10.4,wz+16.7,.65,20.8,.85,'#c9d2c6');
    cube(wx,21.2,wz,77,.8,33,'#c4d0c3');
    textSign('CENTRAL RAMA 2',wx+7,18.3,wz+17.25,37,3.1,{bg:'#d1d8ce',fg:'#3c5552'});
    collider('อาคารฝั่งตะวันตก',[[wx-37.5,wz-15.5],[wx+37.5,wz-15.5],[wx+37.5,wz+17],[wx-37.5,wz+17]],21.8);
  }
  collider('เซ็นทรัล พระราม 2',[[-87,-55.5],[86,-55.5],[86,36],[72,48],[52,54],[8,55.5],[-39,52],[-63,46],[-87,35]],35);

  for(const[key,b]of buckets){
    const g=own(new THREE.BufferGeometry());g.setAttribute('position',new THREE.Float32BufferAttribute(b.pos,3));
    if(key==='solid')g.setAttribute('color',new THREE.Float32BufferAttribute(b.color,3));
    else g.setAttribute('uv',new THREE.Float32BufferAttribute(b.uv,2));
    g.computeVertexNormals();g.computeBoundingSphere();const m=new THREE.Mesh(g,key==='glass'?glass:key==='stripe'?stripe:vertexSolid);m.name='Central_'+key;group.add(m);
  }
  for(const[key,b]of batches){
    const m=own(new THREE.InstancedMesh(b.geometry,solid,b.items.length));m.name='Central_'+key;
    b.items.forEach((v,i)=>{tmp.position.set(v.x,v.y,v.z);tmp.quaternion.copy(v.rotation||new THREE.Quaternion());tmp.scale.set(v.w,v.h,v.d);tmp.updateMatrix();m.setMatrixAt(i,tmp.matrix);m.setColorAt(i,color.set(v.hex));});
    m.instanceMatrix.needsUpdate=true;m.instanceColor.needsUpdate=true;m.computeBoundingSphere();group.add(m);
    triangleCount+=(b.geometry.index?b.geometry.index.count:b.geometry.attributes.position.count)/3*b.items.length;
  }
  group.updateMatrixWorld(true);
  const bounds=new THREE.Box3().setFromObject(group),size=bounds.getSize(new THREE.Vector3());
  const stats={drawCalls:group.children.length,triangles:triangleCount,colliders:colliders.length,approximateWidth:size.x,approximateDepth:size.z,maxHeight:bounds.max.y-(options.y??0)};
  return{group,colliders,stats,dispose(){if(disposed)return;disposed=true;group.removeFromParent();for(const o of owned)o.dispose?.();group.clear();owned.clear();}};
}
