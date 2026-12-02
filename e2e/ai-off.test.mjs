/**
 * Turning AI off in Settings should be fully handled.
 */

import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import { createProject, createWorkspace, launch, rpc, waitUntil } from "./harness.mjs";

const doc = (...texts) => ({
  type: "doc",
  content: texts.map((text) => ({ type: "paragraph", content: [{ type: "text", text }] })),
});

async function selectText(page, phrase) {
  const located = await page.evaluate((needle) => {
    const root = document.querySelector(".ProseMirror");
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const at = node.data.indexOf(needle);
      if (at < 0) continue;
      const range = document.createRange();
      range.setStart(node, at);
      range.setEnd(node, at + needle.length);
      const first = range.getClientRects()[0];
      const rects = range.getClientRects();
      const last = rects[rects.length - 1];
      return {
        x1: first.left + 1,
        y1: first.top + first.height / 2,
        x2: last.right - 1,
        y2: last.top + last.height / 2,
      };
    }
    return null;
  }, phrase);
  assert.ok(located, `Could not find "${phrase}" to select`);
  await page.mouse.move(located.x1, located.y1);
  await page.mouse.down();
  await page.mouse.move(located.x2, located.y2, { steps: 4 });
  await page.mouse.up();
}

async function openAiSettings(page) {
  await page.getByRole("menuitem", { name: "Tools", exact: true }).click();
  await page.getByRole("menuitem", { name: /^Settings/ }).click();
  await page.getByRole("tab", { name: "AI", exact: true }).click();
  await page.getByTestId("ai-settings").waitFor();
}

async function openHome(page) {
  await createProject(page, "Quiet World");
  const home = await rpc(page, "pages.home");
  await rpc(page, "pages.update", {
    id: home.id,
    patch: { content: doc("The lamps along the causeway had burned out one by one.") },
  });
  await page.reload();
  await page.locator(".prose").first().waitFor();
  await waitUntil(
    async () => (await page.locator(".ProseMirror").first().innerText()).includes("causeway"),
    5000,
    "the page to show",
  );
  return home;
}

describe("AI off", () => {
  let workspace;
  let app;

  beforeEach(() => {
    workspace = createWorkspace();
  });

  afterEach(async () => {
    if (app && !app.exited) await app.kill().catch(() => {});
    workspace.cleanup();
  });

  it("hides every AI surface, turns outside tools off, and comes back", async () => {
    app = await launch(workspace);
    const { page } = app;
    await openHome(page);

    assert.equal((await rpc(page, "mcp.update", { enabled: true })).enabled, true);

    await openAiSettings(page);
    await page.getByRole("checkbox", { name: "Turn off AI features" }).check();
    await waitUntil(
      async () => (await rpc(page, "settings.get")).ai.enabled === false,
      5000,
      "the setting to save",
    );
    await waitUntil(
      async () => !(await rpc(page, "mcp.status")).enabled,
      15_000,
      "outside tools to stop",
    );

    await page.getByRole("menuitem", { name: "Tools", exact: true }).click();
    await page.keyboard.press("Escape");
    assert.equal(
      await page.getByRole("menubar").getByRole("menuitem", { name: "AI", exact: true }).count(),
      0,
      "no AI menu",
    );

    await page.getByRole("button", { name: "Wiki", exact: true }).click();
    await page.locator(".ProseMirror").first().waitFor();
    assert.equal(
      await page.getByRole("button", { name: "AI", exact: true }).count(),
      0,
      "no AI button",
    );
    await page.keyboard.press("Control+Shift+A");
    assert.equal(
      await page.getByRole("complementary", { name: "AI assistant" }).count(),
      0,
      "the shortcut does nothing",
    );

    await selectText(page, "causeway");
    const menu = page.getByRole("dialog", { name: "Actions for the selected text" });
    await menu.waitFor();
    await menu.getByRole("button", { name: "Make a page" }).waitFor();
    assert.equal(await menu.getByRole("button", { name: "Comment" }).count(), 1);
    assert.equal(await menu.getByRole("button", { name: "Ask AI" }).count(), 0);
    assert.equal(await menu.getByRole("button", { name: "Send to pane" }).count(), 0);
    assert.equal(await menu.getByRole("button", { name: "Rewrite in a style…" }).count(), 0);
    await app.screenshot("ai-off-selection-menu");

    await menu.getByRole("button", { name: "Make a page" }).click();
    const make = page.getByRole("dialog", { name: "Make a page" });
    await make.waitFor();
    assert.equal(
      await make.getByRole("checkbox", { name: /Draft it with AI/ }).count(),
      0,
      "no AI draft offer while off",
    );
    await page.keyboard.press("Escape");
    await make.waitFor({ state: "hidden" });

    await openAiSettings(page);
    await page.getByRole("checkbox", { name: "Turn off AI features" }).uncheck();
    await waitUntil(
      async () => (await rpc(page, "settings.get")).ai.enabled === true,
      5000,
      "the setting to save",
    );
    assert.equal(
      await page.getByRole("button", { name: "AI", exact: true }).count(),
      1,
      "the AI button is back",
    );
    await page.getByRole("menuitem", { name: "Tools", exact: true }).click();
    await page.getByRole("menubar").getByRole("menuitem", { name: "AI", exact: true }).waitFor();
    await page.keyboard.press("Escape");
    assert.equal(
      (await rpc(page, "mcp.status")).enabled,
      false,
      "outside tools stay off until chosen again",
    );
  });

  it("asks in the first-run guide, and remembers the answer", async () => {
    const env = { LORECRAFT_E2E_GUIDE: "1" };
    app = await launch(workspace, { env });
    const { page } = app;
    const guide = page.getByTestId("first-run-guide");
    await guide.waitFor();
    await guide.getByRole("button", { name: "Next" }).click();
    await guide.getByRole("button", { name: "Next" }).click();
    await guide.getByRole("heading", { name: "AI help is optional" }).waitFor();

    await guide.getByRole("button", { name: "No AI" }).click();
    await waitUntil(
      async () => (await rpc(page, "settings.get")).ai.enabled === false,
      5000,
      "AI off to be saved",
    );
    assert.equal(
      await guide.getByRole("button", { name: "No AI" }).getAttribute("aria-pressed"),
      "true",
    );

    await guide.getByRole("button", { name: "Close the guide" }).click();
    await openHome(page);
    assert.equal(
      await page.getByRole("button", { name: "AI", exact: true }).count(),
      0,
      "the choice carries into the app",
    );

    await page.getByRole("menuitem", { name: "Help", exact: true }).click();
    await page.getByRole("menuitem", { name: "Show the first-run guide" }).click();
    await guide.getByRole("button", { name: "Next" }).click();
    await guide.getByRole("button", { name: "Next" }).click();
    await guide.getByRole("button", { name: "Use AI" }).click();
    await waitUntil(
      async () => (await rpc(page, "settings.get")).ai.enabled === true,
      5000,
      "AI on to be saved",
    );
    assert.equal(
      await page.getByRole("button", { name: "AI", exact: true }).count(),
      1,
      "the button returns at once",
    );
  });
});
