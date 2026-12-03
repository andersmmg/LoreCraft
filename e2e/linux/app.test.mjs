import assert from "node:assert/strict";
import { createServer } from "node:http";
import { afterEach, beforeEach, describe, it } from "node:test";

import { createProject, createWorkspace, launch, waitUntil, xpathLiteral } from "./driver.mjs";

const wikiTab = (page, name) =>
  page.clickXPath(
    `//button[contains(@class, 'wiki-tab') and normalize-space(.)=${xpathLiteral(name)}]`,
  );

const pageDetails = `//summary[normalize-space(.)='Page details']`;

async function openEdit(page) {
  await wikiTab(page, "Edit");
  await page.waitFor('.wiki-article .ProseMirror[contenteditable="true"]');
}

async function ensureDetailsOpen(page) {
  await page.waitFor(".wiki-details");
  if (!(await page.evaluate(() => document.querySelector(".wiki-details")?.open))) {
    await page.clickXPath(pageDetails);
  }
}

async function openAiSettings(page) {
  await page.clickXPath(`//*[@role='menuitem' and normalize-space(.)='Tools']`);
  await page.clickXPath(`//*[@role='menuitem' and contains(normalize-space(.), 'Settings')]`);
  await page.waitFor(".settings-tabs");
  await page.clickXPath(`//button[@role='tab' and normalize-space(.)='AI']`);
  await page.waitFor('[data-testid="ai-settings"]');
}

describe("Linux app", () => {
  let workspace;
  let app;

  beforeEach(() => {
    workspace = createWorkspace();
  });

  afterEach(async () => {
    if (app) await app.kill().catch(() => {});
    app = null;
    workspace.cleanup();
  });

  it("creates a project and opens the wiki", { timeout: 90_000 }, async () => {
    app = await launch(workspace);
    const { page } = app;
    await createProject(page, "Linux World");

    await page.waitFor(".topbar");
    await page.waitFor(".ProseMirror");
    assert.match(await page.text(".wiki-article"), /Welcome to Linux World/);
  });

  it(
    "edits a page and keeps the editor alive across the Article tab",
    { timeout: 90_000 },
    async () => {
      app = await launch(workspace);
      const { page } = app;
      await createProject(page, "Editor World");
      await page.collectErrors();

      await openEdit(page);
      const line = " Typed on Linux through WebDriver.";
      await page.click('.wiki-article .ProseMirror[contenteditable="true"]');
      await page.pressFocused("Control+End");
      await page.typeFocused(line);

      await waitUntil(
        async () => JSON.stringify((await page.rpc("pages.home")).content).includes(line.trim()),
        10_000,
        "the edit to be stored",
      );

      await wikiTab(page, "Article");
      await page.waitForText(line.trim());
      await openEdit(page);

      assert.match(await page.text(".wiki-article"), new RegExp(line.trim()));
      assert.deepEqual(await page.errors(), []);
    },
  );

  it("hides the AI reveal field in Page details while AI is off", { timeout: 90_000 }, async () => {
    app = await launch(workspace);
    const { page } = app;
    await createProject(page, "Quiet World");

    await openEdit(page);
    await ensureDetailsOpen(page);
    assert.equal(await page.count('[aria-label="The AI may know about this page from"]'), 1);

    await openAiSettings(page);
    await page.clickXPath(
      `//*[@role='group' and @aria-label='AI features']//button[normalize-space(.)='Disabled']`,
    );
    await waitUntil(
      async () => (await page.rpc("settings.get")).ai.enabled === false,
      10_000,
      "AI to be off",
    );

    await page.clickButton("Wiki");
    await page.waitFor(".wiki-article");
    await openEdit(page);
    await ensureDetailsOpen(page);
    await page.waitForGone('[aria-label="The AI may know about this page from"]');
  });

  it("keeps the app's page when a link asks for another site", { timeout: 90_000 }, async () => {
    const server = createServer((_req, res) => {
      res.writeHead(200, { "content-type": "text/html" });
      res.end("<!doctype html><title>Elsewhere</title><p>elsewhere</p>");
    });
    await new Promise((done) => server.listen(0, "127.0.0.1", done));
    const base = `http://127.0.0.1:${server.address().port}`;
    try {
      app = await launch(workspace);
      const { page } = app;
      await createProject(page, "Guarded World");

      // WebKit reports frame loads to the policy decision, so a page in a frame
      // should pass it
      const frame = await page.evaluate((src) => {
        return new Promise((resolve) => {
          const iframe = document.createElement("iframe");
          iframe.src = src;
          iframe.onload = () => resolve("loaded");
          setTimeout(() => resolve("timeout"), 5000);
          document.body.appendChild(iframe);
        });
      }, `${base}/card.html`);
      assert.equal(frame, "loaded", "a page in a frame still loads");

      const before = await page.evaluate(() => ({ href: location.href }));
      await page
        .evaluate((href) => {
          window.__kept = "yes";
          window.location.href = href;
        }, `${base}/elsewhere.html`)
        .catch(() => {});
      await new Promise((done) => setTimeout(done, 1500));

      const after = await page.evaluate(() => ({
        href: location.href,
        kept: window.__kept ?? null,
        topbar: document.querySelectorAll(".topbar").length,
      }));
      assert.equal(after.href, before.href, "the window stays on the app's page");
      assert.equal(after.kept, "yes", "the app keeps the state it was showing");
      assert.equal(after.topbar, 1, "the app is still there");
    } finally {
      server.close();
    }
  });
});
