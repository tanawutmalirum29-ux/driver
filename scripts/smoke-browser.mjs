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

async function checkHeadLook(page) {
  // A stationary car makes even a slight movement of the cabin layer measurable.
  await page.locator(".mode-switch [data-mode=lesson]").click();
  await page.waitForFunction(() => !document.querySelector("#scene-message").classList.contains("show") &&
    new DOMMatrix(getComputedStyle(document.querySelector("#seat")).transform).a === 1);
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  const cabin = page.locator("#cabin"), monitor = page.locator("#dash-console");
  const dashboard = await cabin.evaluateHandle(canvas => canvas.toDataURL());
  const bounds = await monitor.boundingBox();
  const box = await page.locator("#viewport").boundingBox();
  const clip = { x: box.x + box.width * 0.41, y: box.y + box.height * 0.27,
    width: box.width * 0.18, height: box.height * 0.15 };
  const sampleRoad = async () => {
    const screenshot = await page.screenshot({ clip });
    return page.evaluate(async encoded => {
      const frame = new Image();
      frame.src = "data:image/png;base64," + encoded;
      await frame.decode();
      const sample = document.createElement("canvas");
      sample.width = 48;
      sample.height = 24;
      const ctx = sample.getContext("2d");
      ctx.drawImage(frame, 0, 0, sample.width, sample.height);
      return Array.from(ctx.getImageData(0, 0, sample.width, sample.height).data);
    }, screenshot.toString("base64"));
  };
  const road = await sampleRoad();
  // Ignore small rasterization differences and wait for the compositor to show the new view.
  const expectRoad = async (matches, message) => {
    const deadline = Date.now() + 10000;
    let difference;
    do {
      const current = await sampleRoad();
      difference = current.reduce((total, value, i) => total + Math.abs(value - road[i]), 0) / road.length;
      if (matches ? difference < 3 : difference > 7) return;
    } while (Date.now() < deadline);
    assert.fail(message + " (mean pixel difference " + difference.toFixed(2) + ")");
  };
  const parked = async () => {
    assert.ok(await cabin.evaluate((canvas, initial) => canvas.toDataURL() === initial, dashboard),
      "Looking around must leave every dashboard pixel in place");
    assert.deepEqual(await monitor.boundingBox(), bounds, "The physical controls must stay aligned");
    assert.equal(await page.locator("#cabin-wheel").getAttribute("aria-valuenow"), "0");
  };
  const x = box.x + box.width * 0.59, y = box.y + box.height * 0.32;
  for (const [dx, dy] of [[-0.26, 0], [0, 0.24]]) {
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + box.width * dx, y + box.height * dy, { steps: 5 });
    await page.mouse.up();
    assert.equal(await page.locator("#look-hint").innerText(), "แตะเพื่อมองหน้า");
    await expectRoad(false, "Dragging should rotate the outside view");
    await parked();
    await page.mouse.click(x, y);
    assert.equal(await page.locator("#look-hint").innerText(), "ลากเพื่อหันมอง");
    await expectRoad(true, "Returning from a drag should restore the original road heading");
  }
  for (const key of ["j", "l"]) {
    await page.keyboard.press(key);
    await expectRoad(false, "A shoulder check should rotate the eye camera");
    await parked();
  }
  await page.keyboard.press("k");
  await expectRoad(true, "Recentring should restore the original road heading");
  await dashboard.dispose();
}

