import * as THREE from "three";
import { createRama2Map } from "./rama2/map-engine.mjs";

const CHUNK = 320;
const rangeFor = quality => [460, 760, 1080][Math.max(0, Math.min(2, quality))] ?? 760;

// Split the supplied pack's city-wide batches, retaining its original geometry,
// colours and disjoint road surfaces. Each camera can frustum-cull a local batch.
function splitInstances(root) {
  const originals = [];
  root.traverse(mesh => { if (mesh.isInstancedMesh && mesh.count > 100) originals.push(mesh); });
  const matrix = new THREE.Matrix4(), color = new THREE.Color(), replacements = [];
  for (const source of originals) {
    source.computeBoundingSphere();
    if (source.boundingSphere.radius < CHUNK * .65) continue;
    const buckets = new Map();
    for (let i = 0; i < source.count; i++) {
      source.getMatrixAt(i, matrix);
      const key = Math.floor(matrix.elements[12] / CHUNK) + ":" + Math.floor(matrix.elements[14] / CHUNK);
      if (!buckets.has(key)) buckets.set(key, []);
      buckets.get(key).push(i);
    }
    for (const [key, ids] of buckets) {
      const mesh = new THREE.InstancedMesh(source.geometry, source.material, ids.length);
      mesh.name = source.name + "@" + key;
      mesh.position.copy(source.position); mesh.quaternion.copy(source.quaternion); mesh.scale.copy(source.scale);
      mesh.castShadow = false; mesh.receiveShadow = false;
      ids.forEach((id, i) => {
        source.getMatrixAt(id, matrix); mesh.setMatrixAt(i, matrix);
        if (source.instanceColor) { source.getColorAt(id, color); mesh.setColorAt(i, color); }
      });
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      mesh.computeBoundingSphere(); mesh.updateMatrix(); mesh.matrixAutoUpdate = false;
      source.parent.add(mesh); replacements.push(mesh);
    }
    source.removeFromParent();
    source.dispose();
  }
  return replacements;
}

export function createCityWorld(scene) {
  const touch = typeof matchMedia !== "undefined" && matchMedia("(pointer: coarse)").matches;
  const map = createRama2Map(THREE, { labels: false, detail: touch ? "low" : "balanced", maxAnisotropy: 4 });
  const group = map.group;
  group.name = "Rama2_driving_world";
  scene.add(group);
  const extraInstances = splitInstances(group), cullables = [], textures = new Set(), materials = new Set();
  const lampMaterials = new Set(), extraMaterials = new Set();
  group.updateMatrixWorld(true);
  group.traverse(mesh => {
    if (!mesh.isMesh) return;
    // The map is static. The vehicle/camera rig remains independently animated.
    mesh.updateMatrix(); mesh.matrixAutoUpdate = false;
    mesh.castShadow = false; mesh.receiveShadow = false;
    if (mesh.name.startsWith("lamp_top")) {
      const lamp = new THREE.MeshBasicMaterial({ color: 0xcbd4ce });
      mesh.material = lamp; lampMaterials.add(lamp); extraMaterials.add(lamp);
    }
    for (const material of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
      materials.add(material);
      if (material.map) textures.add(material.map);
    }
    const sphere = mesh.isInstancedMesh ? (mesh.computeBoundingSphere(), mesh.boundingSphere)
      : (mesh.geometry.computeBoundingSphere(), mesh.geometry.boundingSphere);
    if (sphere) {
      const world = sphere.clone().applyMatrix4(mesh.matrixWorld);
      cullables.push({ mesh, x: world.center.x, z: world.center.z, radius: world.radius,
        detail: mesh.parent === map.detailGroup });
    }
  });
  for (const texture of textures) {
    texture.minFilter = THREE.LinearMipmapLinearFilter;
    texture.magFilter = THREE.LinearFilter;
    texture.generateMipmaps = true;
    texture.anisotropy = touch ? 2 : 4;
  }
  const facadeMaterials = [...materials].filter(m => m.isMeshLambertMaterial && m.map);
  for (const material of facadeMaterials) {
    material.emissiveMap = material.map;
    material.emissive.set(0x536d72);
    material.emissiveIntensity = .015;
  }

  // Rain is bounded around the player, with a stable seed and no per-frame
  // allocations. Its height follows bridges and the elevated expressway.
  const count = touch ? 150 : 260;
  const positions = new Float32Array(count * 6), seeds = [];
  let seed = 6128;
  const random = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
  for (let i = 0; i < count; i++) seeds.push([random() * 62 - 31, random() * 24, random() * 62 - 31]);
  const rainGeometry = new THREE.BufferGeometry();
  rainGeometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  const rainMaterial = new THREE.LineBasicMaterial({ color: 0xc5e0e6, transparent: true, opacity: .28, depthWrite: false });
  const rain = new THREE.LineSegments(rainGeometry, rainMaterial);
  rain.name = "Local_rain"; rain.frustumCulled = false; rain.visible = false; group.add(rain);
  let atmosphere = "daylight", lastCull = "", lastTime = -Infinity, disposed = false;
  function setAtmosphere(name) {
    atmosphere = ["daylight", "sunset", "night", "rain"].includes(name) ? name : "daylight";
    for (const material of facadeMaterials) material.emissiveIntensity = atmosphere === "night" ? .46 : atmosphere === "sunset" ? .10 : .015;
    for (const material of lampMaterials) material.color.set(atmosphere === "night" || atmosphere === "sunset" ? 0xffdeb0 : 0xcbd4ce);
    rain.visible = atmosphere === "rain";
  }
  return {
    group, stats: { ...map.stats, spatialBatches: cullables.length }, setAtmosphere,
    update({ x = 0, y = 0, z = 0, time = 0, quality = 1, atmosphere: requested } = {}) {
      if (requested && requested !== atmosphere) setAtmosphere(requested);
      const key = Math.floor(x / 36) + ":" + Math.floor(z / 36) + ":" + quality;
      if (key !== lastCull) {
        const range = rangeFor(quality);
        map.setDetail(quality === 0 ? "low" : "balanced");
        for (const item of cullables) {
          const distance = Math.hypot(x - item.x, z - item.z);
          item.mesh.visible = distance < (item.detail ? 170 : range) + item.radius;
        }
        lastCull = key;
      }
      if (rain.visible && time !== lastTime) {
        seeds.forEach(([a, b, c], i) => {
          const h = y + ((b - time * 13) % 24 + 24) % 24;
          positions.set([x + a, h, z + c, x + a - .18, h + 1.3, z + c + .18], i * 6);
        });
        rainGeometry.attributes.position.needsUpdate = true;
      }
      lastTime = time;
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      for (const mesh of extraInstances) mesh.dispose();
      for (const material of extraMaterials) material.dispose();
      rainGeometry.dispose(); rainMaterial.dispose();
      map.dispose();
    },
  };
}
