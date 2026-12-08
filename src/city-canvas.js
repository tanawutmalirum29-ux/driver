import { nearestRoad } from "./city-map.js";
import { goalBrackets } from "./course.js";

// Street-level Canvas renderer for the same Bangkok geography as the GPU scene.
// Static objects are indexed once; each frame only visits nearby city blocks.
const palettes = {
  daylight: { sky: '#82b8cf', horizon: '#d8dcd0', ground: '#aaa99c', road: '#666c6b', pavement: '#c9c3b1', river: '#668e8c', park: '#78906a', light: 1, fog: [207, 215, 205], range: 1150 },
  sunset: { sky: '#716c99', horizon: '#f2bb88', ground: '#a38e7b', road: '#665d62', pavement: '#c4a18a', river: '#777f8e', park: '#72795d', light: 0.86, fog: [208, 158, 130], range: 1050 },
  night: { sky: '#101c32', horizon: '#34465e', ground: '#333c42', road: '#303a43', pavement: '#596269', river: '#243e50', park: '#2c4840', light: 0.43, fog: [40, 56, 76], range: 760 },
  rain: { sky: '#6f858f', horizon: '#b4c1bf', ground: '#777e7a', road: '#4b5d66', pavement: '#a2aaa7', river: '#587c84', park: '#527263', light: 0.75, fog: [157, 176, 180], range: 660 },
};
const clamp = (n, a, b) => Math.max(a, Math.min(b, n));
const rgbCache = new Map();
function rgb(color) {
  if (!rgbCache.has(color)) {
    const n = typeof color === 'number' ? color : parseInt(String(color || '#b7ada0').slice(1), 16);
    rgbCache.set(color, [(n >> 16) & 255, (n >> 8) & 255, n & 255]);
  }
  return rgbCache.get(color);
}
function colorAt(color, light, distance, palette) {
  const c = rgb(color), fog = clamp((distance - 120) / palette.range, 0, 0.9);
  return `rgb(${c.map((n, i) => Math.round(n * light * palette.light * (1 - fog) + palette.fog[i] * fog)).join(',')})`;
}
const lerp = (a, b, t) => a.map((n, i) => n + (b[i] - n) * t);

// Sample the near road in world metres. A low-resolution sheet is enough for
// asphalt grain, and unlike a screen pattern it also moves in reversing mirrors.
function asphaltSurface(image) {
  const tile = document.createElement("canvas");
  tile.width = tile.height = 128;
  const brush = tile.getContext("2d");
  brush.drawImage(image,0,0,128,128);
  const pixels = brush.getImageData(0,0,128,128).data;
  const mean = pixels.reduce((sum,v,i) => i%4===0 ? sum+v : sum,0)/(128*128);
  const sheets = new WeakMap();
  return (ctx, camera, width, height, palette) => {
    let sheet = sheets.get(ctx);
    const w = Math.min(260,width), h = Math.max(1,Math.round(height*w/width));
    if (!sheet || sheet.tile.width!==w || sheet.tile.height!==h) {
      const tile = document.createElement("canvas");
      tile.width=w; tile.height=h;
      const brush=tile.getContext("2d");
      sheet={tile,brush,image:brush.createImageData(w,h)};
      sheets.set(ctx,sheet);
    }
    const e=camera.matrixWorld.elements, p=camera.projectionMatrix.elements, data=sheet.image.data;
    const du=2/(w*p[0]), u0=(1/w-1+p[8])/p[0], color=rgb(palette.road);
    data.fill(0);
    for(let y=0;y<h;y++) {
      const v=(1-(y+.5)*2/h+p[9])/p[5];
      let dx=e[0]*u0+e[4]*v-e[8], dy=e[1]*u0+e[5]*v-e[9], dz=e[2]*u0+e[6]*v-e[10];
      if (Math.min(dy,dy+e[1]*du*w)>=0) continue;
      for(let x=0;x<w;x++,dx+=e[0]*du,dy+=e[1]*du,dz+=e[2]*du) {
        const t=(.025-e[13])/dy;
        if(t<camera.near || t>30) continue;
        const tx=Math.floor((e[12]+dx*t)*128/5.4)&127, tz=Math.floor((e[14]+dz*t)*128/5.4)&127;
        const shade=(pixels[(tx+tz*128)*4]-mean)*palette.light, i=(x+y*w)*4;
        data[i]=color[0]+shade;data[i+1]=color[1]+shade;data[i+2]=color[2]+shade;
        data[i+3]=Math.min(1,(30-t)/12)*220;
      }
    }
    sheet.brush.putImageData(sheet.image,0,0);
    ctx.drawImage(sheet.tile,0,0,width,height);
  };
}

