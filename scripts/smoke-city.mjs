import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { readFile, mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { chromium, webkit } from "playwright";
import { cityMap } from "../src/city-map.js";

const remote = process.env.DRIVELAB_URL;
const evidence = process.env.DRIVELAB_CITY_EVIDENCE;
const mapOnly = process.argv.includes("--map-only");
const url = (remote || "http://127.0.0.1:4174").replace(/\/$/, "");
const version = JSON.parse(await readFile(new URL("../package.json", import.meta.url), "utf8")).version;
const server = remote ? null : spawn(process.execPath, [
  "node_modules/vite/bin/vite.js", "preview", "--host", "127.0.0.1", "--port", "4174", "--strictPort",
], { stdio: "inherit" });
if (evidence) await mkdir(evidence, { recursive: true });

async function waitForServer() {
  for (let attempt = 0; attempt < (remote ? 40 : 100); attempt++) {
    if (server && server.exitCode !== null) throw new Error("City preview server exited before startup");
    try {
      const response = await fetch(url + "/version.json?probe=" + Date.now(), {
        cache: "no-store", signal: AbortSignal.timeout(5000),
      });
      if (response.ok && (await response.json()).version === version) return;
    } catch {}
    await new Promise(resolve => setTimeout(resolve, remote ? 5000 : 200));
  }
  throw new Error(`Version ${version} was not available at ${url}`);
}

async function playerMode(page, mode) {
  await page.waitForFunction(mode => {
    const d = document.querySelector("#viewport").dataset;
    return d.playerMode === mode && (mode !== "walking" ||
      Math.hypot(Number(d.walkerX) - Number(d.carX), Number(d.walkerZ) - Number(d.carZ)) > 1.1);
  }, mode);
}
async function state(page) {
  return page.locator("#viewport").evaluate(el => {
    const d = el.dataset;
    return {
      map: d.map, mode: d.playerMode, renderer: d.renderer, atmosphere: d.atmosphere,
      car: { x: +d.carX, y: +d.carY, z: +d.carZ, yaw: +d.carYaw },
      walker: { x: +d.walkerX, y: +d.walkerY, z: +d.walkerZ, yaw: +d.walkerYaw, pitch: +d.walkerPitch },
    };
  });
}
const gap = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const difference = (a, b) => a.reduce((total, value, i) => total + Math.abs(value - b[i]), 0) / a.length;

async function captureRegion(page, selector, file) {
  const clip = await page.locator(selector).boundingBox();
  assert.ok(clip && Object.values(clip).every(Number.isFinite) && clip.width > 0 && clip.height > 0,
    "Screenshot target must have visible bounds: " + selector);
  // The game has already satisfied its state/position checks. Capture those
  // on-screen pixels directly: locator.screenshot adds a scroll/stability wait
  // which can exhaust its action timeout on a busy software-rendering runner.
  const png = await page.screenshot({ clip, timeout: 60000 });
  if (file && evidence) await writeFile(join(evidence, file + ".png"), png);
  return png;
}

async function sampleScene(page, file) {
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  const png = await captureRegion(page, "#viewport", file);
  return page.evaluate(async encoded => {
    const image = new Image();
    image.src = "data:image/png;base64," + encoded;
    await image.decode();
    const canvas = document.createElement("canvas");
    canvas.width = 80; canvas.height = 48;
    const ctx = canvas.getContext("2d");
    // The road and buildings, without relying on a changing HUD label.
    ctx.drawImage(image, image.width * 0.08, image.height * 0.14,
      image.width * 0.84, image.height * 0.62, 0, 0, 80, 48);
    return Array.from(ctx.getImageData(0, 0, 80, 48).data).filter((_, i) => i % 4 !== 3);
  }, png.toString("base64"));
}
function assertRendered(pixels, label) {
  const bins = new Set(pixels.map(value => Math.floor(value / 16)));
  assert.ok(bins.size > 6 && Math.max(...pixels) - Math.min(...pixels) > 60,
    label + " must show actual coloured scene detail, not a blank canvas");
}

async function waitDistance(page, point, distance, direction = "away") {
  await page.waitForFunction(({ point, distance, direction }) => {
    const d = document.querySelector("#viewport").dataset;
    const current = Math.hypot(Number(d.walkerX) - point.x, Number(d.walkerZ) - point.z);
    return direction === "away" ? current >= distance : current <= distance;
  }, { point, distance, direction }, { timeout: 30000 });
}

async function openMap(page) {
  await page.locator(".city-map-mini").click();
  await page.locator(".city-dialog").waitFor();
}
async function startDistrict(page, district, touch = false) {
  await openMap(page);
  const before = (await state(page)).car;
  await page.locator(`[data-select-district="${district.id}"]`).click();
  assert.deepEqual((await state(page)).car, before, "Previewing a district must not relocate the vehicle");
  const start = page.locator(`[data-start-district="${district.id}"]`);
  if (touch) await start.tap(); else await start.click();
  await playerMode(page, "driving");
  await page.waitForFunction(({ x, y, z, map }) => {
    const d = document.querySelector("#viewport").dataset;
    return d.map === map && Math.hypot(+d.carX - x, +d.carZ - z) < 0.1 &&
      Math.abs(+d.carY - y) < 0.25;
  }, { ...district, y: district.y ?? 0, map: cityMap.id });
  await page.locator(".city-dialog").waitFor({ state: "hidden" });
}

async function inspectRama2Map(page, name) {
  assert.equal(cityMap.id, "rama2", "The playable city must use the imported Rama II map");
  await openMap(page);
  assert.equal(await page.locator("#dialog [data-select-district]").count(), cityMap.districts.length);
  assert.equal(await page.locator("#dialog .district-pin").count(), cityMap.districts.length,
    "Every start point needs a visible map marker");
  for (const district of cityMap.districts) {
    assert.equal(await page.locator(`[data-select-district="${district.id}"]`).count(), 1,
      "Missing Rama II destination " + district.id);
  }
  const mapText = await page.locator("#dialog").textContent();
  assert.match(mapText, /พระราม\s*2/);
  assert.match(mapText, /บางขุนเทียน/);
  assert.doesNotMatch(mapText, /เจ้าพระยา|รัตนโกสินทร์|สุขุมวิท–อโศก/,
    "The replaced map must not retain central-Bangkok destination labels");
  if (evidence) await captureRegion(page, "#dialog", name + "-rama2-map");
  await page.locator("#dialog [data-act=close]").click();
  await page.locator("#dialog").waitFor({ state: "hidden" });
}

async function driveElevatedStart(page, label) {
  const start = (await state(page)).car;
  assert.ok(start.y > 5, label + " must start above the ground road");
  // Fresh district sessions already have their engine running and belt on.
  await page.keyboard.down("s");
  await page.keyboard.press("4");
  await page.keyboard.press("h");
  await page.keyboard.up("s");
  await page.keyboard.down("w");
  try {
    await page.waitForFunction(start => {
      const d = document.querySelector("#viewport").dataset;
      return Math.hypot(+d.carX - start.x, +d.carZ - start.z) > 2;
    }, start);
  } finally { await page.keyboard.up("w"); }
  await page.keyboard.down("s");
  await page.waitForFunction(() => Number(document.querySelector("#viewport").dataset.carStopped) === 1);
  await page.keyboard.press("1");
  await page.waitForFunction(() => document.querySelector("#gear").textContent === "P");
  await page.keyboard.press("h");
  await page.waitForFunction(() => Number(document.querySelector("#viewport").dataset.carParking) === 1);
  await page.keyboard.up("s");
  const stopped = (await state(page)).car;
  assert.ok(gap(stopped, start) > 2, label + " car must move through its driveable surface");
  assert.ok(stopped.y > 5 && Math.abs(stopped.y - start.y) < 1,
    label + " must drive along its deck without snapping to the road underneath");
}

async function walkingJourney(page, name) {
  const car = (await state(page)).car;
  assert.ok(Object.values(car).every(Number.isFinite), "Vehicle diagnostic coordinates are required");
  await page.keyboard.press("f");
  await playerMode(page, "walking");
  const start = (await state(page)).walker;
  assert.ok(Object.values(start).every(Number.isFinite), "Walking diagnostic coordinates are required");
  assert.ok(Math.abs(start.y - car.y) < 0.6, "Leaving the car must retain the same road elevation");
  const initial = await sampleScene(page, name + "-outside-car");
  assertRendered(initial, "Walking view");
  // exit() faces the parked car. Strafe along the street: backing away can
  // correctly stop at a shop wall on the pack's narrow local roads.
  await page.keyboard.down("d");
  try { await waitDistance(page, start, 2.9); }
  finally { await page.keyboard.up("d"); }
  assert.deepEqual((await state(page)).car, car, "Walking keys must never drive the parked vehicle");
  const moved = await sampleScene(page, name + "-walking");
  assert.ok(difference(initial, moved) > 1.5, "Walking must change the rendered world position");
  await page.keyboard.press("f");
  assert.equal((await state(page)).mode, "walking", "Cannot enter a car from too far away");
  await page.keyboard.down("a");
  try { await waitDistance(page, start, 0.6, "toward"); }
  finally { await page.keyboard.up("a"); }
  await page.keyboard.press("f");
  await playerMode(page, "driving");
  assert.deepEqual((await state(page)).car, car, "Re-entry keeps the same parked vehicle pose");
  await page.keyboard.press("b");
  await page.keyboard.down("s");
  await page.keyboard.press("4");
  await page.keyboard.press("h");
  await page.keyboard.up("s");
  await page.keyboard.down("w");
  try {
    await page.waitForFunction(() => Number(document.querySelector("#speed").textContent) > 2);
    await page.waitForFunction(start => {
      const d = document.querySelector("#viewport").dataset;
      return Math.hypot(+d.carX - start.x, +d.carZ - start.z) > 1;
    }, car);
    await page.keyboard.press("f");
    assert.equal((await state(page)).mode, "driving", "Exiting a moving car must be rejected");
  } finally { await page.keyboard.up("w"); }
  await page.keyboard.down("s");
  await page.waitForFunction(() => Number(document.querySelector("#viewport").dataset.carStopped) === 1);
  await page.keyboard.press("1");
  await page.waitForFunction(() => document.querySelector("#gear").textContent === "P");
  await page.keyboard.press("h");
  await page.waitForFunction(() => Number(document.querySelector("#viewport").dataset.carParking) === 1);
  await page.keyboard.up("s");
}

async function inspectMapAndAtmosphere(page, name) {
  assert.ok(cityMap.districts.length >= 4, "The city needs several real destinations");
  // Visit the local road and frontage-road starts, plus the physical flyover.
  // The expressway is a separate upper network; it is not a local crossing.
  const local = cityMap.districts.filter(d => d.kind !== "main" && !d.isolated);
  const starts = [...new Map([
    local.reduce((a, b) => a.x < b.x ? a : b),
    local.reduce((a, b) => a.x > b.x ? a : b),
    local.find(d => d.id === "bangkhunthian"),
    local.find(d => d.id === "flyover"),
    local.find(d => d.id === "central-rama2"),
  ].map(d => [d.id, d])).values()];
  for (const district of starts) {
    console.log(name + ": checking district " + district.id);
    await startDistrict(page, district);
    assertRendered(await sampleScene(page, name + "-" + district.id), district.name);
    if (district.id === "flyover") await driveElevatedStart(page, "Bang Khun Thian flyover");
    await page.locator("#explore-action").click();
    await playerMode(page, "walking");
    const outside = await state(page);
    assert.ok(Math.abs(outside.walker.y - outside.car.y) < 0.6,
      district.id + ": exiting on an elevated road must not drop the pedestrian below its deck");
    await page.locator("#explore-action").click();
    await playerMode(page, "driving");
  }
  const upper = cityMap.districts.find(d => d.id === "expressway");
  assert.ok(upper && upper.y > 15, "The map needs a separate upper expressway start");
  await startDistrict(page, upper);
  assert.ok((await state(page)).car.y > 15, "Expressway start must stay above the surface road");
  await driveElevatedStart(page, "Upper EXAT expressway");
  assertRendered(await sampleScene(page, name + "-expressway"), "Upper expressway");
  await startDistrict(page, local.find(d => d.id === "central-rama2"));
  const parked = (await state(page)).car;
  let daylight;
  for (const atmosphere of ["daylight", "sunset", "night", "rain"]) {
    console.log(name + ": checking atmosphere " + atmosphere);
    await openMap(page);
    await page.locator(`#dialog [data-atmosphere="${atmosphere}"]`).click();
    await page.waitForFunction(value => document.querySelector("#viewport").dataset.atmosphere === value, atmosphere);
    await page.locator("#dialog [data-act=close]").click();
    const pixels = await sampleScene(page, name + "-" + atmosphere);
    assertRendered(pixels, atmosphere + " view");
    if (atmosphere === "daylight") daylight = pixels;
    if (atmosphere === "night") assert.ok(difference(daylight, pixels) > 4,
      "Atmosphere selection must change rendered lighting");
    assert.deepEqual((await state(page)).car, parked, "Changing weather must not reset the car");
  }
  await page.keyboard.press("f");
  await playerMode(page, "walking");
  const another = local.find(d => gap(d, parked) > 20);
  assert.ok(another);
  await startDistrict(page, another);
  assert.equal((await state(page)).mode, "driving", "Travel to a district resets walking mode safely");
}

async function pointer(page, selector, type, id) {
  const element = page.locator(selector);
  const rect = await element.boundingBox();
  assert.ok(rect, "Missing visible touch target " + selector);
  if (type === "pointerdown" && await page.locator("#pause-veil").isHidden()) {
    const reachable = await page.evaluate(({ selector, x, y }) => {
      const target = document.querySelector(selector);
      const hit = document.elementFromPoint(x, y);
      return hit === target || target.contains(hit);
    }, { selector, x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 });
    assert.ok(reachable, "Walking control is obscured by another element: " + selector);
  }
  await element.dispatchEvent(type, {
    pointerId: id, pointerType: "touch", isPrimary: true, button: 0,
    buttons: type === "pointerdown" ? 1 : 0,
    clientX: rect.x + rect.width / 2, clientY: rect.y + rect.height / 2,
    bubbles: true, cancelable: true,
  });
}

async function touchMap(page, name) {
  const before = await state(page);
  await page.locator(".city-map-mini").tap();
  await page.locator("#dialog.city-dialog").waitFor();
  const fits = await page.locator("#dialog").evaluate(el => {
    const bounds = el.getBoundingClientRect();
    return bounds.left >= -1 && bounds.right <= innerWidth + 1 &&
      bounds.top >= -1 && bounds.bottom <= innerHeight + 1;
  });
  assert.ok(fits, "The map dialog must fit within the touch viewport");
  if (evidence) await captureRegion(page, "#dialog", name + "-map");
  await page.locator("#dialog [data-act=close]").tap();
  await page.locator("#dialog").waitFor({ state: "hidden" });
  const after = await state(page);
  assert.equal(after.mode, before.mode, "Opening a map should preserve walking/driving mode");
  assert.deepEqual(after.car, before.car, "Opening a map should not relocate the vehicle");
  console.log(name + ": touch minimap opens and closes correctly");
}

async function checkWalkingControlLayout(page, name) {
  const viewport = page.viewportSize();
  if (viewport.width > viewport.height && viewport.height <= 620)
    assert.ok(await page.locator("#field-coach").isHidden(), "Small-landscape walking coach must not overlap the controls");
  for (const selector of ['#walk-controls [data-hold="walk-backward"]', '#walk-controls [data-hold="walk-run"]']) {
    const receivesHit = await page.locator(selector).evaluate(el => {
      const b = el.getBoundingClientRect();
      const hit = document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2);
      return b.width > 0 && b.height > 0 && (hit === el || el.contains(hit));
    });
    assert.ok(receivesHit, "Walking target must remain clear: " + selector);
  }
  if (evidence) await captureRegion(page, "#screen-panel", name + "-touch-controls");
}

