import * as THREE from "three";
import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { createElevatedTransport } from "../src/rama2/transport-scene.mjs";
import { createCentralRama2 } from "../src/rama2/central-landmark.mjs";

// Extract the very same barriers, piers and replacement mall footprints used
// by the renderer. Simulation can then load a small data file without building
// thousands of Three.js objects or depending on a browser/WebGL context.
const layoutText = await readFile(new URL("../src/rama2/layout.json", import.meta.url), "utf8");
const layout = JSON.parse(layoutText);
const anchor = layout.buildings.find(b => b.name === "เซ็นทรัล พระราม 2");
const transport = createElevatedTransport(THREE, layout);
const central = createCentralRama2(THREE, anchor);
const result = {
  layoutSha256: createHash("sha256").update(layoutText).digest("hex"),
  obstacles: transport.obstacles,
  central: central.colliders,
};
await writeFile(new URL("../src/rama2/collision.json", import.meta.url), JSON.stringify(result) + "\n");
transport.dispose();
central.dispose();
console.log(`Rama II collision data: ${result.obstacles.length} barriers/piers; ${result.central.length} mall footprints`);
