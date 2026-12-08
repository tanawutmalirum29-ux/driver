import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { readFile, mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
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

async function sampledPixels(page, clip) {
  const screenshot = await page.screenshot({ clip });
  return page.evaluate(async (encoded) => {
    const img = new Image();
    img.src = "data:image/png;base64," + encoded;
    await img.decode();
    const c = document.createElement("canvas");
    c.width = 48;
    c.height = 32;
    const ctx = c.getContext("2d");
    ctx.drawImage(img, 0, 0, 48, 32);
    const rgba = ctx.getImageData(0, 0, 48, 32).data;
    return Array.from(rgba).filter((_, i) => i % 4 !== 3);
  }, screenshot.toString("base64"));
}
const delta = (a, b) => a.reduce((sum, v, i) => sum + Math.abs(v - b[i]), 0) / a.length;
async function cameraAt(page, predicate, arg) {
  await page.waitForFunction(predicate, arg, { timeout: 12000 });
}
async function dragLook(page, dx, dy) {
  const b = await page.locator("#viewport").boundingBox();
  const x = b.x + b.width * 0.51,
    y = b.y + b.height * 0.38;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + dx * b.width, y + dy * b.height, { steps: 5 });
  await page.mouse.up();
}
async function straight(page) {
  await page.keyboard.press("k");
  await cameraAt(page, () => {
    const d = document.querySelector("#viewport").dataset;
    return (
      Math.abs(+d.headYaw) < 0.002 && Math.abs(+d.headPitch + Math.PI / 20) < 0.002 && +d.headZoom < 1.002
    );
  });
}
async function checkHeadLook(page, capture) {
  async function save(name) {
    if (!capture || !process.env.DRIVELAB_EVIDENCE_DIR) return;
    const dir = process.env.DRIVELAB_EVIDENCE_DIR;
    await mkdir(dir, { recursive: true });
    await writeFile(join(dir, name + ".png"), await page.locator("#viewport").screenshot());
  }
  await page.locator(".mode-switch [data-mode=lesson]").click();
  await straight(page);
  // Compare the first presented frame of the new session with later views of that same car.
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  const vp = page.locator("#viewport"),
    monitor = page.locator("#dash-console");
  const b = await vp.boundingBox();
  const clip = {
    x: b.x + b.width * 0.24,
    y: b.y + b.height * 0.65,
    width: b.width * 0.52,
    height: b.height * 0.23,
  };
  const baseline = await sampledPixels(page, clip),
    control = await monitor.boundingBox();
  const fixed = await page.locator("#performance").boundingBox();
  const car = () => vp.evaluate((el) => [el.dataset.carX, el.dataset.carZ, el.dataset.carYaw]);
  const original = await car();
  await save("forward");
  for (const [dx, dy, axis, sign] of [
    [0.22, 0, "headYaw", -1],
    [-0.22, 0, "headYaw", 1],
    [0, -0.22, "headPitch", -1],
    [0, 0.3, "headPitch", 1],
  ]) {
    await dragLook(page, dx, dy);
    await cameraAt(
      page,
      ([axis, sign]) => sign * Number(document.querySelector("#viewport").dataset[axis]) > 0.37,
      [axis, sign],
    );
    assert.ok(
      delta(baseline, await sampledPixels(page, clip)) > 7,
      "The physical dashboard must leave its former pixels",
    );
    assert.notDeepEqual(await monitor.boundingBox(), control, "The console must track its surface");
    assert.deepEqual(await page.locator("#performance").boundingBox(), fixed, "HUD moved with the head");
    assert.deepEqual(await car(), original, "Looking steered the parked car");
    await save(dx > 0 ? "left" : dx < 0 ? "right" : dy < 0 ? "down" : "up");
    // Tap unoccupied glass/interior. The reset button is available over interactive parts.
    if (dx > 0) {
      const free = await vp.evaluate((el) => {
        const b = el.getBoundingClientRect();
        for (const y of [0.32, 0.46, 0.6])
          for (const x of [0.41, 0.64, 0.75]) {
            const p = [b.x + x * b.width, b.y + y * b.height];
            if (document.elementFromPoint(...p) === el) return p;
          }
      });
      assert.ok(free);
      await page.mouse.click(...free);
      await cameraAt(page, () => Math.abs(+document.querySelector("#viewport").dataset.headYaw) < 0.003);
    } else await straight(page);
  }
  for (const [key, sign] of [
    ["j", -1],
    ["l", 1],
  ]) {
    await page.keyboard.press(key);
    await cameraAt(page, (s) => s * Number(document.querySelector("#viewport").dataset.headYaw) > 2.25, sign);
    assert.ok(await monitor.isHidden());
    assert.deepEqual(await car(), original);
    await save(key === "j" ? "blind-left" : "blind-right");
    assert.ok(delta(baseline, await sampledPixels(page, clip)) > 7);
  }
  await straight(page);
  assert.ok(
    delta(baseline, await sampledPixels(page, clip)) < 4,
    "Recentring should reproduce the same parked cabin",
  );
}
async function checkMirrors(page) {
  const samples = {};
  for (const name of ["rear", "left", "right"]) {
    await straight(page);
    if (name !== "rear") await dragLook(page, name === "left" ? 0.18 : -0.095, 0);
    const hotspot = page.locator('#mirror-hotspots [data-view="' + name + '"]');
    await hotspot.click();
    await cameraAt(
      page,
      (n) => {
        const d = document.querySelector("#viewport").dataset;
        return d.view === n && +d.headZoom > 1.305;
      },
      name,
    );
    const clip = await hotspot.evaluate((el) => {
      const b = document.querySelector("#viewport").getBoundingClientRect(),
        s = el.style;
      const size = (prop, scale) => (parseFloat(s[prop]) * scale) / 100;
      const w = size("width", b.width),
        h = size("height", b.height);
      return {
        x: b.x + size("left", b.width) + 0.15 * w,
        y: b.y + size("top", b.height) + 0.2 * h,
        width: 0.7 * w,
        height: 0.6 * h,
        ratio: w / b.width,
      };
    });
    assert.ok(clip.ratio > 0.035 && clip.ratio < 0.65, "Focused mirror must stay in its housing");
    const { ratio, ...inside } = clip,
      rgb = await sampledPixels(page, inside);
    samples[name] = rgb;
    const bright = rgb.filter((v) => v > 48).length / rgb.length;
    assert.ok(
      bright > 0.12 && Math.max(...rgb) - Math.min(...rgb) > 28,
      "Mirror glass is blank or occluded: " + name,
    );
    await page
      .locator("#leave-view")
      .click({
        position: {
          x: Math.round(clip.x - (await page.locator("#viewport").boundingBox()).x + 3),
          y: Math.round(clip.y - (await page.locator("#viewport").boundingBox()).y + 2),
        },
      });
    await cameraAt(
      page,
      () =>
        document.querySelector("#viewport").dataset.view === "front" &&
        +document.querySelector("#viewport").dataset.headZoom < 1.003,
    );
  }
  return samples;
}

