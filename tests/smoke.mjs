// Browser smoke test. Serves the repo root, loads the page in Chromium and
// checks that it runs without errors and fits a phone screen.
import http from "node:http";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { chromium } from "playwright";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".json": "application/json",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".webp": "image/webp",
};

const server = http.createServer(async (req, res) => {
  try {
    let rel = decodeURIComponent(new URL(req.url, "http://x").pathname);
    if (rel.endsWith("/")) rel += "index.html";
    const file = path.join(root, rel);
    if (!file.startsWith(root + path.sep)) throw new Error("outside root");
    const body = await readFile(file);
    res.writeHead(200, { "content-type": TYPES[path.extname(file)] || "application/octet-stream" });
    res.end(body);
  } catch {
    res.writeHead(404).end("not found");
  }
});
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const url = `http://127.0.0.1:${server.address().port}/`;

const problems = [];
let browser;
try {
  browser = await chromium.launch({ executablePath: process.env.PW_CHROMIUM_PATH || undefined });
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  page.on("pageerror", (e) => problems.push(`page error: ${e.message}`));
  page.on("console", (m) => {
    if (m.type() === "error") problems.push(`console error: ${m.text()}`);
  });
  // Answer external hosts (Google Fonts) with an empty page, so the test does not need the network.
  await page.route(/^https?:\/\/(?!127\.0\.0\.1)/, (route) =>
    route.fulfill({ status: 200, contentType: "text/css", body: "" }),
  );

  await page.goto(url, { waitUntil: "load" });
  const ids = await page.evaluate(() => (window.PROJECTS || []).map((p) => p.id));
  if (ids.length === 0) problems.push("window.PROJECTS is empty or missing");
  for (const id of [...ids, "approach"]) {
    const found = await page.locator(`section#${id}`).count();
    if (found === 0) problems.push(`no <section id="${id}"> on the page`);
  }

  const graphLinks = await page.getByRole("link", { name: "Explore the 3D code graph" }).evaluateAll(
    (links) => links.map((link) => link.href),
  );
  if (graphLinks.length !== 2) problems.push("Expected two public 3D code graphs");
  const ragGraph = new URL("assets/code-graph/multimodal-doc-rag.html", url).href;
  if (!graphLinks.includes(ragGraph)) problems.push("The RAG card must use the original graph URL");
  for (const graphLink of graphLinks) {
    await page.goto(graphLink, { waitUntil: "load" });
    if (page.url() !== graphLink) problems.push(`Graph navigated away from its URL: ${graphLink}`);
    const canvas = page.locator("canvas#graph");
    await page.waitForFunction(() => /\d+ nodes/.test(document.querySelector("#summary").textContent));
    const box = await canvas.boundingBox();
    await page.waitForFunction(() => {
      const canvas = document.querySelector("canvas#graph");
      return canvas.getContext("2d").getImageData(0, 0, canvas.width, canvas.height).data.some((value) => value);
    });
    const initialAngles = await page.evaluate(() => [view.yaw, view.pitch]);
    const before = await canvas.evaluate((element) => element.toDataURL());
    await page.mouse.move(box.x + box.width * 0.15, box.y + box.height * 0.25);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width * 0.26, box.y + box.height * 0.37, { steps: 8 });
    await page.mouse.up();
    await page.waitForFunction(({ angles, snapshot }) =>
      view.yaw !== angles[0] && view.pitch !== angles[1] &&
      document.querySelector("canvas#graph").toDataURL() !== snapshot,
    { angles: initialAngles, snapshot: before });
    await page.getByRole("button", { name: "Reset view" }).click();
    await page.waitForFunction(([yaw, pitch]) => view.yaw === yaw && view.pitch === pitch, initialAngles);
    if (graphLink === ragGraph) {
      const community = page.getByRole("checkbox", { name: /Eval Runner & Judge/ });
      await community.uncheck();
      await page.waitForFunction(() => hiddenGroups.has(0));
      await community.check();
      const search = page.getByRole("searchbox");
      await search.fill("GoldItem");
      await search.press("Enter");
      if (!(await page.locator("#details").textContent()).includes("GoldItem")) {
        problems.push("RAG search did not open the Graphify node inspector");
      }
      await page.getByRole("button", { name: "Light", exact: true }).click();
      await page.waitForFunction(() => document.documentElement.dataset.theme === "light");
      await page.getByRole("button", { name: "Dark", exact: true }).click();
    }
    await page.setViewportSize({ width: 390, height: 800 });
    const graphFits = await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
    if (!graphFits) problems.push(`Graph overflows the phone viewport: ${graphLink}`);
    await page.setViewportSize({ width: 1280, height: 900 });
  }
  await page.goto(url, { waitUntil: "load" });

  await page.setViewportSize({ width: 390, height: 800 });
  const { sw, iw } = await page.evaluate(() => ({
    sw: document.documentElement.scrollWidth,
    iw: window.innerWidth,
  }));
  if (sw > iw) problems.push(`horizontal scroll at 390px: scrollWidth ${sw} > innerWidth ${iw}`);
  // A local API override exercises a real EventSource without a paid submission.
  const runId = "317c7341-a630-4a6c-9e43-20c57303a8b1";
  const api = new URL("/runs", url).href;
  let starts = 0;
  let approved = false;
  await page.route(api, (route) => {
    starts++;
    if (route.request().postDataJSON().task_id !== "operators-aligned-revenue") problems.push("Unexpected agent task");
    return route.fulfill({ status: 202, json: { run_id: runId } });
  });
  await page.route(`${api}/${runId}/events`, (route) => {
    const events = [
      { type: "handoff", payload: { worker: "researcher" } },
      { type: "review", payload: { verdict: "revise" } },
      { type: "approval", payload: { status: "requested" } },
    ];
    const body = events.map((event, seq) =>
      `id: ${seq}\nevent: ${event.type}\ndata: ${JSON.stringify({ ...event, seq })}\n\n`
    ).join("");
    return route.fulfill({ contentType: "text/event-stream", body });
  });
  const report = "<img src=x onerror=alert(1)>";
  await page.route(`${api}/${runId}`, (route) => route.fulfill({ json: {
    status: approved ? "finished" : "awaiting_approval",
    final_report: approved ? report : "private draft",
    filings: [{ cik: "../secret", accn: "invalid" }],
  } }));
  await page.goto(`${url}?api=${new URL(url).origin}#agents`);
  const panel = page.locator("#agents .agents");
  await panel.locator(".agents__start").click();
  await panel.getByText(/Waiting for human approval/).waitFor();
  if (!(await panel.innerText()).includes("requested a revision")) problems.push("Missing revision");
  if ((await panel.innerText()).includes("private draft")) problems.push("Draft exposed");
  approved = true;
  await page.reload();
  await panel.getByText("Approved report ready.").waitFor();
  const result = panel.locator(".agents__result");
  if (await result.textContent() !== report || await result.locator("img, a").count()) problems.push("Unsafe report");
  if (starts !== 1) problems.push("Reload submitted another run");
  if (await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)) problems.push("Agents overflow");
} catch (e) {
  problems.push(`smoke test crashed: ${e.message}`);
} finally {
  if (browser) await browser.close();
  server.close();
}

if (problems.length) {
  console.error(`smoke failed with ${problems.length} problem(s):`);
  for (const p of problems) console.error(`  - ${p}`);
  process.exit(1);
}
console.log("smoke passed");
