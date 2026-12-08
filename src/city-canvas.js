// Canvas fallback for the same Rama II network, including sloped decks and underpasses.
// Static objects are indexed once; each frame only visits nearby city blocks.
const palettes = {
  daylight: { sky: '#82b8cf', horizon: '#d8dcd0', ground: '#aaa99c', road: '#666c6b', pavement: '#c9c3b1', river: '#668e8c', park: '#78906a', light: 1, fog: [207, 215, 205], range: 760 },
  sunset: { sky: '#716c99', horizon: '#f2bb88', ground: '#a38e7b', road: '#665d62', pavement: '#c4a18a', river: '#777f8e', park: '#72795d', light: 0.86, fog: [208, 158, 130], range: 720 },
  night: { sky: '#101c32', horizon: '#34465e', ground: '#333c42', road: '#303a43', pavement: '#596269', river: '#243e50', park: '#2c4840', light: 0.43, fog: [40, 56, 76], range: 560 },
  rain: { sky: '#6f858f', horizon: '#b4c1bf', ground: '#777e7a', road: '#4b5d66', pavement: '#a2aaa7', river: '#587c84', park: '#527263', light: 0.75, fog: [157, 176, 180], range: 520 },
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

export function createCanvasCity(map) {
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
  for (const b of map.buildings) add({ ...b, type: 'building', radius: Math.hypot(b.w, b.d) / 2 });
  // Markers label existing buildings; they must not create extra solid towers.
  for (const landmark of map.landmarks) if (landmark.name)
    add({ ...landmark, type: 'sign', y: landmark.y || 0, h: 4.5, radius: 4 });
  for (const o of map.transportObstacles || []) {
    if (o.type !== 'pier' && !(o.type === 'barrier' && o.name.startsWith('main_') && o.maxY < 1.5)) continue;
    const ax=o.a[0], az=o.a[1], bx=o.b[0], bz=o.b[1];
    add({ type:'structure', x:(ax+bx)/2, z:(az+bz)/2,
      w:Math.max(o.width,Math.hypot(bx-ax,bz-az)), d:o.width,
      rotation:-Math.atan2(bz-az,bx-ax), bottom:o.minY, top:o.maxY,
      radius:Math.hypot(bx-ax,bz-az)/2+o.width, kind:o.type, name:o.name });
  }
  for (const park of map.parks) {
    // Trees follow the park's actual perimeter, leaving the interior walkable.
    const step = 26;
    for (let x = -park.w / 2 + 8; x < park.w / 2 - 4; x += step)
      for (const side of [-1, 1]) add({ x: park.x + x, z: park.z + side * (park.d / 2 - 7), h: 6.5, radius: 4, type: 'tree' });
    for (let z = -park.d / 2 + 20; z < park.d / 2 - 6; z += step)
      for (const side of [-1, 1]) add({ x: park.x + side * (park.w / 2 - 7), z: park.z + z, h: 7, radius: 4, type: 'tree' });
  }
  for (const road of map.roads) {
    let signCount = 0;
    for (let i = 1; i < road.points.length; i++) {
      const a = road.points[i - 1], b = road.points[i];
      const length = Math.hypot(b.x - a.x, b.z - a.z);
      if (!length) continue;
      const count = Math.max(1, Math.ceil(length / (road.level > 0 ? 14 : 60)));
      const dx = (b.x - a.x) / length, dz = (b.z - a.z) / length;
      for (let n = 0; n < count; n++) {
        const start = n / count, end = (n + 1) / count;
        const strip = { type: 'road', x: a.x + (b.x - a.x) * (start + end) / 2,
          z: a.z + (b.z - a.z) * (start + end) / 2,
          ax: a.x + (b.x - a.x) * start, az: a.z + (b.z - a.z) * start,
          bx: a.x + (b.x - a.x) * end, bz: a.z + (b.z - a.z) * end,
          dx, dz, nx: -dz, nz: dx, length: length / count, width: road.width,
          bridge: road.level > 0, level: road.level || 0, kind: road.kind,
          direction: road.direction, lanes: road.lanes || 2, deckThickness: road.deckThickness || (road.kind === 'expressway' ? 1.3 : 1.4),
          y0:(a.y || 0)+((b.y || 0)-(a.y || 0))*start, y1:(a.y || 0)+((b.y || 0)-(a.y || 0))*end,
          name: road.name, radius: length / count / 2 + road.width + 8 };
        strips.push(strip); add(strip);
      }
      if (i === 1 || length > 200) {
        const offset = road.width / 2 + 2;
        const sign = { type: 'sign', x: a.x + dx * Math.min(28, length * 0.4) - dz * offset,
          z: a.z + dz * Math.min(28, length * 0.4) + dx * offset,
          name: road.name, y:(a.y || 0)+((b.y || 0)-(a.y || 0))*Math.min(28/length,.4), radius: 3, h: 3.3 };
        if (++signCount <= 3) { add(sign); markers.push(sign); }
      }
      if (road.width >= 18) for (let d = 15; d < length; d += 72) {
        for (const side of [-1, 1]) add({ type: 'lamp', x: a.x + dx * d - dz * (road.width / 2 + 1.8) * side,
          z: a.z + dz * d + dx * (road.width / 2 + 1.8) * side, y:(a.y || 0)+((b.y || 0)-(a.y || 0))*d/length, h: 7.5, radius: 2 });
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

  function paint(ctx, camera, width, height, atmosphere = 'daylight', time = 0, car = null) {
    const palette = palettes[atmosphere] || palettes.daylight;
    const e = camera.matrixWorld.elements, m = camera.matrixWorldInverse.elements, p = camera.projectionMatrix.elements;
    const eyeX = e[12], eyeY = e[13], eyeZ = e[14], range = Math.min(palette.range, camera.far);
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
      if (out.length < 3) return;
      const xy = out.map(project);
      if (xy.every(q => q[0] < 0) || xy.every(q => q[0] > width) || xy.every(q => q[1] < 0) || xy.every(q => q[1] > height)) return;
      ctx.beginPath();
      xy.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y));
      ctx.closePath();
      ctx.fillStyle = fill; ctx.fill();
      if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = 0.7; ctx.stroke(); }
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
    for (const area of map.areas || []) {
      if (!['park','water','field'].includes(area.kind)) continue;
      polygon(area.points.map(p => [p.x ?? p[0],0,p.z ?? p[1]]),
        area.kind==='water'?palette.river:area.kind==='park'?palette.park:palette.ground);
    }
    const items = nearby(eyeX, eyeZ, range).filter(o => transform([o.x,o.y || (o.y0+o.y1)/2 || 0,o.z])[2] > -o.radius);
    const roads = items.filter(o => o.type === 'road'), groundRoads = roads.filter(o => !o.level);
    for (const s of groundRoads) ribbon(s,s.width/2+1.4,palette.pavement,0.01);
    for (const s of groundRoads) ribbon(s,s.width/2,palette.road,0.025);
    const faces = [], props = [];
    const face = (points,color,light=1) => faces.push({points,color,light,
      depth:points.reduce((sum,p)=>sum+transform(p)[2],0)/points.length});
    function roadPolygon(s,half,offset=0,start=0,length=s.length,lift=.025) {
      const ax=s.ax+s.dx*start+s.nx*offset,az=s.az+s.dz*start+s.nz*offset;
      const bx=ax+s.dx*length,bz=az+s.dz*length;
      const ay=s.y0+(s.y1-s.y0)*start/s.length+lift,by=s.y0+(s.y1-s.y0)*(start+length)/s.length+lift;
      return [[ax+s.nx*half,ay,az+s.nz*half],[bx+s.nx*half,by,bz+s.nz*half],
        [bx-s.nx*half,by,bz-s.nz*half],[ax-s.nx*half,ay,az-s.nz*half]];
    }
    function roadPaint(s,half,color,offset=0,start=0,length=s.length) {
      const points=roadPolygon(s,half,offset,start,length,.04);
      if(s.level) { if(s.topVisible) face(points,color); } else polygon(points,colorAt(color,1,Math.hypot(s.x-eyeX,s.z-eyeZ),palette));
    }
    for(const s of roads) {
      if(s.level) {
        s.topVisible=eyeY>s.y0+((eyeX-s.ax)*s.dx+(eyeZ-s.az)*s.dz)*(s.y1-s.y0)/s.length;
        const top=roadPolygon(s,s.width/2,0,0,s.length,.02);
        const underside=top.map(p=>[p[0],Math.max(.005,p[1]-s.deckThickness),p[2]]);
        if(s.topVisible) face(top,'#465457');
        else face(underside,s.kind==='expressway'?'#a9b2a9':'#717e78',.77);
        for(const side of [-1,1]) {
          const indices=side===1?[0,1]:[3,2];
          face([top[indices[0]],top[indices[1]],underside[indices[1]],underside[indices[0]]],'#929e95',.83);
        }
        for(const offset of [-s.width/2+.25,s.width/2-.25,...(s.direction==='both'&&s.lanes>=4?[0]:[])]) {
          const r=roadPolygon(s,.24,offset,0,s.length,1.0),bottom=r.map((p,i)=>[p[0],p[1]-1,p[2]]);
          face(r,'#b7bdb0');
          face([bottom[0],bottom[1],r[1],r[0]],'#a2ada1',.85);
          face([bottom[3],bottom[2],r[2],r[3]],'#a2ada1',.8);
        }
      }
      const distance=Math.hypot(s.x-eyeX,s.z-eyeZ);
      if(distance>360) continue;
      const both=s.direction==='both'||!s.direction;
      if(both&&s.width>=7) roadPaint(s,.07,'#e1c57d');
      for(let lane=1;lane<s.lanes;lane++) {
        const offset=-s.width/2+s.width*lane/s.lanes;
        if(both&&Math.abs(offset)<.1) continue;
        for(let d=1;d<s.length;d+=10) roadPaint(s,.08,'#deded2',offset,d,Math.min(4,s.length-d));
      }
      for(const side of [-1,1]) roadPaint(s,.10,'#dedccf',side*(s.width/2-.25));
    }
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
          near: Math.hypot(x-eyeX,z-eyeZ)<210, kind:o.kind, seed:Math.round(x+z) });
      }
      if (eyeY > top) faces.push({points:corners.map(([a,b])=>point(a,top,b)),depth:transform([x,top,z])[2],color,light:1.13});
    }
    for (const o of items) {
      if (o.type === 'structure') {
        box(o,o.x,o.z,o.w,o.d,o.bottom,o.top,o.kind==='pier'?'#aeb9ad':'#babbae',false);
        if(o.kind==='pier'&&o.name==='expressway') {
          const route=roads.filter(r=>r.kind==='expressway').reduce((best,r)=>!best||Math.hypot(r.x-o.x,r.z-o.z)<Math.hypot(best.x-o.x,best.z-o.z)?r:best,null);
          if(route) {
            const nx=route.nx,nz=route.nz;
            for(const side of [-1,1]) for(const faceSide of [-1,1]) {
              const dx=route.dx*.85*faceSide,dz=route.dz*.85*faceSide;
              face([[o.x+dx,o.top-.9,o.z+dz],[o.x+nx*8.6*side+dx,o.top+4.9,o.z+nz*8.6*side+dz],
                [o.x+nx*8.6*side+dx,o.top+6.1,o.z+nz*8.6*side+dz],[o.x+dx,o.top+.3,o.z+dz]],'#b6bdb1',faceSide>0?1:.83);
            }
            box({rotation:-Math.atan2(nz,nx)},o.x,o.z,route.width*.86,2.4,o.top+4.9,o.top+6.1,'#b6bdb1',false);
          }
        }
      } else if (o.type === 'building') {
        const central=o.name?.includes('เซ็นทรัล พระราม');
        box(o,o.x,o.z,o.w,o.d,0,o.h,central?'#598b8b':o.color || '#c4b6a4',!central);
        if(central) {
          box(o,o.x,o.z,o.w+4,o.d+4,o.h,o.h+1,'#d8ded3',false);
          // A simple teal screen and planted podium preserve the landmark's
          // identity in the lightweight renderer; GPU mode has the full facade.
          const cs=Math.cos(o.rotation||0),sn=Math.sin(o.rotation||0);
          for(let offset=-o.w*.47;offset<o.w*.48;offset+=5) {
            const x=o.x+offset*cs+(o.d/2+.4)*sn,z=o.z-offset*sn+(o.d/2+.4)*cs;
            box(o,x,z,.7,1.1,5,o.h-1,'#83b4ad',false);
          }
          props.push({type:'sign',x:o.x,y:o.h*.72,z:o.z+o.d/2+1,name:'CENTRAL RAMA 2',h:1,radius:10,
            depth:transform([o.x,o.h*.72,o.z+o.d/2+1])[2],central:true});
        } else if (o.h > 18 && !['mall','warehouse','bigc','homepro'].includes(o.kind)) {
          box(o,o.x,o.z,o.w*0.40,o.d*0.46,o.h,o.h+1.4,'#b4b7b2',false);
        }
      } else if (o.type !== 'road') props.push({...o,depth:transform([o.x,(o.y||0)+o.h/2,o.z])[2]});
    }
    // Own vehicle participates in the same ordering as the city walls.
    if(car) appendSedanFaces(faces,car,transform,eyeX,eyeZ,palette);
    const ordered=[...faces.map(face=>({face,depth:face.depth})),...props.map(prop=>({prop,depth:prop.depth}))].sort((a,b)=>b.depth-a.depth);
    for(const item of ordered) {
      if(item.face) {
        const f=item.face; polygon(f.points,colorAt(f.color,f.light,f.depth,palette));
        if(!f.windows || !f.near || f.depth<camera.near) continue;
        const [a,b,c,d]=f.points, span=Math.hypot(b[0]-a[0],b[2]-a[2]), floors=Math.min(10,Math.floor((d[1]-a[1])/3.7));
        const cols=Math.max(1,Math.min(6,Math.floor(span/3.9)));
        for(let row=0;row<floors;row++) for(let col=0;col<cols;col++) {
          const u0=(col+0.19)/cols,u1=(col+0.78)/cols,v0=(row+0.24)/floors,v1=(row+0.71)/floors;
          const A=lerp(a,b,u0),B=lerp(a,b,u1),C=lerp(d,c,u1),D=lerp(d,c,u0);
          const lit=(atmosphere==='night'||atmosphere==='sunset') && (row*3+col+f.seed)%5!==0;
          polygon([lerp(A,D,v0),lerp(B,C,v0),lerp(B,C,v1),lerp(A,D,v1)],
            lit ? '#c6b687' : colorAt('#577783',0.94,f.depth,palette));
        }
      } else {
        const o=item.prop, q=screen([o.x,o.y || 0,o.z]); if(!q||q[2]<0.3) continue;
        const s=fy/q[2],x=q[0],y=q[1]; if(x < -s*10 || x>width+s*10) continue;
        if(o.type==='tree') {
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
          const sw=Math.min(o.central?260:130,Math.max(3,(o.central?32:4.5)*s)),sh=Math.max(1,(o.central?3:1)*s);
          ctx.fillStyle=o.central?'#426e71':'#246c5b';ctx.fillRect(x-sw/2,signY,sw,sh);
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
  const cp=Math.cos(car.pitch||0),sp=Math.sin(car.pitch||0);
  const world=([x,y,z])=>{
    const py=y*cp-z*sp,pz=y*sp+z*cp;
    return[car.x+x*cs-pz*sn,(car.y||0)+py,car.z+x*sn+pz*cs];
  };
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
