import { Color, Frustum, Matrix3, Matrix4, Vector3 } from "three";

// Depth-buffered rasterization for devices without WebGL2. It consumes the
// same meshes, eye matrices, mirror UVs and instrument canvases as the GPU path.
export function softwareCabin(body) {
  const frustum = new Frustum();
  const opaque = [],
    transparent = [],
    maps = new WeakMap(),
    targets = new WeakMap();
  const clipMatrix = new Matrix4(),
    modelClip = new Matrix4(),
    normalMatrix = new Matrix3();
  const sunlight = new Vector3(-0.49, 0.75, 0.45).normalize(),
    n = new Vector3();
  body.traverse((mesh) => {
    if (!mesh.isMesh) return;
    const g = mesh.geometry,
      count = g.attributes.position.count;
    const color = new Color().copy(mesh.material.color).convertLinearToSRGB();
    const item = {
      mesh,
      p: g.attributes.position,
      normal: g.attributes.normal,
      uv: g.attributes.uv,
      index: g.index?.array,
      clip: new Float32Array(count * 5),
      base: [color.r * 255, color.g * 255, color.b * 255],
    };
    (mesh.material.transparent ? transparent : opaque).push(item);
  });
  function texturePixels(map) {
    if (!map?.image?.getContext) return null;
    let record = maps.get(map);
    if (!record || record.version !== map.version) {
      const { image } = map,
        ctx = image.getContext("2d", { willReadFrequently: true });
      record = {
        version: map.version,
        data: ctx.getImageData(0, 0, image.width, image.height).data,
        w: image.width,
        h: image.height,
      };
      maps.set(map, record);
    }
    return record;
  }
  function draw(ctx, w, h, camera) {
    let target = targets.get(ctx);
    if (!target || target.w !== w || target.h !== h) {
      const layer = document.createElement("canvas");
      layer.width = w;
      layer.height = h;
      const painter = layer.getContext("2d"),
        image = painter.createImageData(w, h);
      target = { w, h, layer, painter, image, depth: new Float32Array(w * h) };
      targets.set(ctx, target);
    }
    const { image, depth, layer, painter } = target,
      pixels = image.data;
    pixels.fill(0);
    depth.fill(0);
    clipMatrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    frustum.setFromProjectionMatrix(clipMatrix);
    const clipVertex = (a, b) => {
      const t = (a[2] + a[3]) / (a[2] + a[3] - b[2] - b[3]);
      return a.map((v, i) => v + (b[i] - v) * t);
    };
    const project = (v) => {
      const q = 1 / v[3];
      return [((v[0] * q + 1) * w) / 2, ((1 - v[1] * q) * h) / 2, q, v[4] * q, v[5] * q, v[6] * q];
    };
    function triangle(a, b, c, base, tex, opacity, writeDepth) {
      const area = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
      if (Math.abs(area) < 0.009) return;
      const x0 = Math.max(0, Math.ceil(Math.min(a[0], b[0], c[0]) - 0.5)),
        x1 = Math.min(w - 1, Math.floor(Math.max(a[0], b[0], c[0]) - 0.5));
      const y0 = Math.max(0, Math.ceil(Math.min(a[1], b[1], c[1]) - 0.5)),
        y1 = Math.min(h - 1, Math.floor(Math.max(a[1], b[1], c[1]) - 0.5));
      const dx1 = (c[1] - a[1]) / area,
        dy1 = (a[0] - c[0]) / area,
        dx2 = (a[1] - b[1]) / area,
        dy2 = (b[0] - a[0]) / area;
      for (let y = y0; y <= y1; y++) {
        let l1 = (x0 + 0.5 - a[0]) * dx1 + (y + 0.5 - a[1]) * dy1,
          l2 = (x0 + 0.5 - a[0]) * dx2 + (y + 0.5 - a[1]) * dy2;
        for (let x = x0; x <= x1; x++, l1 += dx1, l2 += dx2) {
          const l0 = 1 - l1 - l2;
          if (l0 < 0 || l1 < 0 || l2 < 0) continue;
          const i = y * w + x,
            q = l0 * a[2] + l1 * b[2] + l2 * c[2];
          if (q <= depth[i]) continue;
          const light = (l0 * a[5] + l1 * b[5] + l2 * c[5]) / q;
          let r = base[0] * light,
            g = base[1] * light,
            bv = base[2] * light,
            alpha = opacity;
          if (tex) {
            const u = (l0 * a[3] + l1 * b[3] + l2 * c[3]) / q,
              v = (l0 * a[4] + l1 * b[4] + l2 * c[4]) / q;
            const tx = Math.min(tex.w - 1, Math.max(0, Math.floor(u * tex.w))),
              ty = Math.min(tex.h - 1, Math.max(0, Math.floor((1 - v) * tex.h)));
            const j = 4 * (ty * tex.w + tx);
            r = tex.data[j];
            g = tex.data[j + 1];
            bv = tex.data[j + 2];
            alpha *= tex.data[j + 3] / 255;
          }
          if (alpha <= 0) continue;
          if (writeDepth) depth[i] = q;
          const j = i * 4,
            old = (pixels[j + 3] / 255) * (1 - alpha),
            out = alpha + old;
          pixels[j] = (r * alpha + pixels[j] * old) / out;
          pixels[j + 1] = (g * alpha + pixels[j + 1] * old) / out;
          pixels[j + 2] = (bv * alpha + pixels[j + 2] * old) / out;
          pixels[j + 3] = out * 255;
        }
      }
    }
    let calls = 0;
    function paint(item) {
      const { mesh, p, uv, index, clip, base, normal } = item;
      if (!mesh.visible || !frustum.intersectsObject(mesh)) return;
      modelClip.multiplyMatrices(clipMatrix, mesh.matrixWorld);
      normalMatrix.getNormalMatrix(mesh.matrixWorld);
      const e = modelClip.elements,
        m = mesh.material,
        tex = texturePixels(m.map),
        verts = p.count;
      let sharedOutcode = 63;
      const ambient = mesh.geometry.attributes.color;
      for (let j = 0; j < verts; j++) {
        const x = p.getX(j),
          y = p.getY(j),
          z = p.getZ(j),
          k = j * 5;
        const X = (clip[k] = e[0] * x + e[4] * y + e[8] * z + e[12]),
          Y = (clip[k + 1] = e[1] * x + e[5] * y + e[9] * z + e[13]);
        const Z = (clip[k + 2] = e[2] * x + e[6] * y + e[10] * z + e[14]),
          W = (clip[k + 3] = e[3] * x + e[7] * y + e[11] * z + e[15]);
        sharedOutcode &=
          (X < -W ? 1 : 0) |
          (X > W ? 2 : 0) |
          (Y < -W ? 4 : 0) |
          (Y > W ? 8 : 0) |
          (Z < -W ? 16 : 0) |
          (Z > W ? 32 : 0);
        clip[k + 4] = m.isMeshBasicMaterial
          ? 1
          : 0.73 +
            0.32 *
              Math.max(0, n.fromBufferAttribute(normal, j).applyNormalMatrix(normalMatrix).dot(sunlight));
        if (ambient) clip[k + 4] *= Math.sqrt(ambient.getX(j));
      }
      if (sharedOutcode) return;
      calls++;
      const vertex = (j) => [
        clip[j * 5],
        clip[j * 5 + 1],
        clip[j * 5 + 2],
        clip[j * 5 + 3],
        uv.getX(j),
        uv.getY(j),
        clip[j * 5 + 4],
      ];
      const length = index?.length ?? verts;
      for (let i = 0; i < length; i += 3) {
        const ids = index ? [index[i], index[i + 1], index[i + 2]] : [i, i + 1, i + 2];
        let poly = ids.map(vertex);
        if (poly.every((v) => v[2] < -v[3])) continue;
        if (poly.some((v) => v[2] < -v[3])) {
          const input = poly;
          poly = [];
          for (let j = 0; j < 3; j++) {
            const a = input[(j + 2) % 3],
              b = input[j],
              inside = b[2] >= -b[3];
            if (inside !== a[2] >= -a[3]) poly.push(clipVertex(a, b));
            if (inside) poly.push(b);
          }
        }
        const points = poly.map(project);
        for (let j = 1; j < points.length - 1; j++)
          triangle(points[0], points[j], points[j + 1], base, tex, m.opacity, m.depthWrite);
      }
    }
    for (const part of opaque) paint(part);
    for (const part of transparent) paint(part);
    painter.putImageData(image, 0, 0);
    ctx.drawImage(layer, 0, 0);
    return calls;
  }
  return draw;
}