async function checkPracticalLessons(page) {
  const { lessons } = await import("../src/lessons.js");
  for (const [index, lesson] of lessons.entries()) {
    const title = lesson.title;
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

async function smoke(
  name,
  engine,
  launch,
  viewport,
  { forceCanvas = false, path = "/", selfContained = true } = {},
) {
  const browser = await engine.launch(launch);
  try {
    const page = await browser.newPage({ viewport, hasTouch: name !== "desktop" });
    page.setDefaultTimeout(15000);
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
    await page.goto(url + path + "?diagnostics&graphics=webgl&v=" + version, {
      waitUntil: "domcontentloaded",
      timeout: 60000,
    });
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
    if (path === "/standard.html") {
      assert.deepEqual(errors, []);
      assert.deepEqual(failed, []);
      console.log(name + ": start and resume passed (" + renderer + ")");
      return;
    }
    // Use the marked urban parking bay to check real rearward motion in the
    // reversing camera, on both the GPU and fallback paths.
    await page.locator("nav [data-nav=lessons]").click();
    await page.locator('#dialog [data-lesson="4"]').click();
    await page.locator(".mode-switch [data-mode=city]").click();
    if (name === "desktop") assert.equal(renderer, "webgl");
    const parkedMirrors = await checkMirrors(page);
    await page.locator("#dash-console").click();
    await cameraAt(page, () => +document.querySelector("#viewport").dataset.headZoom > 1.25);
    const physical = (act) => page.locator('#cabin-controls [data-act="' + act + '"]');
    await page.keyboard.down("s");
    for (const act of ["belt", "engine", "parking"]) {
      const button = physical(act),
        initial = await button.getAttribute("aria-pressed");
      await button.click();
      assert.notEqual(await button.getAttribute("aria-pressed"), initial, act);
      await button.click();
      assert.equal(await button.getAttribute("aria-pressed"), initial, act);
    }
    await page.keyboard.up("s");
    const hazard = page.locator('#cabin-controls [data-act="hazards"]');
    await hazard.click();
    assert.equal(await hazard.getAttribute("aria-pressed"), "true");
    await page.keyboard.press("v");
    assert.equal(await hazard.getAttribute("aria-pressed"), "false");
    await straight(page);
    await page.keyboard.down("s");
    await page.keyboard.press("2");
    assert.equal(await page.locator("#dash-console").getAttribute("data-camera"), "rear");
    assert.equal(await page.locator("#viewport").getAttribute("data-view"), "front");
    await page.locator("#dash-console").click();
    assert.equal(await page.locator("#viewport").getAttribute("data-view"), "console");
    await straight(page);
    await page.keyboard.press("h");
    await page.waitForFunction(() => !document.querySelector("#scene-message").classList.contains("show"));
    // Sample just the road video while stopped in R on either renderer. Only
    // the vehicle pose changes between these two frames.
    const monitor = await page.locator("#dash-console").boundingBox();
    const clip = {
      x: monitor.x + monitor.width * 0.2,
      y: monitor.y + monitor.height * 0.32,
      width: monitor.width * 0.6,
      height: monitor.height * 0.45,
    };
    const before = await sampledPixels(page, clip);
    await page.keyboard.down("d");
    await cameraAt(page, () => +document.querySelector("#viewport").dataset.steer > 0.2);
    assert.ok(
      delta(before, await sampledPixels(page, clip)) > 1,
      "Steering must move the rendered parking guides",
    );
    await page.keyboard.up("d");
    await cameraAt(page, () => Math.abs(+document.querySelector("#viewport").dataset.steer) < 0.005);
    const reverseStart = await page.locator("#viewport").evaluate(el => [Number(el.dataset.carX), Number(el.dataset.carZ)]);
    const yawBefore = await page.locator("#viewport").getAttribute("data-car-yaw");
    await page.keyboard.up("s");
    await page.keyboard.down("w");
    await page.waitForFunction(() => Number(document.querySelector("#speed").textContent) >= 5);
    await page.keyboard.press("l");
    await cameraAt(page, () => +document.querySelector("#viewport").dataset.headYaw > 2.1);
    assert.equal(
      await page.locator("#viewport").getAttribute("data-car-yaw"),
      yawBefore,
      "Head check changed moving-car heading",
    );
    await straight(page);
    await page.waitForFunction(([x,z]) => {
      const v = document.querySelector("#viewport").dataset;
      return Math.hypot(+v.carX-x,+v.carZ-z) >= 7;
    }, reverseStart);
    await page.keyboard.up("w");
    await page.keyboard.down("s");
    await page.waitForFunction(() => Number(document.querySelector("#speed").textContent) === 0);
    await page.waitForTimeout(250);
    const rearChange = delta(before, await sampledPixels(page, clip));
    assert.ok(
      rearChange > 2,
      "The live rear image should move with the car (" +
        renderer +
        ", mean delta " +
        rearChange.toFixed(2) +
        ")",
    );
    await page.keyboard.press("1");
    await page.keyboard.up("s");
    assert.equal(await page.locator("#dash-console").getAttribute("data-camera"), "map");
    if (name === "desktop") {
      const movedMirrors = await checkMirrors(page);
      for (const id of ["rear", "left", "right"]) {
        const difference = delta(parkedMirrors[id], movedMirrors[id]);
        assert.ok(
          difference > 1,
          "Reflection must track the moving car: " + id + " (" + difference.toFixed(2) + ")",
        );
      }
    }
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
    page.setDefaultTimeout(15000);
    const errors = [];
    page.on("pageerror", e => errors.push(e.message));
    await page.goto(url + "/?diagnostics&v=" + version, { waitUntil: "domcontentloaded", timeout: 60000 });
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
    assert.ok(layout.ratio >= (size.width > size.height ? 0.65 : 0.24), "Scene must occupy at least 65% of cockpit: " + JSON.stringify(layout));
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
    assert.ok(fullRatio >= (size.width > size.height ? 0.68 : 0.25), "Fullscreen scene too small: " + fullRatio);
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
    await tap(".mode-switch [data-mode=city]");
    const dashBox = await page.locator("#dash-console").boundingBox();
    await pointer("#viewport", "pointerdown", 51, 0.62, true, 0.3);
    await pointer("#viewport", "pointermove", 51, 0.24, true, 0.4);
    await pointer("#viewport", "pointerup", 51, 0.24, true, 0.4);
    assert.equal(await page.locator("#look-hint").innerText(), "แตะเพื่อมองหน้า");
    await cameraAt(page,()=>+document.querySelector("#viewport").dataset.headYaw>1.4);
    assert.notDeepEqual(await page.locator("#dash-console").boundingBox(), dashBox);
    await tap("#inspect-tools [data-view=front]");
    await straight(page);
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
    await pointer(".touch-brake","pointerdown",35);
    await pointer("#viewport","pointerdown",36,0.62,false,0.3);
    await pointer("#viewport","pointermove",36,0.30,false,0.3);
    await cameraAt(page,()=>+document.querySelector("#viewport").dataset.headYaw>1.25 &&
      +document.querySelector("#steering-pad").getAttribute("aria-valuenow")>5 &&
      [...document.querySelectorAll(".touch-gas,.touch-brake")].every(el=>el.classList.contains("pressed")));
    await pointer("#viewport","pointerup",36,0.30,false,0.3);
    await pointer(".touch-brake","pointerup",35);
    await pointer(".touch-gas", "pointercancel", 32);
    assert.equal(await page.locator(".touch-gas").evaluate(el => el.classList.contains("pressed")), false);
    assert.ok(Number(await page.locator("#steering-pad").getAttribute("aria-valuenow")) > 0);
    await pointer("#viewport", "pointerup", 31, 0.35, true);
    await page.waitForFunction(() => Math.abs(Number(document.querySelector("#steering-pad").getAttribute("aria-valuenow"))) < 3);
    await straight(page);
    if (realTouch) {
      const cdp = await page.context().newCDPSession(page);
      const w = await page.locator("#steering-pad").boundingBox();
      const g = await page.locator(".touch-gas").boundingBox();
      const scene=await page.locator("#viewport").boundingBox(), brake=await page.locator(".touch-brake").boundingBox();
      const eye={x:scene.x+scene.width*0.55,y:scene.y+scene.height*0.37,id:3};
      const brakePoint={x:brake.x+brake.width/2,y:brake.y+brake.height/2,id:4};
      await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [eye,brakePoint,{ x: w.x + w.width * .85, y: w.y + w.height / 2, id: 1 }, { x: g.x + g.width / 2, y: g.y + g.height / 2, id: 2 }] });
      await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [
        {...eye,x:eye.x-scene.width*0.26},brakePoint,
        { x: w.x + w.width / 2, y: w.y + w.height * .88, id: 1 },
        { x: g.x + g.width / 2, y: g.y + g.height / 2, id: 2 },
      ] });
      await page.waitForFunction(() => Number(document.querySelector("#steering-pad").getAttribute("aria-valuenow")) > 5 && document.querySelector(".touch-gas").classList.contains("pressed"));
      await cameraAt(page,()=>+document.querySelector("#viewport").dataset.headYaw>1.0 && document.querySelector(".touch-brake").classList.contains("pressed"));
      await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [
        {...eye,x:eye.x-scene.width*0.28},brakePoint,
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

const swift = { args: ["--enable-unsafe-swiftshader"] };
const cases = {
  desktop: () => smoke("desktop", chromium, swift, { width: 1280, height: 800 }),
  fallback: () =>
    smoke(
      "Canvas fallback",
      chromium,
      { args: ["--disable-webgl"] },
      { width: 844, height: 390 },
      { forceCanvas: true },
    ),
  webkit: () => smoke("tablet WebKit", webkit, {}, { width: 1024, height: 768 }),
  ipad: () => touchCockpit("iPad WebKit landscape", webkit, { width: 1366, height: 1024 }),
  iphone: () => touchCockpit("iPhone WebKit portrait", webkit, { width: 390, height: 844 }),
  landscape: () =>
    touchCockpit("phone Chromium landscape", chromium, { width: 844, height: 390 }, swift, true),
  portrait: () => touchCockpit("phone Chromium portrait", chromium, { width: 390, height: 844 }, swift),
};
if (!remote) {
  cases.alternate = () =>
    smoke(
      "alternate Vite entry",
      chromium,
      swift,
      { width: 1280, height: 800 },
      { path: "/standard.html", selfContained: false },
    );
  cases.recovery = missingModuleRecovery;
}
try {
  await waitForServer();
  const selected = process.argv.slice(2);
  for (const name of selected.length ? selected : Object.keys(cases)) {
    assert.ok(Object.hasOwn(cases, name), "Unknown browser smoke case: " + name);
    await cases[name]();
  }
} finally {
  server?.kill();
}