export function createCanvasCity(map, asphalt) {
  const paintAsphalt = asphaltSurface(asphalt);
  const cellSize = 160, grid = new Map(), strips = [], markers = [];
  const add = (item) => {
    const r = item.radius || 0;
    for (let x = Math.floor((item.x - r) / cellSize); x <= Math.floor((item.x + r) / cellSize); x++)
      for (let z = Math.floor((item.z - r) / cellSize); z <= Math.floor((item.z + r) / cellSize); z++) {
        const key = x + ',' + z;
        if (!grid.has(key)) grid.set(key, []);
        grid.get(key).push(item);
      }
  };
  for (const beam of map.details.beams) {
    const {a,b} = beam;
    add({ ...beam, type:"beam", x:(a.x+b.x)/2, z:(a.z+b.z)/2, h:a.y+b.y,
      radius:Math.hypot(a.x-b.x,a.z-b.z,a.y-b.y)/2+1 });
  }
  for (const p of map.details.lanterns) add({ ...p, type:"lantern", h:p.y, radius:.6 });
  for (const stripe of map.paint) add({ ...stripe, type: "paint", radius: Math.hypot(stripe.w, stripe.d) / 2 });
  for (const sign of map.signs) add({ ...sign, type: "sign", h: 2.7, radius: 2, name: sign.label });
  for (const b of map.buildings) add({ ...b, type: 'building', radius: Math.hypot(b.w, b.d) / 2 });
  for (const landmark of map.landmarks) add({ ...landmark, type: 'landmark', radius: 35 });
  function parkTree(x,z,h) {
    const road = nearestRoad(x,z);
    if (road.distance > road.road.width/2+1.5) add({x,z,h,radius:4,type:"tree"});
  }
  for (const park of map.parks) {
    // Trees follow the park's actual perimeter, leaving the interior walkable.
    const step = 26;
    for (let x = -park.w / 2 + 8; x < park.w / 2 - 4; x += step)
      for (const side of [-1, 1]) parkTree(park.x+x, park.z+side*(park.d/2-7), 6.5);
    for (let z = -park.d / 2 + 20; z < park.d / 2 - 6; z += step)
      for (const side of [-1, 1]) parkTree(park.x+side*(park.w/2-7), park.z+z, 7);
  }
  for (const road of map.roads) {
    let signCount = 0;
    for (let i = 1; i < road.points.length; i++) {
      const a = road.points[i - 1], b = road.points[i];
      const length = Math.hypot(b.x - a.x, b.z - a.z);
      if (!length) continue;
      const count = Math.max(1, Math.ceil(length / 75));
      const dx = (b.x - a.x) / length, dz = (b.z - a.z) / length;
      for (let n = 0; n < count; n++) {
        const start = n / count, end = (n + 1) / count;
        const strip = { type: 'road', x: a.x + (b.x - a.x) * (start + end) / 2,
          z: a.z + (b.z - a.z) * (start + end) / 2,
          ax: a.x + (b.x - a.x) * start, az: a.z + (b.z - a.z) * start,
          bx: a.x + (b.x - a.x) * end, bz: a.z + (b.z - a.z) * end,
          dx, dz, nx: -dz, nz: dx, length: length / count, width: road.width,
          bridge: road.bridge, rail: road.rail, name: road.name, radius: length / count / 2 + road.width + 8 };
        strips.push(strip); add(strip);
      }
      if (i === 1 || length > 200) {
        const offset = road.width / 2 + 2;
        const sign = { type: 'sign', x: a.x + dx * Math.min(28, length * 0.4) - dz * offset,
          z: a.z + dz * Math.min(28, length * 0.4) + dx * offset,
          name: road.name, radius: 3, h: 3.3 };
        if (++signCount <= 3) { add(sign); markers.push(sign); }
      }
      if (road.width >= 18) for (let d = 15; d < length; d += 72) {
        for (const side of [-1, 1]) add({ type: 'lamp', x: a.x + dx * d - dz * (road.width / 2 + 1.8) * side,
          z: a.z + dz * d + dx * (road.width / 2 + 1.8) * side, h: 7.5, radius: 2 });
      }
    }
  }
  const nearby = (x, z, range) => {
    const found = new Set();
    for (let ix = Math.floor((x - range) / cellSize); ix <= Math.floor((x + range) / cellSize); ix++)
      for (let iz = Math.floor((z - range) / cellSize); iz <= Math.floor((z + range) / cellSize); iz++)
        for (const item of grid.get(ix + ',' + iz) || [])
          if (Math.hypot(item.x - x, item.z - z) < range + item.radius) found.add(item);
    return [...found];
  };

  function paint(ctx, camera, width, height, atmosphere = 'daylight', time = 0, car = null, lesson = null, tier = 2) {
    const palette = palettes[atmosphere] || palettes.daylight;
    const e = camera.matrixWorld.elements, m = camera.matrixWorldInverse.elements, p = camera.projectionMatrix.elements;
    const eyeX = e[12], eyeY = e[13], eyeZ = e[14], range = Math.min(palette.range, camera.far, width < 210 ? 215 : [310,425,590][tier]);
    const cx = width * (1 - p[8]) / 2, cy = height * (1 + p[9]) / 2;
    const fx = width * p[0] / 2, fy = height * p[5] / 2;
    const transform = ([x, y, z]) => [m[0] * x + m[4] * y + m[8] * z + m[12],
      m[1] * x + m[5] * y + m[9] * z + m[13], -(m[2] * x + m[6] * y + m[10] * z + m[14])];
    const project = q => [cx + fx * q[0] / q[2], cy - fy * q[1] / q[2]];
    const screen = point => { const q = transform(point); return q[2] > camera.near ? [...project(q), q[2]] : null; };
    function polygon(points, fill, stroke) {
      let out = points.map(transform);
      for (const [axis, direction, bias] of [[2, 1, -camera.near], [2, -1, camera.far]]) {
        const input = out; out = [];
        for (let i = 0; i < input.length; i++) {
          const a = input[i], b = input[(i + 1) % input.length];
          const da = a[axis] * direction + bias, db = b[axis] * direction + bias;
          if (da >= 0) out.push(a);
          if ((da >= 0) !== (db >= 0)) out.push(lerp(a, b, da / (da - db)));
        }
      }
      if (out.length < 3) return false;
      const xy = out.map(project);
      if (xy.every(q => q[0] < 0) || xy.every(q => q[0] > width) || xy.every(q => q[1] < 0) || xy.every(q => q[1] > height)) return false;
      if (fill) ctx.beginPath();
      xy.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y));
      ctx.closePath();
      if (fill) { ctx.fillStyle = fill; ctx.fill(); }
      if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = 0.7; ctx.stroke(); }
      return true;
    }
    const rectangle = (x, z, w, d, y, fill) => polygon([[x-w/2,y,z-d/2],[x+w/2,y,z-d/2],[x+w/2,y,z+d/2],[x-w/2,y,z+d/2]],fill);
    function ribbon(s, half, fill, y = 0.02, offset = 0, start = 0, length = s.length) {
      const ax = s.ax + s.dx * start + s.nx * offset, az = s.az + s.dz * start + s.nz * offset;
      const bx = ax + s.dx * length, bz = az + s.dz * length;
      polygon([[ax+s.nx*half,y,az+s.nz*half],[bx+s.nx*half,y,bz+s.nz*half],
        [bx-s.nx*half,y,bz-s.nz*half],[ax-s.nx*half,y,az-s.nz*half]],fill);
    }
    ctx.save(); ctx.beginPath(); ctx.rect(0,0,width,height); ctx.clip();
    const horizon = cy + fy * Math.tan(Math.asin(clamp(-e[9], -0.99, 0.99)));
    const gradient = ctx.createLinearGradient(0, 0, 0, Math.max(height * 0.6, horizon));
    gradient.addColorStop(0, palette.sky); gradient.addColorStop(1, palette.horizon);
    ctx.fillStyle = gradient; ctx.fillRect(0,0,width,height);
    if (atmosphere === 'sunset') {
      const sun = screen([eyeX - 550, eyeY + 70, eyeZ - 450]);
      if (sun) { ctx.fillStyle = '#ffe0a0'; ctx.beginPath(); ctx.arc(sun[0],sun[1],Math.max(3,fy*24/sun[2]),0,Math.PI*2); ctx.fill(); }
    }
    rectangle(eyeX, eyeZ, range * 3, range * 3, -0.04, palette.ground);
    for (const park of map.parks)
      if (Math.hypot(park.x - eyeX, park.z - eyeZ) < range + Math.hypot(park.w, park.d) / 2)
        rectangle(park.x, park.z, park.w, park.d, 0, palette.park);
    for (let i = 1; i < map.river.length; i++) {
      const a = map.river[i-1], b = map.river[i], length = Math.hypot(b.x-a.x,b.z-a.z);
      if (!length) continue;
      const s = { ax:a.x,az:a.z,dx:(b.x-a.x)/length,dz:(b.z-a.z)/length,nx:-(b.z-a.z)/length,nz:(b.x-a.x)/length,length };
      ribbon(s,map.riverWidth/2+5,'#a29f8c',0.002);
      ribbon(s,map.riverWidth/2,palette.river,0.004);
    }
    // Cull entire blocks before constructing faces, windows or lane dashes,
    // especially in the small mirror cameras with an off-axis frustum.
    const slopeX = Math.max(cx,width-cx)/fx, slopeY = Math.max(cy,height-cy)/fy;
    const padX = Math.hypot(1,slopeX), padY = Math.hypot(1,slopeY);
    const items = nearby(eyeX, eyeZ, range).filter(o => {
      const h = o.h || (o.rail ? 10 : 0);
      const [x,y,depth] = transform([o.x,h/2,o.z]);
      const r = o.radius + h/2;
      return depth + r >= camera.near && Math.abs(x) < depth*slopeX+r*padX && Math.abs(y) < depth*slopeY+r*padY;
    });
    const roads = items.filter(o => o.type === 'road');
    for (const s of roads) ribbon(s,s.width/2+3,palette.pavement,0.01);
    for (const s of roads) ribbon(s,s.width/2,palette.road,0.025);
    ctx.save(); ctx.beginPath();
    for (const s of roads) if (Math.hypot(s.x-eyeX,s.z-eyeZ) < s.radius+38)
      ribbon(s,s.width/2,null,.025);
    ctx.clip();
    paintAsphalt(ctx,camera,width,height,palette);
    ctx.restore();
    for (const s of roads) {
      const distance = Math.hypot(s.x-eyeX,s.z-eyeZ);
      if (distance > 360) continue;
      if (s.width >= 15) {
        ribbon(s,0.08,colorAt('#e6c47f',1,distance,palette),0.04,-0.14);
        ribbon(s,0.08,colorAt('#e6c47f',1,distance,palette),0.04,0.14);
        if (s.width >= 22) for (let d = 1; d < s.length; d += 10)
          for (const side of [-1,1]) ribbon(s,0.09,colorAt('#ede7ce',1,distance,palette),0.04,side*s.width/4,d,Math.min(4,s.length-d));
      }
      for (const side of [-1,1]) ribbon(s,0.10,colorAt('#dedccf',1,distance,palette),0.045,side*(s.width/2-0.25));
      if (s.bridge) for (const side of [-1,1]) {
        const n = s.width/2 + 2;
        polygon([[s.ax+s.nx*n*side,0,s.az+s.nz*n*side],[s.bx+s.nx*n*side,0,s.bz+s.nz*n*side],
          [s.bx+s.nx*n*side,1.0,s.bz+s.nz*n*side],[s.ax+s.nx*n*side,1.0,s.az+s.nz*n*side]],colorAt('#b7b2a6',0.95,distance,palette));
      }
    }
    function marking(rect, offset, fill) {
      const cos = Math.cos(rect.yaw), sin = Math.sin(rect.yaw);
      const points = [[-1,-1], [1,-1], [1,1], [-1,1]].map(([a,b]) => {
        const x = (offset.x + a * offset.w / 2) * rect.w;
        const z = (offset.z + b * offset.d / 2) * rect.d;
        return [rect.x + cos * x - sin * z, .13, rect.z + sin * x + cos * z];
      });
      polygon(points, fill);
    }
    const whole = { x: 0, z: 0, w: 1, d: 1 };
    for (const stripe of items) {
      if (stripe.type === "paint" && Math.hypot(stripe.x - eyeX, stripe.z - eyeZ) < 145)
        marking(stripe, whole, colorAt(stripe.color, 1, 0, palette));
    }
    if (lesson?.goal) {
      marking(lesson.goal, whole, "#ff9c4a55");
      for (const bracket of goalBrackets) marking(lesson.goal, bracket, "#ff9c4a");
    }
    const faces = [], props = [];
    function box(o, x, z, w, d, bottom, top, color, windows = true, rotation = o.rotation || 0) {
      const cs = Math.cos(rotation), sn = Math.sin(rotation);
      const point = (a,y,b) => [x+a*cs+b*sn,y,z-a*sn+b*cs];
      const corners = [[-w/2,-d/2],[w/2,-d/2],[w/2,d/2],[-w/2,d/2]];
      const localX = (eyeX-x)*cs-(eyeZ-z)*sn, localZ = (eyeX-x)*sn+(eyeZ-z)*cs;
      const sides = [];
      if (localZ < -d/2) sides.push([0,1,0.98]);
      if (localX > w/2) sides.push([1,2,0.78]);
      if (localZ > d/2) sides.push([2,3,0.9]);
      if (localX < -w/2) sides.push([3,0,0.7]);
      for (const [a,b,light] of sides) {
        const A=point(...[corners[a][0],bottom,corners[a][1]]),B=point(corners[b][0],bottom,corners[b][1]);
        const C=[B[0],top,B[2]],D=[A[0],top,A[2]], points=[A,B,C,D];
        const depth = points.reduce((n,p)=>n+transform(p)[2],0)/4;
        faces.push({ points, depth, color, light, windows: windows && Math.abs(top-bottom)>5,
          near: Math.hypot(x-eyeX,z-eyeZ) < (width < 210 ? 65 : [110,145,185][tier]), kind:o.kind, seed:Math.round(x+z) });
      }
      if (eyeY > top) faces.push({points:corners.map(([a,b])=>point(a,top,b)),depth:transform([x,top,z])[2],color,light:1.13});
    }
    for (const rail of roads.filter(r => r.rail)) {
      const rotation = Math.atan2(-rail.dz, rail.dx);
      box({ rotation },rail.x,rail.z,rail.length + 0.05,5.6,8.4,9.2,'#b4b2a4',false);
      for (const side of [-1,1]) box({ rotation },rail.x+rail.nx*side*2.55,
        rail.z+rail.nz*side*2.55,rail.length+0.05,0.25,9.2,9.75,'#999f9d',false);
      for (const side of [-1,1])
        box({ rotation },rail.x+rail.nx*side*(rail.width/2+2.6),
          rail.z+rail.nz*side*(rail.width/2+2.6),1.1,1.0,0,8.4,'#a4a697',false);
    }
    const shopColors = ["#ae5541","#337777","#ad8452","#4d755e","#894c58"];
    for (const o of items) {
      if (o.type === 'building') {
        box(o,o.x,o.z,o.w,o.d,0,o.h,o.color || '#c4b6a4');
        if (o.kind === "shophouse" && Math.hypot(o.x-eyeX,o.z-eyeZ) < 120) {
          const front = o.front * (o.d/2+.65), x = o.x + Math.sin(o.rotation)*front, z = o.z + Math.cos(o.rotation)*front;
          const tint = shopColors[Math.abs(Math.round(o.x)) % shopColors.length];
          box(o,x,z,o.w+.6,1.6,2.85,3.16,tint,false);
          box(o,x,z,o.w*.85,.35,3.45,4.3,tint,false);
        }
        if (o.h > 18) box(o,o.x,o.z,o.w*0.40,o.d*0.46,o.h,o.h+2.8,'#b4b7b2',false);
      } else if (o.type === 'landmark') {
        const h=o.h || 25, temple=/temple|palace|pagoda|wat|arun/i.test(o.kind+' '+o.id);
        if (temple) {
          box(o,o.x,o.z,24,20,0,7,'#e8d4a3',false);
          box(o,o.x,o.z,18,15,7,10,'#b46248',false);
          const base=[[o.x-9,10,o.z-7],[o.x+9,10,o.z-7],[o.x+9,10,o.z+7],[o.x-9,10,o.z+7]];
          for(let i=0;i<4;i++) faces.push({points:[base[i],base[(i+1)%4],[o.x,h,o.z]],depth:transform([o.x,h/2,o.z])[2],color:'#e0b25e',light:i%2?0.8:1.05});
        } else if (/monument/i.test(o.kind+' '+o.id)) {
          box(o,o.x,o.z,12,12,0,3,'#c9c3b6',false);
          box(o,o.x,o.z,3,3,3,h,'#e0d9c6',false);
        } else {
          box(o,o.x,o.z,28,26,0,h*0.8,'#688c99');
          box(o,o.x,o.z,18,20,h*0.8,h,'#91a5ac');
        }
      } else if (o.type !== 'road' && o.type !== 'paint') props.push({...o,depth:transform([o.x,o.h/2,o.z])[2]});
    }
    // Own vehicle participates in the same ordering as the city walls.
    if(car) appendSedanFaces(faces,car,transform,eyeX,eyeZ,palette);
    if (lesson?.traffic) appendSedanFaces(faces,lesson.traffic,transform,eyeX,eyeZ);
    if (lesson?.pedestrian) {
      const p = lesson.pedestrian, rotation = -p.yaw;
      box({rotation},p.x,p.z,.34,.42,.86,1.42,"#d9773d",false);
      box({rotation},p.x,p.z,.25,.24,1.42,1.73,"#bb8867",false);
      for (const side of [-1,1]) {
        const advance = side * p.stride * .17;
        const x = p.x + Math.cos(rotation)*advance + Math.sin(rotation)*side*.12;
        const z = p.z - Math.sin(rotation)*advance + Math.cos(rotation)*side*.12;
        box({rotation},x,z,.15,.16,.09,.9,"#334e62",false);
      }
    }
    for (const cone of lesson?.cones || [])
      props.push({...cone, type:"cone", depth:transform([cone.x,.3,cone.z])[2]});
    const ordered=[...faces.map(face=>({face,depth:face.depth})),...props.map(prop=>({prop,depth:prop.depth}))].sort((a,b)=>b.depth-a.depth);
    for(const item of ordered) {
      if(item.face) {
        const f=item.face;
        const visible = polygon(f.points,colorAt(f.color,f.light,f.depth,palette));
        if(!visible || !f.windows || !f.near || f.depth<camera.near) continue;
        const [a,b,c,d]=f.points, span=Math.hypot(b[0]-a[0],b[2]-a[2]), floors=Math.min(14,Math.floor((d[1]-a[1])/3.7));
        const cols=Math.max(1,Math.min(7,Math.floor(span/3.9)));
        for(let row=0;row<floors;row++) for(let col=0;col<cols;col++) {
          const u0=(col+0.19)/cols,u1=(col+0.78)/cols,v0=(row+0.24)/floors,v1=(row+0.71)/floors;
          const A=lerp(a,b,u0),B=lerp(a,b,u1),C=lerp(d,c,u1),D=lerp(d,c,u0);
          const lit=(atmosphere==='night'||atmosphere==='sunset') && (row*3+col+f.seed)%5!==0;
          polygon([lerp(A,D,v0),lerp(B,C,v0),lerp(B,C,v1),lerp(A,D,v1)],
            lit ? '#c6b687' : colorAt('#577783',0.94,f.depth,palette));
        }
      } else if (item.prop.type === "beam") {
        const beam = item.prop;
        let a = transform([beam.a.x,beam.a.y,beam.a.z]), b = transform([beam.b.x,beam.b.y,beam.b.z]);
        if (Math.max(a[2],b[2]) <= camera.near) continue;
        if (a[2] < camera.near) a = lerp(a,b,(camera.near-a[2])/(b[2]-a[2]));
        if (b[2] < camera.near) b = lerp(b,a,(camera.near-b[2])/(a[2]-b[2]));
        const start=project(a), end=project(b);
        ctx.strokeStyle=colorAt(beam.color,1,item.depth,palette);
        ctx.lineWidth=Math.max(.55,fy*beam.width/Math.max(1,(a[2]+b[2])/2));
        ctx.beginPath();ctx.moveTo(...start);ctx.lineTo(...end);ctx.stroke();
      } else {
        const o=item.prop, q=screen([o.x,0,o.z]); if(!q||q[2]<0.3) continue;
        const s=fy/q[2],x=q[0],y=q[1]; if(x < -s*10 || x>width+s*10) continue;
        if (o.type === 'lantern') {
          const light = screen([o.x,o.y,o.z]); if (!light) continue;
          const [lx,ly]=light;
          ctx.fillStyle="#d04c38";ctx.beginPath();ctx.ellipse(lx,ly,.44*s,.49*s,0,0,Math.PI*2);ctx.fill();
          ctx.fillStyle="#d6a949";ctx.fillRect(lx-.12*s,ly+.42*s,.24*s,.12*s);ctx.fillRect(lx-.035*s,ly+.54*s,.07*s,.30*s);
        } else if(o.type==='cone') {
          ctx.fillStyle="#ed752d";ctx.beginPath();ctx.moveTo(x-.22*s,y-.08*s);
          ctx.lineTo(x-.035*s,y-.68*s);ctx.lineTo(x+.035*s,y-.68*s);ctx.lineTo(x+.22*s,y-.08*s);
          ctx.closePath();ctx.fill();ctx.fillRect(x-.25*s,y-.10*s,.5*s,.08*s);
          ctx.fillStyle="#fff1d6";ctx.fillRect(x-.11*s,y-.43*s,.22*s,.09*s);
        } else if(o.type==='tree') {
          ctx.fillStyle=colorAt('#70634e',1,q[2],palette);ctx.fillRect(x-0.18*s,y-o.h*s,0.36*s,o.h*s);
          ctx.fillStyle=colorAt('#527751',1.06,q[2],palette);ctx.beginPath();ctx.ellipse(x,y-(o.h-1.4)*s,2.7*s,2.35*s,0,0,Math.PI*2);ctx.fill();
          ctx.fillStyle=colorAt('#719265',1,q[2],palette);ctx.beginPath();ctx.ellipse(x-0.7*s,y-(o.h-0.1)*s,1.85*s,1.7*s,0,0,Math.PI*2);ctx.fill();
        } else if(o.type==='lamp') {
          ctx.fillStyle=colorAt('#7b817b',1,q[2],palette);ctx.fillRect(x-0.07*s,y-o.h*s,0.14*s,o.h*s);
          ctx.fillRect(x-0.1*s,y-o.h*s,1.5*s,0.13*s);
          ctx.fillStyle=atmosphere==='night'||atmosphere==='sunset'?'#ffe4a0':'#e6e1cb';ctx.fillRect(x+0.6*s,y-o.h*s,0.95*s,0.16*s);
          if(atmosphere==='night'&&q[2]<180){const glow=ctx.createRadialGradient(x+s,y-o.h*s,0,x+s,y-o.h*s,2*s);glow.addColorStop(0,'#ffdc8e55');glow.addColorStop(1,'#ffdc8e00');ctx.fillStyle=glow;ctx.fillRect(x-s,y-(o.h+2)*s,4*s,4*s);}
        } else if(o.type==='sign' && q[2]<150) {
          const signY=y-o.h*s;ctx.fillStyle=colorAt('#8d9996',1,q[2],palette);ctx.fillRect(x-0.06*s,signY,0.12*s,o.h*s);
          const sw=Math.min(130,Math.max(3,4.5*s)),sh=Math.max(1,1.0*s);
          ctx.fillStyle=o.style==='stop'?'#ae3433':o.style==='crossing'?'#276088':'#246c5b';ctx.fillRect(x-sw/2,signY,sw,sh);
          if(sh>6){ctx.fillStyle='#f1eddb';ctx.font=`${Math.min(13,sh*0.62)}px sans-serif`;ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText(o.name,x,signY+sh/2,sw-4);}
        }
      }
    }
    if(atmosphere==='rain') {
      ctx.strokeStyle='#d5e9ec88';ctx.lineWidth=Math.max(0.5,width/950);ctx.beginPath();
      for(let i=0;i<55;i++){const x=((i*73.73+time*24)%width+width)%width,y=((i*47.91+time*255)%height+height)%height;ctx.moveTo(x,y);ctx.lineTo(x-3,y+11);}ctx.stroke();
    }
    ctx.restore();
  }
  return { paint, dispose() { grid.clear(); strips.length=markers.length=0; } };
}

