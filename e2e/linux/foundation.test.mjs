import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { afterEach, beforeEach, describe, it } from "node:test";

import { createProject, createWorkspace, launch, waitUntil } from "./driver.mjs";

const EDIT_TAB = `//button[contains(@class, 'wiki-tab') and normalize-space(.)='Edit']`;
const EDITOR = '.wiki-article .ProseMirror[contenteditable="true"]';

const saveState = (page) => page.text('[data-testid="save-state"]');

async function openEdit(page) {
  await page.clickXPath(EDIT_TAB);
  await page.waitFor(EDITOR);
}

async function typeInHome(page, text) {
  await openEdit(page);
  await page.click(EDITOR);
  await page.pressFocused("Control+End");
  await page.typeFocused(text);
  await waitUntil(
    async () => JSON.stringify((await page.rpc("pages.home")).content).includes(text.trim()),
    5000,
    "the edit to be stored",
  );
}

describe("Linux foundation", () => {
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

  it("opens in the default dark theme with the start screen", { timeout: 90_000 }, async () => {
    app = await launch(workspace);
    const { page } = app;
    await page.waitForHeading("LoreCraft");

    const theme = await page.evaluate(() => ({
      theme: document.documentElement.dataset.theme,
      mode: document.documentElement.dataset.mode,
      bg: getComputedStyle(document.body).backgroundColor,
    }));
    assert.equal(theme.theme, "encyclopedia");
    assert.equal(theme.mode, "dark");
    assert.equal(theme.bg, "rgb(16, 20, 24)");
  });

  it(
    "keeps unsaved work through a force-close and restores it on request",
    { timeout: 90_000 },
    async () => {
      app = await launch(workspace);
      await createProject(app.page, "Crash World");

      const secret = "The dragon sleeps under the vale";
      await typeInHome(app.page, secret);
      assert.match(await saveState(app.page), /kept safe/);

      await app.crash();

      app = await launch(workspace);
      const { page } = app;
      await page.waitForText("Recover your work?");
      await page.clickButton("Recover");
      await page.waitFor(".topbar");
      await page.waitForText(secret);
      assert.match(await saveState(page), /kept safe/);
    },
  );

  it(
    "saves with Ctrl+S, closes, and reopens from the start screen",
    { timeout: 90_000 },
    async () => {
      app = await launch(workspace);
      const { page } = app;
      await createProject(page, "Saved World");

      const line = "Saved words stay saved";
      await typeInHome(page, line);
      await waitUntil(async () => /kept safe/.test(await saveState(page)), 5000, "the dirty state");

      const path = workspace.file("saved.lorecraft");
      await page.rpc("app.e2eAllowPath", { path });
      await page.rpc("project.saveAs", { path });
      await waitUntil(
        async () => /All changes saved/.test(await saveState(page)),
        5000,
        "the save to finish",
      );
      assert.ok(existsSync(path));

      await page.click(EDITOR);
      await page.pressFocused("Control+s");
      await waitUntil(
        async () => /All changes saved/.test(await saveState(page)),
        5000,
        "Ctrl+S to finish",
      );

      await page.rpc("project.close");
      await page.waitForHeading("LoreCraft");
      await page.clickXPath(
        `//button[contains(@class, 'start-recent-open') and contains(normalize-space(.), 'saved')]`,
      );
      await page.waitFor(".topbar");
      await page.waitForText(line);
    },
  );

  it(
    "asks before quitting with unsaved work, and does not offer discarded work again",
    { timeout: 90_000 },
    async () => {
      app = await launch(workspace);
      const { page } = app;
      await createProject(page, "Quit World");
      await typeInHome(page, "Words to abandon");

      await page.clickXPath(`//*[@role='menuitem' and normalize-space(.)='File']`);
      await page.clickXPath(`//*[@role='menuitem' and normalize-space(.)='Exit']`);
      await page.waitForText("Save changes");
      await page.clickButton("Cancel");
      assert.equal(app.alive(), true);

      await page.clickXPath(`//*[@role='menuitem' and normalize-space(.)='File']`);
      await page.clickXPath(`//*[@role='menuitem' and normalize-space(.)='Exit']`);
      await page.clickButton("Don't save");
      await app.waitForExit();

      app = await launch(workspace);
      await app.page.waitForHeading("LoreCraft");
      assert.equal(
        await app.page.count(`//*[normalize-space(.)='Recover your work?']`, "xpath"),
        0,
      );
    },
  );

  it("remembers settings across restarts", { timeout: 90_000 }, async () => {
    app = await launch(workspace);
    await app.page.rpc("settings.update", {
      patch: { appearance: { theme: "parchment", mode: "light" } },
    });
    await app.kill();

    app = await launch(workspace);
    await app.page.waitForHeading("LoreCraft");
    const root = await app.page.evaluate(() => ({ ...document.documentElement.dataset }));
    assert.equal(root.theme, "parchment");
    assert.equal(root.mode, "light");
  });
});