async function touchWalking(page, name) {
  await page.locator("#explore-action").tap();
  await playerMode(page, "walking");
  assert.ok(await page.locator("#walk-controls").isVisible(), "Walking controls must be visible on touch devices");
  await checkWalkingControlLayout(page, name);
  const before = await state(page);
  const backward = '#walk-controls [data-hold="walk-backward"]';
  await pointer(page, backward, "pointerdown", 71);
  try {
    // Release within the browser's polling frame. A second protocol round trip
    // on a busy software GPU can otherwise keep the synthetic finger held for
    // seconds after the movement assertion already succeeded.
    await page.waitForFunction(({ start, selector }) => {
      const d = document.querySelector("#viewport").dataset;
      if (Math.hypot(+d.walkerX - start.x, +d.walkerZ - start.z) < 0.55) return false;
      document.querySelector(selector).dispatchEvent(new PointerEvent("pointercancel", {
        bubbles: true, pointerId: 71, pointerType: "touch", isPrimary: true,
      }));
      return true;
    }, { start: before.walker, selector: backward }, { timeout: 30000 });
  }
  finally { await pointer(page, backward, "pointercancel", 71); }
  const released = (await state(page)).walker;
  // Release outside the control must stop motion even if a later touch arrives.
  await page.waitForTimeout(220);
  assert.ok(gap((await state(page)).walker, released) < 0.02, "Cancelled walking contact kept moving");
  assert.deepEqual((await state(page)).car, before.car);
  await page.locator("#explore-action").tap();
  await playerMode(page, "driving");
  // Keep both UI transitions in one browser task: the walking snapshot must
  // describe the new exit immediately, before the next animation-frame update.
  const transition = await page.evaluate(() => {
    document.querySelector("#explore-action").click();
    document.querySelector("#screen-pause").click();
    const d = document.querySelector("#viewport").dataset;
    return {
      mode: d.playerMode,
      paused: !document.querySelector("#pause-veil").hidden,
      walker: { x: +d.walkerX, y: +d.walkerY, z: +d.walkerZ, yaw: +d.walkerYaw, pitch: +d.walkerPitch },
    };
  });
  assert.equal(transition.mode, "walking");
  assert.equal(transition.paused, true);
  assert.deepEqual(transition.walker, before.walker,
    "Exit and pause must publish the fresh walking position in the same UI task");
  await page.locator("#pause-veil").waitFor();
  const paused = transition.walker;
  await pointer(page, backward, "pointerdown", 73);
  await page.waitForTimeout(180);
  await pointer(page, backward, "pointerup", 73);
  assert.ok(gap((await state(page)).walker, paused) < 0.01, "Walking must stop during pause");
  await page.locator('#pause-veil [data-act="start"]').click();
  await sampleScene(page, name + "-touch-walk");
  if (evidence) await captureRegion(page, "#screen-panel", name + "-touch-controls");
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1),
    "City UI overflows the touch viewport");
}

