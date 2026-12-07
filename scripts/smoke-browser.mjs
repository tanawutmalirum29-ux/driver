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


async function touchCockpit(name, engine, size, launch = {}, realTouch = false) {
  const browser = await engine.launch(launch);
  try {
    const page = await browser.newPage({ viewport: size, hasTouch: true, isMobile: true });
    const errors = [];
    page.on("pageerror", e => errors.push(e.message));
    await page.goto(url + "/?v=" + version, { waitUntil: "domcontentloaded", timeout: 60000 });
    await page.locator("#viewport.scene-ready").waitFor({ timeout: 60000 });
    assert.equal(await page.locator("html").evaluate(el => el.classList.contains("touch-layout")), true);
    const tap = selector => page.locator(selector).tap();
    const pressed = async selector => await page.locator(selector).getAttribute("aria-pressed");
    const waitPressed = async (selector, value) => {
      await page.waitForFunction(({ selector, value }) => document.querySelector(selector)?.getAttribute("aria-pressed") === value, { selector, value });
    };
    const pointer = (selector, type, id, fraction = 0.5, primary = false) => page.locator(selector).evaluate((el, { type, id, fraction, primary }) => {
      const r = el.getBoundingClientRect();
      el.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerType: "touch", pointerId: id, isPrimary: primary, button: 0, buttons: type === "pointerdown" ? 1 : 0, clientX: r.left + r.width * fraction, clientY: r.top + r.height / 2 }));
    }, { type, id, fraction, primary });
    const layout = await page.evaluate(() => {
      const panel = document.querySelector("#screen-panel").getBoundingClientRect();
      const scene = document.querySelector("#viewport").getBoundingClientRect();
      const coach = document.querySelector("#field-coach").getBoundingClientRect();
      const gear = document.querySelector(".touch-gearbar");
      return { ratio: scene.height / panel.height, coach: coach.height, overflow: gear.scrollWidth - gear.clientWidth };
    });
    assert.ok(layout.ratio >= 0.65, "Scene must occupy at least 65% of cockpit: " + JSON.stringify(layout));
    assert.ok(layout.coach <= 76, "Coach strip too tall: " + JSON.stringify(layout));
    assert.ok(layout.overflow <= 1, "Gear controls overflow: " + JSON.stringify(layout));
    assert.equal(await page.locator("#coach-detail").isHidden(), true);
    await tap("#field-coach [data-act=coach-details]");
    await page.locator("#coach-detail").waitFor({ state: "visible", timeout: 5000 });
    await tap("#field-coach [data-act=coach-details]");
    await page.locator("#coach-detail").waitFor({ state: "hidden", timeout: 5000 });
    const noCopy = await page.locator("#touch-engine").evaluate(el => {
      const style = getComputedStyle(el);
      return {
        selection: style.userSelect || style.webkitUserSelect,
        contextBlocked: !el.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true })),
        selectionBlocked: !el.dispatchEvent(new Event("selectstart", { bubbles: true, cancelable: true }))
      };
    });
    assert.deepEqual(noCopy, { selection: "none", contextBlocked: true, selectionBlocked: true });
    await tap("#viewport [data-act=fullscreen]");
    await page.waitForFunction(() => !!document.fullscreenElement || document.querySelector("#screen-panel").classList.contains("fullscreen-fallback"));
    const fullRatio = await page.evaluate(() => document.querySelector("#viewport").getBoundingClientRect().height / document.querySelector("#screen-panel").getBoundingClientRect().height);
    assert.ok(fullRatio >= 0.68, "Fullscreen scene too small: " + fullRatio);
    assert.equal(await page.locator("#touch-engine").isVisible(), true);
    await tap("#touch-belt");
    await waitPressed("#touch-belt", "true");
    for (const view of ["rear", "left", "right", "front"]) {
      const button = '#field-coach [data-act="view-' + view + '"]';
      await page.locator(button).waitFor({ timeout: 8000 });
      await tap(button);
    }
    await page.locator("#field-coach [data-act=brake-lock]").waitFor({ timeout: 8000 });
    // One finger holds the actual brake while another operates the permanent ignition.
    await pointer(".touch-brake", "pointerdown", 21, 0.5, true);
    await page.locator("#field-coach [data-act=engine]").waitFor({ timeout: 8000 });
    await pointer("#touch-engine", "pointerdown", 22);
    await pointer("#touch-engine", "pointerup", 22);
    await waitPressed("#touch-engine", "true");
    await page.locator("#field-coach [data-act=next]").waitFor({ timeout: 8000 });
    await pointer(".touch-brake", "pointerup", 21, 0.5, true);
    await tap("#viewport [data-act=fullscreen]");
    await page.waitForFunction(() => !document.fullscreenElement && !document.querySelector("#screen-panel").classList.contains("fullscreen-fallback"));
    await tap(".mode-switch [data-mode=free]");
    await pointer(".touch-brake", "pointerdown", 23, 0.5, true);
    await pointer('.touch-gears [data-act="gear-D"]', "pointerdown", 24);
    await pointer('.touch-gears [data-act="gear-D"]', "pointerup", 24);
    await waitPressed('.touch-gears [data-act="gear-D"]', "true");
    await pointer("#touch-parking", "pointerdown", 25);
    await pointer("#touch-parking", "pointerup", 25);
    await waitPressed("#touch-parking", "false");
    await pointer(".touch-brake", "pointerup", 23, 0.5, true);
    await pointer("#steering-pad", "pointerdown", 31, 0.9, true);
    await pointer(".touch-gas", "pointerdown", 32);
    await page.waitForFunction(() => Number(document.querySelector("#steering-pad").getAttribute("aria-valuenow")) > 5 && document.querySelector(".touch-gas").classList.contains("pressed"));
    await pointer(".touch-gas", "pointercancel", 32);
    assert.equal(await page.locator(".touch-gas").evaluate(el => el.classList.contains("pressed")), false);
    assert.ok(Number(await page.locator("#steering-pad").getAttribute("aria-valuenow")) > 0);
    await pointer("#steering-pad", "pointerup", 31, 0.9, true);
    await page.waitForFunction(() => Math.abs(Number(document.querySelector("#steering-pad").getAttribute("aria-valuenow"))) < 3);
    if (realTouch) {
      const cdp = await page.context().newCDPSession(page);
      const w = await page.locator("#steering-pad").boundingBox();
      const g = await page.locator(".touch-gas").boundingBox();
      await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: w.x + w.width * .85, y: w.y + w.height / 2, id: 1 }, { x: g.x + g.width / 2, y: g.y + g.height / 2, id: 2 }] });
      await page.waitForFunction(() => Number(document.querySelector("#steering-pad").getAttribute("aria-valuenow")) > 5 && document.querySelector(".touch-gas").classList.contains("pressed"));
      await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
      await page.waitForFunction(() => !document.querySelector(".touch-gas").classList.contains("pressed"));
    }
    assert.deepEqual(errors, []);
    console.log(name + ": compact layout, no copy, fullscreen, brake+ignition, independent multitouch passed (scene " + Math.round(fullRatio * 100) + "%)");
  } finally { await browser.close(); }
}

try {
  await waitForServer();
  await smoke("desktop", chromium, { args: ["--enable-unsafe-swiftshader"] }, { width: 1280, height: 800 });
  await smoke("Canvas fallback", chromium, { args: ["--disable-webgl"] }, { width: 844, height: 390 }, { forceCanvas: true });
  await smoke("tablet WebKit", webkit, {}, { width: 1024, height: 768 });
  await touchCockpit("iPad WebKit landscape", webkit, { width: 1366, height: 1024 });
  await touchCockpit("phone Chromium landscape", chromium, { width: 844, height: 390 }, { args: ["--enable-unsafe-swiftshader"] }, true);
  if (!remote) {
    await smoke("alternate Vite entry", chromium, { args: ["--enable-unsafe-swiftshader"] }, { width: 1280, height: 800 }, { path: "/standard.html", selfContained: false });
    await missingModuleRecovery();
  }
} finally { server?.kill(); }