async function checkPracticalLessons(page) {
  for (const [index, title] of [[2, "เลี้ยวซ้ายเข้าทางแยก"], [7, "เลี้ยวขวาให้ทางรถสวน"], [8, "ให้ทางคนข้ามทางม้าลาย"]]) {
    await page.locator("nav [data-nav=lessons]").click();
    assert.equal(await page.locator("#dialog [data-lesson]").count(), 9);
    await page.locator('#dialog [data-lesson="' + index + '"]').click();
    assert.equal(await page.locator("#lesson-panel h2").innerText(), title);
    await page.locator("#lesson-panel [data-act=start]").click();
    assert.equal(await page.locator("#system-status").textContent(), "กำลังฝึกขับ");
  }
  await page.locator("nav [data-nav=guide]").click();
  await page.locator('#dialog [data-guide="junctions"]').click();
  assert.ok(await page.locator("#dialog").getByText("รถสองล้อข้างคัน", { exact: true }).isVisible());
  await page.keyboard.press("Escape");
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
    // Focus stays within the cockpit, and a tap on the scene exits every mirror.
    await page.locator(".mode-switch [data-mode=free]").click();
    for (const view of ["rear", "left", "right"]) {
      await page.locator('#mirror-hotspots [data-view="' + view + '"]').click();
      await page.waitForFunction(v => document.querySelector("#viewport").dataset.view === v &&
        new DOMMatrix(getComputedStyle(document.querySelector("#seat")).transform).a > 1.5, view);
      const cabinVisible = await page.locator("#cabin").evaluate(canvas => {
        const ctx = canvas.getContext("2d");
        const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
        for (let i = 3; i < pixels.length; i += 400) if (pixels[i] > 200) return true;
        return false;
      });
      assert.ok(cabinVisible, "A focused mirror should still show its housing and cabin");
      await page.locator("#leave-view").click({ position: { x: 150, y: 70 } });
      await page.waitForFunction(() => document.querySelector("#viewport").dataset.view === "front" &&
        new DOMMatrix(getComputedStyle(document.querySelector("#seat")).transform).a < 1.01);
    }
    const hazard = page.locator('#cabin-controls [data-act="hazards"]');
    await hazard.click();
    assert.equal(await hazard.getAttribute("aria-pressed"), "true");
    await page.keyboard.press("v");
    assert.equal(await hazard.getAttribute("aria-pressed"), "false");
    await page.keyboard.down("s");
    await page.keyboard.press("2");
    assert.equal(await page.locator("#dash-console").getAttribute("data-camera"), "rear");
    assert.equal(await page.locator("#viewport").getAttribute("data-view"), "front");
    await page.locator("#dash-console").click();
    assert.equal(await page.locator("#viewport").getAttribute("data-view"), "console");
    await page.keyboard.press("k");
    await page.keyboard.press("h");
    await page.waitForFunction(() => new DOMMatrix(getComputedStyle(document.querySelector("#seat")).transform).a === 1 &&
      !document.querySelector("#scene-message").classList.contains("show"));
    // Sample just the road video while stopped in R on either renderer. Only
    // the vehicle pose changes between these two frames.
    const monitor = await page.locator("#dash-console").boundingBox();
    const clip = { x: monitor.x + monitor.width * 0.2, y: monitor.y + monitor.height * 0.32,
      width: monitor.width * 0.6, height: monitor.height * 0.45 };
    const before = await page.screenshot({ clip });
    await page.keyboard.up("s");
    await page.keyboard.down("w");
    await page.waitForFunction(() => Number(document.querySelector("#speed").textContent) >= 5);
    await page.keyboard.up("w");
    await page.keyboard.down("s");
    await page.waitForFunction(() => Number(document.querySelector("#speed").textContent) === 0);
    await page.waitForTimeout(250);
    assert.notDeepEqual(await page.screenshot({ clip }), before, "The live rear image should move with the car");
    await page.keyboard.press("1");
    await page.keyboard.up("s");
    assert.equal(await page.locator("#dash-console").getAttribute("data-camera"), "map");
    await checkHeadLook(page);
    if (name === "desktop") await checkPracticalLessons(page);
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
    const pointer = (selector, type, id, fraction = 0.5, primary = false, vertical = 0.5) => page.locator(selector).evaluate((el, { type, id, fraction, primary, vertical }) => {
      const r = el.getBoundingClientRect();
      el.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerType: "touch", pointerId: id, isPrimary: primary, button: 0, buttons: type === "pointerdown" || type === "pointermove" ? 1 : 0, clientX: r.left + r.width * fraction, clientY: r.top + r.height * vertical }));
    }, { type, id, fraction, primary, vertical });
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
    const dashBox = await page.locator("#dash-console").boundingBox();
    await pointer("#viewport", "pointerdown", 51, 0.62, true, 0.3);
    await pointer("#viewport", "pointermove", 51, 0.24, true, 0.4);
    await pointer("#viewport", "pointerup", 51, 0.24, true, 0.4);
    assert.equal(await page.locator("#look-hint").innerText(), "แตะเพื่อมองหน้า");
    assert.deepEqual(await page.locator("#dash-console").boundingBox(), dashBox);
    await tap("#inspect-tools [data-view=front]");
    await pointer(".touch-brake", "pointerdown", 23, 0.5, true);
    await pointer('.touch-gears [data-act="gear-D"]', "pointerdown", 24);
    await pointer('.touch-gears [data-act="gear-D"]', "pointerup", 24);
    await waitPressed('.touch-gears [data-act="gear-D"]', "true");
    await pointer("#touch-parking", "pointerdown", 25);
    await pointer("#touch-parking", "pointerup", 25);
    await waitPressed("#touch-parking", "false");
    await pointer(".touch-brake", "pointerup", 23, 0.5, true);
    // Hit-test the transparent padding rather than dispatching to the wheel:
    // that space must belong to steering, not the scene behind it.
    const initialHint = await page.locator("#look-hint").innerText();
    const zone = await page.evaluate(() => {
      const w = document.querySelector("#steering-pad").getBoundingClientRect();
      const z = document.querySelector(".wheel-control").getBoundingClientRect();
      const x = (z.left + w.left) / 2, y = w.top + w.height / 2;
      const hit = document.elementFromPoint(x, y);
      return { x, y, width: w.width, padding: w.left - z.left,
        steeringOnly: !!hit?.closest(".wheel-control") && !hit?.closest("#steering-pad") };
    });
    assert.ok(zone.width >= Math.min(166, size.height * 0.20), "Steering wheel is too small");
    assert.ok(zone.padding > 2 && zone.steeringOnly, "Left steering padding must own the hit: " + JSON.stringify(zone));
    const zonePointer = (type, id, x, y) => page.evaluate(({ type, id, x, y }) => {
      const target = document.elementFromPoint(x, y) || document.querySelector("#viewport");
      target.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true,
        pointerType: "touch", pointerId: id, isPrimary: id === 61, button: 0,
        buttons: type === "pointerdown" || type === "pointermove" ? 1 : 0, clientX: x, clientY: y }));
    }, { type, id, x, y });
    await zonePointer("pointerdown", 61, zone.x, zone.y);
    await zonePointer("pointermove", 61, zone.x + zone.width * 0.30, zone.y);
    await page.waitForFunction(() => Number(document.querySelector("#steering-pad").getAttribute("aria-valuenow")) > 5);
    await zonePointer("pointerdown", 62, zone.x, zone.y);
    await pointer("#viewport", "pointermove", 62, 0.6, false, 0.3);
    await pointer("#viewport", "pointerup", 62, 0.6, false, 0.3);
    await pointer("#viewport", "pointermove", 61, 0.6, true, 0.3);
    assert.equal(await page.locator("#look-hint").innerText(), initialHint, "Steering contact must not move head-look");
    await pointer("#viewport", "pointercancel", 61, 0.6, true, 0.3);
    await page.waitForFunction(() => document.querySelector("#steering-pad").getAttribute("aria-valuenow") === "0");
    await pointer("#steering-pad", "pointerdown", 31, 0.9, true);
    assert.equal(await page.locator("#steering-pad").getAttribute("aria-valuenow"), "0");
    await pointer("#steering-pad", "pointermove", 31, 0.5, true, 0.88);
    await pointer(".touch-gas", "pointerdown", 32);
    await page.waitForFunction(() => Number(document.querySelector("#steering-pad").getAttribute("aria-valuenow")) > 5 && document.querySelector(".touch-gas").classList.contains("pressed"));
    await pointer(".touch-gas", "pointercancel", 32);
    assert.equal(await page.locator(".touch-gas").evaluate(el => el.classList.contains("pressed")), false);
    assert.ok(Number(await page.locator("#steering-pad").getAttribute("aria-valuenow")) > 0);
    await pointer("#viewport", "pointerup", 31, 0.35, true);
    await page.waitForFunction(() => Math.abs(Number(document.querySelector("#steering-pad").getAttribute("aria-valuenow"))) < 3);
    if (realTouch) {
      const cdp = await page.context().newCDPSession(page);
      const w = await page.locator("#steering-pad").boundingBox();
      const g = await page.locator(".touch-gas").boundingBox();
      await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: w.x + w.width * .85, y: w.y + w.height / 2, id: 1 }, { x: g.x + g.width / 2, y: g.y + g.height / 2, id: 2 }] });
      await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [
        { x: w.x + w.width / 2, y: w.y + w.height * .88, id: 1 },
        { x: g.x + g.width / 2, y: g.y + g.height / 2, id: 2 },
      ] });
      await page.waitForFunction(() => Number(document.querySelector("#steering-pad").getAttribute("aria-valuenow")) > 5 && document.querySelector(".touch-gas").classList.contains("pressed"));
      await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [
        { x: w.x + w.width * 1.08, y: w.y + w.height * .9, id: 1 },
        { x: g.x - 16, y: g.y + g.height / 2, id: 2 },
      ] });
      await page.waitForTimeout(850);
      await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
      await page.waitForFunction(() => !document.querySelector(".touch-gas").classList.contains("pressed")
        && document.querySelector("#steering-pad").getAttribute("aria-valuenow") === "0");
    }
    // Losing the window during a long hold clears both pedal and steering on resume.
    await pointer("#steering-pad", "pointerdown", 40, 0.5, true);
    await pointer("#steering-pad", "pointermove", 40, 0.85, true);
    await pointer(".touch-gas", "pointerdown", 41);
    await page.waitForFunction(() => Number(document.querySelector("#steering-pad").getAttribute("aria-valuenow")) > 5);
    await page.evaluate(() => window.dispatchEvent(new Event("blur")));
    await page.waitForFunction(() => document.querySelector("#system-status").textContent === "พักการฝึก" &&
      document.querySelector("#steering-pad").getAttribute("aria-valuenow") === "0" &&
      !document.querySelector(".touch-gas").classList.contains("pressed"));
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
