// A small depth-buffered rasterizer for the same cabin mesh on Canvas-only devices.
// Perspective-correct UVs also keep the backup image and switches on their faces.
import { Color, Frustum, Matrix4 } from "three";

export function softwareCabin() {
  const layer = document.createElement("canvas"),
    context = layer.getContext("2d");
  const textures = new WeakMap(),
    transform = new Matrix4(),
    frustum = new Frustum();
  let image, depth, w, h;
  function pixels(map) {
    if (!map?.image?.getContext) return null;
    let entry = textures.get(map);
    if (entry?.version !== map.version) {
      const c = map.image;
      entry = {
        version: map.version,
        width: c.width,
        height: c.height,
        data: c.getContext("2d").getImageData(0, 0, c.width, c.height).data,
      };
      textures.set(map, entry);
    }
    return entry;
  }
  function triangle(a, b, c, color, texture) {
    const area = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
    if (Math.abs(area) < 0.03) return;
    const xmin = Math.max(0, Math.floor(Math.min(a[0], b[0], c[0]))),
      xmax = Math.min(w - 1, Math.ceil(Math.max(a[0], b[0], c[0])));
    const ymin = Math.max(0, Math.floor(Math.min(a[1], b[1], c[1]))),
      ymax = Math.min(h - 1, Math.ceil(Math.max(a[1], b[1], c[1])));
    const out = image.data;
    for (let y = ymin; y <= ymax; y++)
      for (let x = xmin; x <= xmax; x++) {
        const dx = x + 0.5 - a[0],
          dy = y + 0.5 - a[1];
        const v = (dx * (c[1] - a[1]) - dy * (c[0] - a[0])) / area,
          t = ((b[0] - a[0]) * dy - (b[1] - a[1]) * dx) / area;
        const u = 1 - v - t;
        if (u < 0 || v < 0 || t < 0) continue;
        const inv = u * a[2] + v * b[2] + t * c[2],
          di = y * w + x,
          i = di * 4;
        if (inv < depth[di]) continue;
        if (texture) {
          const tx = Math.min(
            texture.width - 1,
            Math.max(0, Math.floor((texture.width * (u * a[3] + v * b[3] + t * c[3])) / inv)),
          );
          const ty = Math.min(
            texture.height - 1,
            Math.max(0, Math.floor(texture.height * (1 - (u * a[4] + v * b[4] + t * c[4]) / inv))),
          );
          const j = (ty * texture.width + tx) * 4,
            alpha = texture.data[j + 3] / 255;
          if (!alpha) continue;
          for (let n = 0; n < 3; n++) out[i + n] = texture.data[j + n] * alpha + out[i + n] * (1 - alpha);
        } else {
          const light = (u * a[5] + v * b[5] + t * c[5]) / inv;
          for (let n = 0; n < 3; n++) out[i + n] = color[n] * light;
        }
        out[i + 3] = 255;
        depth[di] = inv;
      }
  }
  return function draw(ctx, root, camera, width, height) {
    if (w !== width || h !== height) {
      w = layer.width = width;
      h = layer.height = height;
      image = context.createImageData(w, h);
      depth = new Float32Array(w * h);
    } else {
      image.data.fill(0);
      depth.fill(0);
    }
    const proj = camera.projectionMatrix.elements,
      near = camera.near;
    function project(p) {
      const inv = 1 / p[2];
      return [
        (1 - proj[8] + p[0] * proj[0] * inv) * w * 0.5,
        (1 + proj[9] - p[1] * proj[5] * inv) * h * 0.5,
        inv,
        p[3] * inv,
        p[4] * inv,
        p[5] * inv,
      ];
    }
    frustum.setFromProjectionMatrix(
      transform.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse),
    );
    root.traverseVisible((o) => {
      if (!o.isMesh || (o.material.transparent && !o.material.map)) return;
      if (!frustum.intersectsObject(o)) return;
      const mesh = o.geometry,
        pos = mesh.attributes.position,
        normals = mesh.attributes.normal,
        uv = mesh.attributes.uv;
      const e = transform.multiplyMatrices(camera.matrixWorldInverse, o.matrixWorld).elements;
      const col = new Color().copy(o.material.color).convertLinearToSRGB(),
        base = [col.r * 255, col.g * 255, col.b * 255];
      const tex = pixels(o.material.map),
        vertices = new Array(pos.count),
        xy = new Array(pos.count);
      const m = o.matrixWorld.elements;
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i),
          y = pos.getY(i),
          z = pos.getZ(i);
        const nx = normals.getX(i),
          ny = normals.getY(i),
          nz = normals.getZ(i);
        const ao = mesh.attributes.color?.getX(i) ?? 1;
        const light = o.material.isMeshBasicMaterial
          ? 1
          : ao *
            (0.76 + 0.25 * (ny * m[5] + nx * m[1] + nz * m[9]) + 0.14 * (nx * m[0] + ny * m[4] + nz * m[8]));
        const p = [
          e[0] * x + e[4] * y + e[8] * z + e[12],
          e[1] * x + e[5] * y + e[9] * z + e[13],
          -(e[2] * x + e[6] * y + e[10] * z + e[14]),
          uv.getX(i),
          uv.getY(i),
          light,
        ];
        vertices[i] = p;
        if (p[2] >= near) xy[i] = project(p);
      }
      const idx = mesh.index?.array,
        count = idx?.length ?? pos.count;
      for (let j = 0; j < count; j += 3) {
        const ia = idx ? idx[j] : j,
          ib = idx ? idx[j + 1] : j + 1,
          ic = idx ? idx[j + 2] : j + 2;
        if (xy[ia] && xy[ib] && xy[ic]) {
          triangle(xy[ia], xy[ib], xy[ic], base, tex);
          continue;
        }
        if (!xy[ia] && !xy[ib] && !xy[ic]) continue;
        const vs = [vertices[ia], vertices[ib], vertices[ic]],
          cut = [];
        for (let k = 0; k < 3; k++) {
          const p = vs[k],
            q = vs[(k + 1) % 3];
          if (p[2] >= near) cut.push(project(p));
          if (p[2] >= near !== q[2] >= near) {
            const t = (near - p[2]) / (q[2] - p[2]);
            cut.push(project(p.map((v, n) => v + (q[n] - v) * t)));
          }
        }
        for (let k = 1; k < cut.length - 1; k++) triangle(cut[0], cut[k], cut[k + 1], base, tex);
      }
    });
    context.putImageData(image, 0, 0);
    ctx.drawImage(layer, 0, 0);
  };
}