function appendSedanFaces(faces,car,transform,eyeX,eyeZ) {
  const cs=Math.cos(car.yaw),sn=Math.sin(car.yaw);
  const world=([x,y,z])=>[car.x+x*cs-z*sn,y,car.z+x*sn+z*cs];
  const localX=(eyeX-car.x)*cs+(eyeZ-car.z)*sn,localZ=-(eyeX-car.x)*sn+(eyeZ-car.z)*cs;
  const add=(points,color,light=1)=>{const q=points.map(world);faces.push({points:q,color,light,depth:q.reduce((n,p)=>n+transform(p)[2],0)/q.length});};
  for(const side of [-1,1]) if(side*localX>0.8){
    add([[side*.89,.28,-2.18],[side*.89,.28,2.18],[side*.89,.85,2.18],[side*.75,.99,1.16],[side*.65,1.42,.65],[side*.65,1.42,-.5],[side*.78,.96,-1.17],[side*.89,.82,-2.18]],'#b8c8c8',side>0?.93:.74);
    add([[side*.79,.99,-1.13],[side*.65,1.37,-.45],[side*.65,1.37,.59],[side*.75,1.0,1.08]],'#355567',.9);
    for(const z of [-1.35,1.35]) {
      const ring = (radius,x) => Array.from({length:10},(_,i)=>[side*x,0.37+Math.sin(i*Math.PI/5)*radius,z+Math.cos(i*Math.PI/5)*radius]);
      add(ring(.32,.91),'#263136'); add(ring(.18,.915),'#74848c');
    }
  }
  for(const end of [-1,1]) if(end*localZ>1){
    add([[-.89,.28,end*2.18],[.89,.28,end*2.18],[.89,.82,end*2.18],[-.89,.82,end*2.18]],'#c1cccc',end<0?1:.8);
    add([[-.78,.97,end*1.15],[.78,.97,end*1.15],[.65,1.41,end*.55],[-.65,1.41,end*.55]],'#3d626d');
    for(const x of [-.59,.59])add([[x-.18,.59,end*2.19],[x+.18,.59,end*2.19],[x+.18,.74,end*2.19],[x-.18,.74,end*2.19]],end<0?'#ece1b8':'#c9564a');
  }
  add([[-.66,1.43,-.5],[.66,1.43,-.5],[.66,1.43,.66],[-.66,1.43,.66]],'#b8cbcd');
  add([[-.85,.86,-2.14],[.85,.86,-2.14],[.78,.97,-1.15],[-.78,.97,-1.15]],'#b6c9cc');
  add([[-.75,.99,1.16],[.75,.99,1.16],[.85,.86,2.14],[-.85,.86,2.14]],'#b6c9cc');
}
