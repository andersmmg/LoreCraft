import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";

import { createProject, createWorkspace, launch, waitUntil } from "./driver.mjs";

const SEARCH = "input[aria-label='Search this project']";
const EDIT_TAB = `//button[contains(@class, 'wiki-tab') and normalize-space(.)='Edit']`;
const READ_EDITOR = '.wiki-article .ProseMirror[contenteditable="false"]';
const EDIT_EDITOR = '.wiki-article .ProseMirror[contenteditable="true"]';

const characters = {
  type: "doc",
  content: [
    { type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "Characters" }] },
    { type: "pageList", attrs: { pageType: "character" } },
  ],
};

const harbor = {
  type: "doc",
  content: [
    {
      type: "figure",
      attrs: { kind: "picture", align: "left", width: 35, description: "" },
      content: [
        { type: "image", attrs: { assetId: "harbor-at-dawn", alt: "" } },
        { type: "figcaption", content: [{ type: "text", text: "The harbor at dawn" }] },
      ],
    },
    { type: "pageList", attrs: { pageType: "character" } },
  ],
};

async function openPage(page, title) {
  await page.fill(SEARCH, title);
  await page.pressFocused("Enter");
  await page.waitForHeading(title);
}

const selectedBlock = (page) =>
  page.evaluate(() => document.querySelectorAll(".ProseMirror-selectednode").length);

describe("Linux read mode", () => {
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

  it("does not select a page list that is clicked", { timeout: 120_000 }, async () => {
    app = await launch(workspace);
    const { page } = app;
    await createProject(page, "Reading");
    await page.rpc("pages.create", { title: "Arwin", pageType: "character" });
    await page.rpc("pages.create", { title: "A Girl", pageType: "character" });
    await page.rpc("pages.create", { title: "Characters", content: characters });
    await openPage(page, "Characters");
    await page.waitFor(READ_EDITOR);
    await page.waitFor(".wiki-article .page-list");
    await page.waitForText("Arwin");

    await page.click(".page-list-caption");
    await waitUntil(
      async () => (await selectedBlock(page)) === 0,
      10_000,
      "the list to stay unselected in Read mode",
    );
    assert.equal(await page.count(".wiki-article .page-list.ProseMirror-selectednode"), 0);
    await app.screenshot("read-mode-page-list");

    // Editing still takes the block, for moving or deleting it.
    await page.clickXPath(EDIT_TAB);
    await page.waitFor(EDIT_EDITOR);
    await page.click(".page-list-caption");
    await waitUntil(
      async () => (await selectedBlock(page)) === 1,
      10_000,
      "the list to be selected in Edit mode",
    );
  });

  it("does not select a picture that opens the page", { timeout: 120_000 }, async () => {
    app = await launch(workspace);
    const { page } = app;
    await createProject(page, "Reading");
    await page.rpc("pages.create", { title: "Harbor", content: harbor });
    await openPage(page, "Harbor");
    await page.waitFor(READ_EDITOR);
    await page.waitFor(".wiki-article .figure .media-frame");

    await page.click(".wiki-article .figure .media-frame");
    // Clicking a picture while reading shows it full size, and leaves the page working.
    await page.waitFor(".media-viewer");
    await page.click(".media-viewer-close");
    await waitUntil(
      async () => (await selectedBlock(page)) === 0,
      10_000,
      "the picture to stay unselected in Read mode",
    );
    await app.screenshot("read-mode-picture");
  });
});
