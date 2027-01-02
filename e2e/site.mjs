// Opens the built site (dist/) in a real browser, on GitHub's machines: see .github/workflows/ci.yml.
// Nothing is listening and nothing leaves the browser: every request is answered here, with the site's own security headers.
import assert from "node:assert/strict";
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { extname } from "node:path";
import { chromium } from "playwright";
import { READY, SCENES } from "../src/scenes/index.js";
import { sanitizeScene } from "../src/sanitize.js";

const SITE = "https://shik.test";
const SHOTS = "e2e/shots";
const MIME = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".webp": "image/webp", ".jpg": "image/jpeg", ".png": "image/png", ".svg": "image/svg+xml", ".woff2": "font/woff2" };
const everyPage = readFileSync("dist/_headers", "utf8").split(/^(?=\S)/m).find((b) => b.startsWith("/*\n"));
const headers = Object.fromEntries(everyPage.trim().split("\n").slice(1).map((l) => [l.slice(0, l.indexOf(":")).trim(), l.slice(l.indexOf(":") + 1).trim()]));
assert.ok(headers["Content-Security-Policy"], "the build has no Content-Security-Policy");
mkdirSync(SHOTS, { recursive: true });

// Claude's stand-in: answers every request with the laptop under another name.
const cors = { "access-control-allow-origin": "*", "access-control-allow-headers": "*" };
function claude(route) {
  if (route.request().method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
  const text = JSON.stringify({ motion: [], ...sanitizeScene(SCENES.laptop), title: "A built model" });
  const events = [
    { type: "message_start", message: { id: "m", type: "message", role: "assistant", model: "claude-opus-5-6", content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 1, output_tokens: 1 } } },
    { type: "content_block_start", index: 0, content_block: { type: "text", text: "" } },
    { type: "content_block_delta", index: 0, delta: { type: "text_delta", text } },
    { type: "content_block_stop", index: 0 },
    { type: "message_delta", delta: { stop_reason: "end_turn", stop_sequence: null }, usage: { output_tokens: 1 } },
    { type: "message_stop" },
  ];
  route.fulfill({ status: 200, headers: { ...cors, "content-type": "text/event-stream" }, body: events.map((e) => `event: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`).join("") });
}
function answer(route) {
  const { host, pathname, searchParams } = new URL(route.request().url());
  if (host === "api.anthropic.com") return claude(route);
  if (host !== "shik.test") return route.abort();
  if (pathname === "/free") return route.fulfill({ json: { available: true } });
  if (pathname === "/free/scene/v1/messages") return claude(route);
  if (pathname === "/auth/me") return route.fulfill({ json: { name: "Guest", avatar: null, provider: "guest" } });
  // The real one is a redirect, but Playwright doesn't see where those lead.
  if (pathname === "/auth/guest") return route.fulfill({ contentType: "text/html", body: `<script>location.replace("/#login=${"s".repeat(43)}&n=${searchParams.get("nonce")}")</script>` });
  if (pathname === "/models") return route.fulfill({ json: route.request().method() === "POST" ? { id: "00000000-0000-0000-0000-000000000001" } : [] });
  if (pathname === "/auth/providers") return route.fulfill({ json: ["github", "guest"] });
  const file = `dist${pathname === "/" ? "/index.html" : pathname}`;
  if (!existsSync(file)) return route.fulfill({ status: 404, json: { error: "Not found." } });
  route.fulfill({ body: readFileSync(file), headers: { ...headers, "content-type": MIME[extname(file)] ?? "application/octet-stream" } });
}

const browser = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
const DESKTOP = { width: 1000, height: 640 };
const PHONE = { width: 390, height: 844 };
let failed = 0;
async function check(name, hash, viewport, then, { mode = "realistic", expected = /^$/ } = {}) {
  const context = await browser.newContext({ viewport });
  context.setDefaultTimeout(60000);
  await context.route("**/*", answer);
  await context.addInitScript((m) => localStorage.setItem("shik.mode", m), mode);
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => m.type() === "error" && !expected.test(m.text()) && errors.push(m.text()));
  const t = Date.now();
  try {
    await page.goto(`${SITE}/${hash}`);
    await then(page);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "the page scrolls sideways");
    assert.deepEqual(errors, []);
    console.log(`ok    ${name} (${Math.round((Date.now() - t) / 1000)} s)`);
  } catch (e) {
    failed++;
    console.log(`FAIL  ${name}: ${e.message}\n      errors on the page: ${JSON.stringify(errors)}`);
  }
  await page.screenshot({ path: `${SHOTS}/${name.replace(/\W+/g, "-")}.png` }).catch(() => {});
  await context.close();
}