async function measureWalkingFrames(page, name) {
  // Informational measurement, not a claim about physical iPad/phone GPUs.
  if ((await state(page)).mode !== "walking") {
    await page.keyboard.press("f");
    await playerMode(page, "walking");
  }
  await page.keyboard.down("s");
  let measured;
  try {
    measured = await page.evaluate(() => new Promise(resolve => {
      const intervals = [];
      let first, previous;
      function frame(now) {
        if (first === undefined) first = now;
        if (previous !== undefined) intervals.push(now - previous);
        previous = now;
        if ((now - first >= 2000 && intervals.length >= 8) || now - first > 6000) {
          intervals.sort((a, b) => a - b);
          const mean = intervals.reduce((a, b) => a + b, 0) / intervals.length;
          const canvas = document.querySelector("#world");
          resolve({
            renderer: document.querySelector("#viewport").dataset.renderer,
            samples: intervals.length, animationFrameFps: +(1000 / mean).toFixed(1),
            meanMs: +mean.toFixed(1), p95Ms: +intervals[Math.ceil(intervals.length * 0.95) - 1].toFixed(1),
            width: canvas.width, height: canvas.height,
          });
        } else requestAnimationFrame(frame);
      }
      requestAnimationFrame(frame);
    }));
  } finally { await page.keyboard.up("s"); }
  console.log(name + " animation-frame timing while walking: " + JSON.stringify(measured));
  if (evidence) await writeFile(join(evidence, name + "-timing.json"), JSON.stringify(measured, null, 2));
}

