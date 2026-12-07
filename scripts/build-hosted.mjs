import { build } from "vite";
import { copyFile, readFile } from "node:fs/promises";

// Keep the normal Vite build as an alternate route. The default production
// entry is a self-contained classic-script build, with no module/chunk or
// image requests required to start the simulator.
await build();
await copyFile("dist/index.html", "dist/standard.html");
await import("./standalone.mjs");
const html = await readFile("dist/DriveLab.html", "utf8");
if (!html.includes('id="boot-status"') || /<script[^>]+src=/.test(html)) {
  throw new Error("Self-contained production entry is incomplete");
}
await copyFile("dist/DriveLab.html", "dist/index.html");
console.log("Production entry: dist/index.html; alternate: dist/standard.html");
