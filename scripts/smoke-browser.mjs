import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { chromium, webkit } from "playwright";
import { lessons } from "../src/lessons.js";
import { Vehicle } from "../src/vehicle.js";

const remote = process.env.DRIVELAB_URL;
const evidence=process.env.DRIVELAB_EVIDENCE;
if(evidence) await mkdir(evidence,{recursive:true});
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

async function pose(page, yaw, pitch) {
  await page.waitForFunction(
    ([y, p]) => {
      const v = document.querySelector("#viewport").dataset;
      return (
        Math.abs(Number(v.headYaw) - y) < 0.025 && (p === null || Math.abs(Number(v.headPitch) - p) < 0.025)
      );
    },
    [yaw, pitch ?? null],
  );
}
async function drag(page, dx, dy) {
  const b = await page.locator("#viewport").boundingBox(),
    x = b.x + b.width * 0.53,
    y = b.y + b.height * 0.34;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + b.width * dx, y + b.height * dy, { steps: 5 });
  await page.mouse.up();
}
async function snapshot(page, name, save) {
  const png = await page
    .locator("#viewport")
    .screenshot({ ...(save && evidence ? { path: evidence + "/" + name + ".png" } : {}) });
  return page.evaluate(async (encoded) => {
    const img = new Image();
    img.src = "data:image/png;base64," + encoded;
    await img.decode();
    const c = document.createElement("canvas");
    c.width = 80;
    c.height = 44;
    const ctx = c.getContext("2d");
    ctx.drawImage(img, 0, 0, 80, 44);
    return Array.from(ctx.getImageData(0, 0, 80, 44).data);
  }, png.toString("base64"));
}
function difference(a, b, row = 0) {
  let sum = 0,
    n = 0;
  for (let i = 80 * 4 * row; i < a.length; i++)
    if (i % 4 !== 3) {
      sum += Math.abs(a[i] - b[i]);
      n++;
    }
  return sum / n;
}
async function checkHeadLook(page, save) {
  const v = page.locator("#viewport"),
    monitor = page.locator("#dash-console"),
    hud = page.locator(".view-header");
  await page.locator(".mode-switch [data-mode=lesson]").click();
  await pose(page, 0, -0.192);
  const spawn = new Vehicle(lessons[0].setup);
  await page.waitForFunction(
    (expected) =>
      document.querySelector("#viewport").dataset.vehiclePose === expected &&
      !document.querySelector("#scene-message").classList.contains("show"),
    [spawn.x, spawn.z, spawn.yaw].map((n) => n.toFixed(4)).join(","),
  );
  const initialPose = await v.getAttribute("data-vehicle-pose"),
    bounds = await monitor.boundingBox(),
    hudBox = await hud.boundingBox();
  const base = await snapshot(page, "front", save);
  for (const [name, dx, dy, yaw, pitch, key] of [
    ["left", 0.24, 0, -1.219, -0.192],
    ["right", -0.24, 0, 1.219, -0.192],
    ["down", 0, -0.3, 0, -0.868],
    ["up", 0, 0.3, 0, 0.441],
    ["blind-left", 0, 0, -2.234, -0.192, "j"],
    ["blind-right", 0, 0, 2.234, -0.192, "l"],
  ]) {
    if (key) await page.keyboard.press(key);
    else await drag(page, dx, dy);
    await pose(page, yaw, pitch);
    assert.equal(await v.getAttribute("data-vehicle-pose"), initialPose);
    assert.equal(await page.locator("#steering-pad").getAttribute("aria-valuenow"), "0");
    assert.deepEqual(await hud.boundingBox(), hudBox);
    assert.notDeepEqual(await monitor.boundingBox(), bounds, "The projected console follows the camera");
    assert.ok(
      difference(base, await snapshot(page, name, save), 25) > 10,
      "Cabin pixels must change in " + name,
    );
    // The user can recenter with one tap, including after a shoulder check.
    if (name === "left") {
      const r = await v.boundingBox();
      await page.mouse.click(r.x + r.width * 0.52, r.y + r.height * 0.32);
    } else await page.keyboard.press("k");
    await pose(page, 0, -0.192);
  }
  assert.ok(
    difference(base, await snapshot(page, "returned", false)) < 9,
    "The entire parked scene returns to its original orientation",
  );
}
async function checkPracticalLessons(page) {
  for (let index = 0; index < 9; index++) {
    await page.locator("nav [data-nav=lessons]").click();
    const buttons = page.locator("#dialog [data-lesson]");
    assert.equal(await buttons.count(), 9);
    const card = buttons.nth(index),
      label = await card.innerText();
    await card.click();
    assert.ok(label.includes(await page.locator("#lesson-panel h2").innerText()));
    await page.locator("#lesson-panel [data-act=start]").click();
    assert.equal(await page.locator("#system-status").textContent(), "กำลังฝึกขับ");
  }
  await page.locator("nav [data-nav=guide]").click();
  await page.locator('#dialog [data-guide="junctions"]').click();
  assert.ok(await page.locator("#dialog").getByText("รถสองล้อข้างคัน", { exact: true }).isVisible());
  await page.keyboard.press("Escape");
}
async function sampleMovingFrames(page, name, renderer) {
  const measured = await page.evaluate(
    () =>
      new Promise((resolve) => {
        const samples = [];
        let start = 0,
          previous = 0;
        const world = document.querySelector("#world");
        function tick(now) {
          if (!start) start = now;
          if (previous && now - start > 800) samples.push(now - previous);
          previous = now;
          if (now - start < 3200 || samples.length < 4) {
            requestAnimationFrame(tick);
            return;
          }
          samples.sort((a, b) => a - b);
          const mean = samples.reduce((a, b) => a + b, 0) / samples.length;
          resolve({
            frames: samples.length,
            fps: +(1000 / mean).toFixed(1),
            meanMs: +mean.toFixed(1),
            p95Ms: +samples[Math.ceil(samples.length * 0.95) - 1].toFixed(1),
            width: world.width,
            height: world.height,
          });
        }
        requestAnimationFrame(tick);
      }),
  );
  console.log(name + " moving (" + renderer + "): " + JSON.stringify(measured));
  if (evidence)
    await writeFile(
      evidence + "/" + name.replaceAll(" ", "-") + "-timing.json",
      JSON.stringify({ renderer, ...measured }, null, 2),
    );
}

