import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";

import { createProject, createWorkspace, launch, waitUntil } from "./driver.mjs";

describe("Linux AI off", () => {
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

  it("asks in the first-run guide, and remembers the answer", { timeout: 90_000 }, async () => {
    app = await launch(workspace, { env: { LORECRAFT_E2E_GUIDE: "1" } });
    const { page } = app;
    const guide = '[data-testid="first-run-guide"]';
    await page.waitFor(guide);

    await page.clickButton("Next");
    await page.clickButton("Next");
    await page.waitForText("AI help is optional");

    await page.clickButton("No AI");
    await waitUntil(
      async () => (await page.rpc("settings.get")).ai.enabled === false,
      10_000,
      "AI off to be saved",
    );
    await page.clickXPath(`//button[@aria-label='Close the guide']`);
    await createProject(page, "Quiet World");
    assert.equal(
      await page.count(`//button[contains(@class, 'btn-ai')]`, "xpath"),
      0,
      "the choice carries into the app",
    );

    await page.clickXPath(`//*[@role='menuitem' and normalize-space(.)='Help']`);
    await page.clickXPath(
      `//*[@role='menuitem' and contains(normalize-space(.), 'Show the first-run guide')]`,
    );
    await page.waitFor(guide);
    await page.clickButton("Next");
    await page.clickButton("Next");
    await page.clickButton("Use AI");
    await waitUntil(
      async () => (await page.rpc("settings.get")).ai.enabled === true,
      10_000,
      "AI on to be saved",
    );
    await waitUntil(
      async () => (await page.count(`//button[contains(@class, 'btn-ai')]`, "xpath")) === 1,
      5000,
      "the AI button to return",
    );
  });
});
