import { readFile, writeFile, mkdir } from "node:fs/promises";
import { resolve } from "node:path";
import { build } from "vite";

// A single offline document keeps the game playable directly from a downloaded file.
const root = new URL("../", import.meta.url);
const media = [
  "asphalt.webp",
  "facade.webp",
  "grass.webp",
  "palm.webp",
  "sedan.webp",
  "sky.webp",
  "tree.webp",
];
async function asData(file, mime) {
  const data = await readFile(new URL("public/" + file, root));
  return "data:" + mime + ";base64," + data.toString("base64");
}
const resources = Object.fromEntries(
  await Promise.all(
    media.map(async (name) => [
      name,
      await asData("assets/" + name, "image/webp"),
    ]),
  ),
);
const result = await build({
  configFile: false,
  base: "./",
  plugins: [
    {
      name: "embedded-driving-assets",
      enforce: "pre",
      transform(source, id) {
        if (id.endsWith("/src/assets.js")) {
          return (
            "const media=" +
            JSON.stringify(resources) +
            "; export const assetUrl = name => media[name];"
          );
        }
      },
    },
  ],
  build: {
    write: false,
    modulePreload: false,
    cssCodeSplit: false,
    rollupOptions: { output: { format: "iife", name: "DriveLab", inlineDynamicImports: true } },
  },
});
const outputs = result.output;
const js = outputs.find((file) => file.type === "chunk" && file.isEntry).code;
let css = outputs.find((file) => file.fileName.endsWith(".css")).source;
for (const name of ["thai.woff", "display.woff", "starting-view.webp"]) {
  const uri = await asData(
    "assets/" + name,
    name.endsWith(".woff") ? "font/woff" : "image/webp",
  );
  css = css.replace(
    new RegExp("url\\([^)]*" + name.replace(".", "\\.") + "[^)]*\\)", "g"),
    () => 'url("' + uri + '")',
  );
}
let html = await readFile(new URL("index.html", root), "utf8");
html = html.replace(/\s*<link\s+rel="preload"[^>]*>/g, "");
html = html.replace(
  "./favicon.svg",
  await asData("favicon.svg", "image/svg+xml"),
);
html = html.replace("</head>", () => "<style>" + css + "</style>\n</head>");
html = html.replace(
  /<script type="module" src="[^"]+"><\/script>/,
  () =>
    '<script>' +
    js.replaceAll("</script", "<\\/script") +
    "</script>",
);
const notices = await Promise.all(
  [
    "public/assets/OFL-NotoSansThai.txt",
    "public/assets/OFL-BarlowCondensed.txt",
    "node_modules/three/LICENSE",
    "node_modules/lucide/LICENSE",
    "public/map-attribution.txt",
  ].map((path) => readFile(new URL(path, root), "utf8")),
);
html = html.replace(
  "</body>",
  () =>
    '<script type="text/plain" id="third-party-notices">' +
    notices.join("\n\n") +
    "</script>\n</body>",
);
await mkdir(resolve("dist"), { recursive: true });
await writeFile(resolve("dist/DriveLab.html"), html);
console.log("Offline game written to dist/DriveLab.html");