async function smoke(
  name,
  engine,
  launch,
  viewport,
  { forceCanvas = false, path = "/", selfContained = true } = {},
) {
  const browser = await engine.launch(launch);
  try {
    const page = await browser.newPage({ viewport, hasTouch: false });
    const errors = [],
      scripts = [],
      failed = [];
    page.on("pageerror", (error) => errors.push(error.message));
    page.on("request", (request) => {
      if (request.resourceType() === "script") scripts.push(request.url());
    });
    page.on("requestfailed", (request) => {
      if (["script", "image"].includes(request.resourceType())) failed.push(request.url());
    });
    await page.goto(url + path + "?v=" + version, { waitUntil: "domcontentloaded", timeout: 60000 });
    await page.locator("#viewport.scene-ready").waitFor({ timeout: 60000 });
    assert.equal(await page.locator("#startup-status").isHidden(), true);
    assert.equal(await page.locator("#system-status").textContent(), "ระบบพร้อม");
    const renderer = await page.locator("#viewport").getAttribute("data-renderer");
    assert.ok(["webgl", "canvas"].includes(renderer));
    if (forceCanvas) assert.equal(renderer, "canvas");
    if (name === "desktop") assert.equal(renderer, "webgl", "The WebGL path must render a real frame");
    await page.keyboard.press("b");
    assert.equal(await page.locator("#system-status").textContent(), "กำลังฝึกขับ");
    await page.keyboard.press("Escape");
    assert.equal(await page.locator("#system-status").textContent(), "พักการฝึก");
    await page.keyboard.press("Escape");
    assert.equal(await page.locator("#system-status").textContent(), "กำลังฝึกขับ");
    await page.locator(".mode-switch [data-mode=free]").click();
    const v = page.locator("#viewport");
    for (const [view, turn] of [
      ["rear", 0],
      ["left", 0.17],
      ["right", -0.12],
    ]) {
      if (turn) {
        await drag(page, turn, 0);
        await pose(page, (-turn / 0.44) * 2.234);
      }
      const mirror = page.locator('#mirror-hotspots [data-view="' + view + '"]');
      await mirror.click();
      await page.waitForFunction((v) => document.querySelector("#viewport").dataset.view === v, view);
      await page.waitForFunction((v) => {
        const r = document.querySelector('#mirror-hotspots [data-view="' + v + '"]').getBoundingClientRect();
        const b = document.querySelector("#viewport").getBoundingClientRect();
        return Math.abs(r.x + r.width / 2 - b.x - b.width / 2) < b.width * 0.06 && r.width < b.width * 0.72;
      }, view);
      if (name === "desktop") await snapshot(page, "mirror-" + view, true);
      await mirror.click();
      await pose(page, 0, -0.192);
    }
    const key = (name) => page.locator('#cabin-controls [data-act="' + name + '"]');
    // Actuate switches at the projected faces on the actual mesh.
    await key("hazards").click();
    assert.equal(await key("hazards").getAttribute("aria-pressed"), "true");
    await key("hazards").click();
    assert.equal(await key("hazards").getAttribute("aria-pressed"), "false");
    for (const ctl of ["engine", "belt"]) {
      await key(ctl).click();
      assert.equal(await key(ctl).getAttribute("aria-pressed"), "false");
    }
    await key("belt").click();
    await page.keyboard.down("s");
    await key("engine").click();
    assert.equal(await key("engine").getAttribute("aria-pressed"), "true");
    for (const ctl of ["signal-left", "signal-right"]) {
      await key(ctl).click();
      assert.equal(await key(ctl).getAttribute("aria-pressed"), "true");
    }
    await page.keyboard.press("x");
    await key("parking").click();
    assert.equal(await key("parking").getAttribute("aria-pressed"), "false");
    await drag(page, 0, -0.3);
    await pose(page, 0, -0.868);
    await key("gear-next").click();
    assert.equal(await page.locator("#dash-console").getAttribute("data-camera"), "rear");
    await page.keyboard.press("k");
    await pose(page, 0, -0.192);
    await page.locator("#dash-console").click();
    await page.waitForFunction(() => document.querySelector("#viewport").dataset.view === "console");
    await page.waitForFunction(() => Number(document.querySelector("#viewport").dataset.headPitch) < -0.38);
    const screen = await page.locator("#dash-console").boundingBox();
    const clip = {
      x: screen.x + screen.width * 0.19,
      y: screen.y + screen.height * 0.3,
      width: screen.width * 0.6,
      height: screen.height * 0.53,
    };
    await page.waitForTimeout(550);
    const straight = await page.screenshot({ clip });
    await page.keyboard.down("d");
    await page.waitForFunction(
      () => Number(document.querySelector("#steering-pad").getAttribute("aria-valuenow")) > 70,
    );
    assert.notDeepEqual(await page.screenshot({ clip }), straight, "Reverse guidelines must move while parked");
    await page.keyboard.up("d");
    await page.waitForFunction(
      () => document.querySelector("#steering-pad").getAttribute("aria-valuenow") === "0",
    );
    if (name === "desktop") await snapshot(page, "reverse-console", true);
    await page.locator(".perf-toggle").click();
    const parked = await v.getAttribute("data-vehicle-pose");
    await page.keyboard.up("s");
    await page.keyboard.down("w");
    await page.waitForFunction(() => Number(document.querySelector("#speed").textContent) >= 5);
    assert.notEqual(await v.getAttribute("data-vehicle-pose"), parked);
    assert.notDeepEqual(
      await page.screenshot({ clip }),
      straight,
      "Rear camera image must change with vehicle motion",
    );
    await page.keyboard.press("j");
    await pose(page, -2.234);
    await page.waitForFunction(() => /FPS.*ms/.test(document.querySelector("#frame-stats").textContent));
    await sampleMovingFrames(page, name, renderer);
    await page.keyboard.up("w");
    await page.keyboard.down("s");
    await page.waitForFunction(() => Number(document.querySelector("#speed").textContent) === 0);
    await page.keyboard.press("1");
    await page.keyboard.up("s");
    await page.keyboard.press("k");
    assert.equal(await page.locator("#dash-console").getAttribute("data-camera"), "map");
    await page.locator(".perf-toggle").click();
    await checkHeadLook(page, name === "desktop");
    if (name === "desktop") await checkPracticalLessons(page);
    assert.deepEqual(errors, []);
    assert.deepEqual(failed, []);
    if (selfContained) assert.deepEqual(scripts, [], "Main page must not request external scripts");
    console.log(name + ": ready, input, pause/resume passed (" + renderer + ") at " + url + path);
  } finally {
    await browser.close();
  }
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
    await page.waitForFunction(()=>Number(document.querySelector("#viewport").dataset.headYaw)>1);
    assert.notDeepEqual(await page.locator("#dash-console").boundingBox(), dashBox);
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
      const road=await page.locator("#viewport").boundingBox();
      const hands=[
        {x:w.x+w.width*1.08,y:w.y+w.height*.9,id:1},{x:g.x-16,y:g.y+g.height/2,id:2},
        {x:road.x+road.width*.57,y:road.y+road.height*.32,id:3}];
      await cdp.send("Input.dispatchTouchEvent",{type:"touchStart",touchPoints:hands});
      hands[2].x-=road.width*.21;
      await cdp.send("Input.dispatchTouchEvent",{type:"touchMove",touchPoints:hands});
      await page.waitForFunction(()=>Number(document.querySelector("#viewport").dataset.headYaw)>.6 &&
        Number(document.querySelector("#steering-pad").getAttribute("aria-valuenow"))>5 && document.querySelector(".touch-gas").classList.contains("pressed"));
      const brake=await page.locator(".touch-brake").boundingBox();
      hands.push({x:brake.x+brake.width*.5,y:brake.y+brake.height*.5,id:4});
      await cdp.send("Input.dispatchTouchEvent",{type:"touchStart",touchPoints:hands});
      await page.waitForFunction(()=>document.querySelector(".touch-brake").classList.contains("pressed"));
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

async function portraitRotation() {
  const portrait = await webkit.launch();
  try {
    const p = await portrait.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
    await p.goto(url);
    await p.locator("#viewport.scene-ready").waitFor({ timeout: 60000 });
    for (const size of [
      { width: 390, height: 844 },
      { width: 844, height: 390 },
      { width: 390, height: 844 },
    ]) {
      await p.setViewportSize(size);
      assert.ok(
        (await p.locator("#steering-pad").isVisible()) && (await p.locator(".touch-brake").isVisible()),
      );
      await p.keyboard.press("j");
      await pose(p, -2.234);
      await p.keyboard.press("k");
      await pose(p, 0);
      assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
    }
    console.log("WebKit phone portrait/landscape rotation passed");
  } finally {
    await portrait.close();
  }
}

const chromium3D = { args: ["--enable-unsafe-swiftshader"] };
const desktop = { width: 1280, height: 800 };
const suites = {
  chromium: () => smoke("desktop", chromium, chromium3D, desktop),
  canvas: () =>
    smoke("Canvas fallback", chromium, { args: ["--disable-webgl"] }, desktop, { forceCanvas: true }),
  webkit: () => smoke("tablet WebKit", webkit, {}, { width: 1024, height: 768 }),
  ipad: () => touchCockpit("iPad WebKit landscape", webkit, { width: 1366, height: 1024 }),
  phone: () =>
    touchCockpit("phone Chromium landscape", chromium, { width: 844, height: 390 }, chromium3D, true),
  portrait: portraitRotation,
  async packaging() {
    if (remote) return;
    await smoke("alternate Vite entry", chromium, chromium3D, desktop, {
      path: "/standard.html",
      selfContained: false,
    });
    await missingModuleRecovery();
  },
};
try {
  await waitForServer();
  for (const name of process.argv.length > 2 ? process.argv.slice(2) : Object.keys(suites)) {
    if (!Object.hasOwn(suites, name)) throw new Error("Unknown browser suite " + name);
    await suites[name]();
  }
} finally {
  server?.kill();
}