// The middle of the 3D view. An empty one is a plain color, which makes a tiny PNG.
async function drawn(page) {
  const box = await page.locator("#canvas").boundingBox();
  const clip = { x: box.x + box.width / 4, y: box.y + box.height / 5, width: box.width / 2, height: box.height / 2 };
  for (const end = Date.now() + 60000; Date.now() < end; await page.waitForTimeout(500)) if ((await page.screenshot({ clip })).length > 6000) return;
  assert.fail("the 3D view stayed empty");
}
// Runs the model for a moment and checks that it stopped in another position than it started in.
async function runs(page) {
  const view = async () => {
    for (let last = null; ; await page.waitForTimeout(1000)) {
      const now = (await page.screenshot()).toString("base64");
      if (now === last) return now; // nothing moves or fades anymore
      last = now;
    }
  };
  const before = await view();
  await page.click("#run");
  await page.waitForSelector('#run[aria-pressed="true"]');
  await page.waitForTimeout(1000);
  await page.click("#run");
  await page.mouse.move(0, 0);
  assert.notEqual(await view(), before, "nothing moved");
}
const opened = async (page) => {
  await page.waitForFunction(() => document.body.dataset.view === "app" && document.querySelector("#parts li"));
  await drawn(page);
};
const landing = async (page) => {
  await page.waitForSelector("#hero-view.live");
  await drawn(page);
};

await check("home", "", DESKTOP, landing);
await check("home phone", "", PHONE, landing);
for (const key of [...Object.keys(SCENES), ...Object.keys(READY)])
  await check(key, `#${key}`, DESKTOP, async (page) => {
    await opened(page);
    if (key === "laptop") return assert.ok(await page.locator("#run").isHidden(), "the laptop has nothing to run");
    await page.mouse.move(0, 0);
    await runs(page);
  });
await check("engine pulleys", "#engine", DESKTOP, async (page) => {
  await opened(page);
  await page.click('#parts [data-id="belts"]');
  await page.mouse.move(0, 0);
  await runs(page);
});
await check("steam-engine phone", "#steam-engine", PHONE, opened);
await check("part, question without a key", "#heart", DESKTOP, async (page) => {
  await opened(page);
  await page.locator("#parts li > button").first().click();
  await page.fill("#ask-q", "What is this?");
  await page.click("#ask-go");
  await page.waitForSelector("dialog#settings[open]");
});
await check("quiz", "#bicycle", DESKTOP, async (page) => {
  await opened(page);
  await page.click("#quiz-btn");
  await page.waitForSelector("#q-opts button");
});
await check("dead link", "#m/00000000-0000-0000-0000-000000000000", DESKTOP, (page) => page.waitForFunction(() => document.getElementById("status").textContent && document.body.dataset.view === "landing"), { expected: /404|Not found/ });
await check("build", "", DESKTOP, async (page) => {
  await landing(page);
  await page.click("#settings-btn");
  await page.waitForSelector("dialog#settings[open]");
  await page.fill("#key", "sk-ant-test");
  await page.click("#save");
  await page.waitForSelector("dialog#settings:not([open])", { state: "attached" });
  await page.fill("#topic", "laptop");
  await page.click("#go");
  await opened(page);
  assert.match(await page.title(), /A built model/);
}, { mode: "simple" });
await check("free build as a guest", "", DESKTOP, async (page) => {
  await landing(page);
  await page.waitForSelector("#free-note:not([hidden])");
  await page.fill("#topic", "laptop");
  await page.click("#go");
  await page.click("#free-signin");
  await page.waitForSelector("#account-btn:not([hidden])", { state: "attached" });
  assert.equal(await page.inputValue("#topic"), "laptop");
  await page.waitForFunction(() => /Press Build/.test(document.getElementById("status").textContent));
  await page.click("#go");
  await opened(page);
  assert.match(await page.title(), /A built model/);
  await page.waitForFunction(() => /your free build/.test(document.getElementById("status").textContent));
  assert.match(page.url(), /#m\//);
  page.on("dialog", (d) => d.accept());
  await page.click("#account-btn");
  await page.click("#delete-account");
  await page.waitForFunction(() => !location.hash); // deleted, so its link is gone but the model stays
  assert.match(await page.title(), /A built model/);
}, { mode: "simple" });
await check("sign-in page", "#signin", DESKTOP, (page) => page.waitForSelector('[data-provider="guest"]:not([hidden])'));

await browser.close();
console.log(failed ? `${failed} failed` : "all passed");
process.exit(failed ? 1 : 0);
