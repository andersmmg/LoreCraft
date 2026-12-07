import { spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { createWorkspace, launch } from "./driver.mjs";

const SELF = fileURLToPath(import.meta.url);
const ROOT = resolve(dirname(SELF), "..", "..");
const OUT = join(ROOT, "docs", "screenshots");
const ERR = "/tmp/lorecraft-shots.err";

if (!process.env.LORECRAFT_E2E_XWFB) {
  const run = spawnSync(
    "xwfb-run",
    ["-e", ERR, "--", process.execPath, SELF, ...process.argv.slice(2)],
    { stdio: "inherit", env: { ...process.env, LORECRAFT_E2E_XWFB: "1" } },
  );
  if (run.error) console.error(`Could not start xwfb-run: ${run.error.message}`);
  else if (run.status !== 0 && existsSync(ERR))
    console.error(readFileSync(ERR, "utf8").slice(-4000));
  process.exit(run.status ?? 1);
}

const sleep = (ms) => new Promise((done) => setTimeout(done, ms));

async function mouseAway(page) {
  await page
    .evaluate(() => {
      document.activeElement?.blur?.();
    })
    .catch(() => {});
  await page
    .command("POST", "/actions", {
      actions: [
        {
          type: "pointer",
          id: "mouse",
          parameters: { pointerType: "mouse" },
          actions: [{ type: "pointerMove", duration: 100, origin: "viewport", x: 4, y: 4 }],
        },
      ],
    })
    .catch(() => {});
}

async function capture(page, name) {
  mkdirSync(OUT, { recursive: true });
  const path = await page.screenshot(`readme-${name}`);
  copyFileSync(path, join(OUT, `${name}.png`));
  console.log(`docs/screenshots/${name}.png`);
}

async function clearToasts(page) {
  for (;;) {
    const was = await page.count(".toast");
    if (was === 0) break;
    await page.click(".toast-close");
    await sleep(150);
  }
}

async function main() {
  const workspace = createWorkspace();
  let app = null;
  try {
    app = await launch(workspace);
    const { page } = app;

    await page.waitForHeading("LoreCraft", 60_000);
    await page.clickButton("Open sample world");
    await page.waitForHeading("The Saltmarch", 120_000);
    await clearToasts(page);

    await mouseAway(page);
    await sleep(600);
    await capture(page, "wiki-main-page");

    await page.clickXPath(
      "(//a[normalize-space(.)='Wren Halloway' and not(contains(@class,'nav-link'))])[1]",
    );
    await page.waitForHeading("Wren Halloway");
    await sleep(400);
    await mouseAway(page);
    await capture(page, "wiki-article");

    await page.clickXPath("//button[contains(@class,'area-tab') and normalize-space(.)='Write']");
    await page.waitFor(".binder-tree", "css selector", 30_000);
    await page.clickXPath(
      "//*[@data-row-id and contains(normalize-space(.), 'Eleven Dark Posts')]",
    );
    await page.waitForText("lamps along the causeway", 30_000);
    const details = "//button[normalize-space(.)='Details']";
    const pressed = await page.command(
      "GET",
      `/element/${await page.findXPath(details)}/attribute/aria-pressed`,
    );
    if (pressed !== "true") await page.clickXPath(details);
    await sleep(700);
    await mouseAway(page);
    await capture(page, "manuscript");

    await page.clickXPath("//button[contains(@class,'area-tab') and normalize-space(.)='Atlas']");
    await page.clickXPath("(//button[normalize-space(.)='Relationship graph'])[1]");
    await page.waitFor('[data-testid="graph-canvas"]', "css selector", 30_000);
    // The layout settles over a couple of seconds, and the camera keeps fitting until it does.
    await sleep(3000);
    await mouseAway(page);
    await capture(page, "relationship-graph");
  } finally {
    if (app) await app.kill().catch(() => {});
    workspace.cleanup();
  }
}

main().catch((error) => {
  console.error(error.stack ?? error);
  process.exit(1);
});