async function runCase(name, engine, viewport, { touch = false, canvas = false, full = false } = {}) {
  const browser = await engine.launch(engine === chromium ? {
    args: canvas ? ["--disable-webgl"] : ["--enable-unsafe-swiftshader"],
  } : {});
  let page;
  const errors = [], failures = [];
  try {
    page = await browser.newPage({ viewport, hasTouch: touch, isMobile: touch });
    page.setDefaultTimeout(20000);
    page.on("pageerror", error => errors.push(error.message));
    page.on("requestfailed", request => {
      if (["script", "image"].includes(request.resourceType())) failures.push(request.url());
    });
    await page.goto(url + "/?diagnostics&graphics=" + (canvas ? "canvas" : "webgl") + "&v=" + version,
      { waitUntil: "domcontentloaded", timeout: 60000 });
    await page.locator("#viewport.scene-ready").waitFor({ timeout: 60000 });
    const training = await sampleScene(page);
    const city = page.locator('.mode-switch [data-mode="city"]');
    if (touch) await city.tap(); else await city.click();
    await page.waitForFunction(id => document.querySelector("#viewport").dataset.map === id, cityMap.id);
    await playerMode(page, "driving");
    const actual = await state(page);
    if (canvas) assert.equal(actual.renderer, "canvas");
    if (name === "chromium") assert.equal(actual.renderer, "webgl");
    const cityPixels = await sampleScene(page, name + "-city");
    assertRendered(cityPixels, "Rama II");
    assert.ok(difference(training, cityPixels) > 2, "Selecting Rama II must replace the training scenery");
    const minimap = await page.locator("#city-minimap").evaluate(canvas => {
      const bounds = canvas.getBoundingClientRect();
      return {
        w: canvas.width, h: canvas.height, displayWidth: bounds.width, displayHeight: bounds.height,
        nonempty: canvas.getContext("2d").getImageData(0, 0, canvas.width, canvas.height).data.some(value => value !== 0),
      };
    });
    assert.ok(minimap.w > 32 && minimap.h > 32 && minimap.nonempty, "The city minimap must be drawn");
    assert.ok(minimap.displayHeight >= 60 && Math.abs(minimap.displayWidth / minimap.displayHeight - 1) < 0.1,
      "The minimap must remain a visible square: " + JSON.stringify(minimap));
    await inspectRama2Map(page, name);
    if (touch) await touchMap(page, name);
    if (mapOnly && touch) {
      await page.locator("#explore-action").tap();
      await playerMode(page, "walking");
      await checkWalkingControlLayout(page, name);
      await page.locator("#explore-action").tap();
      await playerMode(page, "driving");
    }
    if (!mapOnly) {
      console.log(name + ": rendered city, testing walking controls");
      if (touch) await touchWalking(page, name);
      else await walkingJourney(page, name);
      if (full) await inspectMapAndAtmosphere(page, name);
      await measureWalkingFrames(page, name);
    }
    await page.locator('.mode-switch [data-mode="free"]').click();
    await page.waitForFunction(() => document.querySelector("#viewport").dataset.map === "training");
    await playerMode(page, "driving");
    assertRendered(await sampleScene(page, name + "-training-return"), "Training course after leaving Rama II");
    assert.deepEqual(errors, [], "Browser runtime errors");
    assert.deepEqual(failures, [], "Failed application assets");
    console.log(name + (mapOnly ? ": city scene and map UI passed at " : ": city scene, walking and vehicle interaction passed at ") + url);
  } catch (error) {
    console.error(name + " failed: " + error.message);
    console.error("Runtime errors: " + JSON.stringify(errors));
    if (page && evidence) {
      await page.screenshot({ path: join(evidence, name + "-failure.png"), timeout: 5000 }).catch(() => {});
      const snapshot = await state(page).catch(() => null);
      if (snapshot) await writeFile(join(evidence, name + "-failure-state.json"), JSON.stringify(snapshot, null, 2));
    }
    throw error;
  } finally { await browser.close(); }
}

const cases = {
  chromium: () => runCase("chromium", chromium, { width: 1280, height: 800 }, { full: true }),
  canvas: () => runCase("canvas", chromium, { width: 1100, height: 780 }, { canvas: true, full: true }),
  webkit: () => runCase("webkit", webkit, { width: 1366, height: 1024 }, { touch: true }),
  portrait: () => runCase("portrait", chromium, { width: 390, height: 844 }, { touch: true }),
  landscape: () => runCase("landscape", chromium, { width: 844, height: 390 }, { touch: true }),
};
try {
  await waitForServer();
  const selected = process.argv.slice(2).filter(arg => arg !== "--map-only");
  for (const name of selected.length ? selected : Object.keys(cases)) {
    assert.ok(Object.hasOwn(cases, name), "Unknown city smoke case: " + name);
    await cases[name]();
  }
} finally { server?.kill(); }
