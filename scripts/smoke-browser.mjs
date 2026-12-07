import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { readFile } from "node:fs/promises";
import { chromium, webkit } from "playwright";

const remote = process.env.DRIVELAB_URL;
const url = (remote || "http://127.0.0.1:4173").replace(/\/$/, "");
const version = JSON.parse(await readFile(new URL("../package.json", import.meta.url), "utf8")).version;
const server = remote ? null : spawn(process.execPath, ["node_modules/vite/bin/vite.js", "preview", "--host", "127.0.0.1", "--port", "4173", "--strictPort"], { stdio: "inherit" });

async function waitForServer() {
  for (let i = 0; i < (remote ? 40 : 100); i++) {
    if (server && server.exitCode !== null) throw new Error("Preview server exited");
    try {
      const response = await fetch(url + "/version.json?probe=" + Date.now(), { cache: "no-store", signal: AbortSignal.timeout(5000) });
      if (response.ok && (await response.json()).version === version) return;
    } catch {}
    await new Promise(resolve => setTimeout(resolve, remote ? 5000 : 200));
  }
  throw new Error("Version " + version + " was not available at " + url);
}

async function smoke(name, engine, launch, viewport, { forceCanvas = false, path = "/", selfContained = true } = {}) {
  const browser = await engine.launch(launch);
  try {
    const page = await browser.newPage({ viewport, hasTouch: name !== "desktop" });
    const errors = [], scripts = [], failed = [];
    page.on("pageerror", error => errors.push(error.message));
    page.on("request", request => { if (request.resourceType() === "script") scripts.push(request.url()); });
    page.on("requestfailed", request => { if (["script", "image"].includes(request.resourceType())) failed.push(request.url()); });
    await page.goto(url + path + "?v=" + version, { waitUntil: "domcontentloaded", timeout: 60000 });
    await page.locator("#viewport.scene-ready").waitFor({ timeout: 60000 });
    assert.equal(await page.locator("#startup-status").isHidden(), true);
    assert.equal(await page.locator("#system-status").textContent(), "ระบบพร้อม");
    const renderer = await page.locator("#viewport").getAttribute("data-renderer");
    assert.ok(["webgl", "canvas"].includes(renderer));
    if (forceCanvas) assert.equal(renderer, "canvas");
    await page.keyboard.press("b");
    assert.equal(await page.locator("#system-status").textContent(), "กำลังฝึกขับ");
    await page.keyboard.press("Escape");
    assert.equal(await page.locator("#system-status").textContent(), "พักการฝึก");
    await page.keyboard.press("Escape");
    assert.equal(await page.locator("#system-status").textContent(), "กำลังฝึกขับ");
    assert.deepEqual(errors, []);
    assert.deepEqual(failed, []);
    if (selfContained) assert.deepEqual(scripts, [], "Main page must not request external scripts");
    console.log(name + ": ready, input, pause/resume passed (" + renderer + ") at " + url + path);
  } finally { await browser.close(); }
}
async function missingModuleRecovery() {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    await page.route("**/assets/*.js", route => route.abort());
    await page.goto(url + "/standard.html", { waitUntil: "domcontentloaded" });
    await page.locator("#boot-actions").waitFor({ state: "visible", timeout: 20000 });
    await page.unroute("**/assets/*.js");
    await page.locator("#boot-alternative").click();
    await page.locator("#viewport.scene-ready").waitFor({ timeout: 60000 });
    console.log("Failed module: visible recovery and self-contained entry passed");
  } finally { await browser.close(); }
}

try {
  await waitForServer();
  await smoke("desktop", chromium, { args: ["--enable-unsafe-swiftshader"] }, { width: 1280, height: 800 });
  await smoke("Canvas fallback", chromium, { args: ["--disable-webgl"] }, { width: 844, height: 390 }, { forceCanvas: true });
  await smoke("tablet WebKit", webkit, {}, { width: 1024, height: 768 });
  if (!remote) {
    await smoke("alternate Vite entry", chromium, { args: ["--enable-unsafe-swiftshader"] }, { width: 1280, height: 800 }, { path: "/standard.html", selfContained: false });
    await missingModuleRecovery();
  }
} finally { server?.kill(); }
