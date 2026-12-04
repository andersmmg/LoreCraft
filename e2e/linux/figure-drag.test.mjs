import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";

import { createProject, createWorkspace, launch } from "./driver.mjs";

const SEARCH = "input[aria-label='Search this project']";
const EDIT_TAB = `//button[contains(@class, 'wiki-tab') and normalize-space(.)='Edit']`;
const EDITOR = '.wiki-article .ProseMirror[contenteditable="true"]';

const harbor = {
  type: "doc",
  content: [
    { type: "paragraph", content: [{ type: "text", text: "First paragraph." }] },
    {
      type: "figure",
      attrs: { kind: "picture", align: "left", width: 35, description: "" },
      content: [
        { type: "image", attrs: { assetId: "harbor-at-dawn", alt: "" } },
        { type: "figcaption", content: [{ type: "text", text: "The harbor" }] },
      ],
    },
    { type: "paragraph", content: [{ type: "text", text: "Second paragraph." }] },
    { type: "paragraph", content: [{ type: "text", text: "Third paragraph." }] },
  ],
};

function dragFigure({ selector, keepDragging, from }) {
  const editor = document.querySelector(".wiki-article .ProseMirror").editor;
  const view = editor.view;
  let pos = 0;
  view.state.doc.descendants((node, at) => {
    if (node.type.name === "figure") pos = at;
  });
  editor.commands.setNodeSelection(pos);
  const origin =
    from === "caption"
      ? view.dom.querySelector("figcaption")
      : view.dom.querySelector(".figure-grip");
  const originBox = origin.getBoundingClientRect();
  const data = new DataTransfer();
  origin.dispatchEvent(
    new DragEvent("dragstart", {
      dataTransfer: data,
      bubbles: true,
      cancelable: true,
      clientX: originBox.x + originBox.width / 2,
      clientY: originBox.y + originBox.height / 2,
    }),
  );
  if (!keepDragging) view.dragging = null;
  let clientX;
  let clientY;
  if (selector === "frame") {
    const box = view.dom.querySelector(".figure .media-frame").getBoundingClientRect();
    clientX = box.x + box.width / 2;
    clientY = box.y + box.height / 2;
  } else {
    const editor = view.dom.getBoundingClientRect();
    const last = [...view.dom.querySelectorAll(":scope > p")].at(-1).getBoundingClientRect();
    clientX = editor.x + editor.width / 2;
    clientY =
      selector === "end" ? Math.min(editor.bottom - 1, last.bottom + 24) : last.y + last.height / 2;
  }
  const init = { dataTransfer: data, bubbles: true, cancelable: true, clientX, clientY };
  view.dom.dispatchEvent(new DragEvent("dragover", init));
  const drop = new DragEvent("drop", init);
  view.dom.dispatchEvent(drop);
  const json = editor.getJSON();
  const figureAt = json.content.findIndex((node) => node.type === "figure");
  return {
    prevented: drop.defaultPrevented,
    figures: json.content.filter((node) => node.type === "figure").length,
    figureAt,
    order: json.content.map((node) => node.type),
    lastType: json.content.at(-1)?.type,
  };
}

const besideContents = {
  type: "doc",
  content: [
    { type: "paragraph", content: [{ type: "text", text: "A lead paragraph that wraps." }] },
    {
      type: "figure",
      attrs: { kind: "picture", align: "right", width: 40, description: "" },
      content: [
        { type: "image", attrs: { assetId: "harbor-at-dawn", alt: "" } },
        { type: "figcaption", content: [{ type: "text", text: "The harbor" }] },
      ],
    },
    { type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "Plot" }] },
    { type: "paragraph", content: [{ type: "text", text: "Something happens." }] },
    { type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "People" }] },
    { type: "paragraph", content: [{ type: "text", text: "Arwin." }] },
  ],
};

function selectionWithContents() {
  const editor = document.querySelector(".wiki-article .ProseMirror").editor;
  let pos = 0;
  editor.view.state.doc.descendants((node, at) => {
    if (node.type.name === "figure") pos = at;
  });
  editor.commands.setNodeSelection(pos);
  const range = window.getSelection().rangeCount ? window.getSelection().getRangeAt(0) : null;
  const contents = document.querySelector(".wiki-contents");
  return {
    text: window.getSelection().toString(),
    takesContents: !!range && !!contents && range.intersectsNode(contents),
  };
}

function dragImageCopy({ from = "frame" } = {}) {
  const editor = document.querySelector(".wiki-article .ProseMirror").editor;
  const view = editor.view;
  let pos = 0;
  view.state.doc.descendants((node, at) => {
    if (node.type.name === "figure") pos = at;
  });
  editor.commands.setNodeSelection(pos);
  const figure = view.dom.querySelector(".figure");
  const box = figure.getBoundingClientRect();
  const frame = figure.querySelector(".media-frame");
  const origin = from === "caption" ? figure.querySelector("figcaption") : frame;
  const originBox = origin.getBoundingClientRect();
  origin.dispatchEvent(
    new DragEvent("dragstart", {
      dataTransfer: new DataTransfer(),
      bubbles: true,
      cancelable: true,
      clientX: Math.round(originBox.left + originBox.width / 2),
      clientY: Math.round(originBox.top + originBox.height / 2),
    }),
  );
  const holder = document.querySelector(".figure-drag-image");
  const copy = holder?.querySelector(".figure");
  const copyBox = copy?.getBoundingClientRect() ?? { width: 0, height: 0 };
  const result = {
    exists: !!holder,
    width: Math.round(copyBox.width),
    figureWidth: Math.round(box.width),
    chrome: holder?.querySelectorAll(".figure-toolbar, .figure-resize").length ?? -1,
    hasPicture: !!holder?.querySelector(".media-frame"),
    caption: holder?.querySelector("figcaption")?.textContent ?? "",
    pictureDragsItself:
      getComputedStyle(frame.querySelector("img")).getPropertyValue("-webkit-user-drag") ===
      "element",
    captionDragsItself:
      getComputedStyle(figure.querySelector("figcaption")).getPropertyValue("-webkit-user-drag") ===
      "element",
    cardDragsItself: getComputedStyle(figure).getPropertyValue("-webkit-user-drag") === "element",
    onScreenEdge: holder ? Math.round(holder.getBoundingClientRect().right) <= 1 : false,
  };
  window.dispatchEvent(new DragEvent("dragend"));
  return { ...result, goneAfterDrag: !document.querySelector(".figure-drag-image") };
}

async function openForEditing(page) {
  await page.fill(SEARCH, "Harbor");
  await page.pressFocused("Enter");
  await page.waitForHeading("Harbor");
  await page.clickXPath(EDIT_TAB);
  await page.waitFor(EDITOR);
  await page.waitFor(".wiki-article .figure-grip");
}

describe("Linux figure dragging", () => {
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

  it("moves a figure instead of copying it", { timeout: 90_000 }, async () => {
    app = await launch(workspace);
    const { page } = app;
    await createProject(page, "Dragging");
    await page.rpc("pages.create", { title: "Harbor", content: harbor });
    await openForEditing(page);

    const moved = await page.evaluate(dragFigure, { selector: "last", keepDragging: false });
    assert.equal(moved.figures, 1, "moved, not copied");
    assert.ok(moved.figureAt > 1, `the figure moved down: ${moved.order.join(", ")}`);
    assert.equal(moved.prevented, true, "the drop was handled");
    await app.screenshot("figure-drag-moved");
  });

  it("undoes a drag in one step", { timeout: 90_000 }, async () => {
    app = await launch(workspace);
    const { page } = app;
    await createProject(page, "Undoing");
    await page.rpc("pages.create", { title: "Harbor", content: harbor });
    await openForEditing(page);

    const moved = await page.evaluate(dragFigure, { selector: "last", keepDragging: false });
    assert.ok(moved.figureAt > 1, `the figure moved: ${moved.order.join(", ")}`);

    const undone = await page.evaluate(() => {
      const editor = document.querySelector(".wiki-article .ProseMirror").editor;
      editor.commands.undo();
      const json = editor.getJSON();
      return {
        order: json.content.map((node) => node.type),
        figureAt: json.content.findIndex((node) => node.type === "figure"),
      };
    });
    assert.deepEqual(undone.order, ["paragraph", "figure", "paragraph", "paragraph"]);
    assert.equal(undone.figureAt, 1, "one undo puts the figure back where it was");
  });

  it(
    "leaves no empty paragraph after a figure dropped at the end",
    { timeout: 90_000 },
    async () => {
      app = await launch(workspace);
      const { page } = app;
      await createProject(page, "Ending");
      await page.rpc("pages.create", { title: "Harbor", content: harbor });
      await openForEditing(page);

      const moved = await page.evaluate(dragFigure, { selector: "end", keepDragging: false });
      assert.equal(moved.figures, 1, "moved, not copied");
      assert.deepEqual(moved.order, ["paragraph", "paragraph", "paragraph", "figure"]);
      assert.equal(moved.lastType, "figure", "no empty paragraph follows the figure");
    },
  );

  it(
    "selects a figure beside the contents box without taking the box",
    { timeout: 90_000 },
    async () => {
      app = await launch(workspace);
      const { page } = app;
      await createProject(page, "Beside");
      await page.rpc("pages.create", { title: "Harbor", content: besideContents });
      await openForEditing(page);
      await page.waitFor(".wiki-article .wiki-contents");

      const selection = await page.evaluate(selectionWithContents);
      assert.equal(
        selection.takesContents,
        false,
        `the selection reaches the contents box: ${JSON.stringify(selection.text)}`,
      );
      await app.screenshot("figure-beside-contents");
    },
  );

  it("paints the drag ghost from a copy as wide as the card", { timeout: 90_000 }, async () => {
    app = await launch(workspace);
    const { page } = app;
    await createProject(page, "Ghost");
    await page.rpc("pages.create", { title: "Harbor", content: besideContents });
    await openForEditing(page);
    await page.waitFor(".wiki-article .wiki-contents");

    const copy = await page.evaluate(dragImageCopy);
    assert.equal(copy.exists, true, "the drag starts from a copy of the card");
    assert.ok(
      Math.abs(copy.width - copy.figureWidth) <= 2,
      `the copy is as wide as the figure: ${copy.width} against ${copy.figureWidth}`,
    );
    assert.equal(copy.chrome, 0, "the tools are not part of the ghost");
    assert.equal(copy.hasPicture, true);
    assert.equal(copy.caption, "The harbor");
    assert.equal(copy.pictureDragsItself, true, "the picture starts a drag of its own");
    assert.equal(copy.cardDragsItself, true, "the card starts a drag of its own");
    assert.equal(copy.onScreenEdge, true, "the copy stays at the edge, not out of the window");
    assert.equal(copy.goneAfterDrag, true, "the copy goes when the drag ends");
  });

  it("paints the same ghost from the label", { timeout: 90_000 }, async () => {
    app = await launch(workspace);
    const { page } = app;
    await createProject(page, "Label");
    await page.rpc("pages.create", { title: "Harbor", content: besideContents });
    await openForEditing(page);
    await page.waitFor(".wiki-article .wiki-contents");

    const copy = await page.evaluate(dragImageCopy, { from: "caption" });
    assert.equal(copy.exists, true, "a drag from the label takes the card's copy");
    assert.ok(
      Math.abs(copy.width - copy.figureWidth) <= 2,
      `the copy is as wide as the figure: ${copy.width} against ${copy.figureWidth}`,
    );
    assert.equal(copy.chrome, 0, "the tools are not part of the ghost");
    assert.equal(copy.caption, "The harbor");
    assert.equal(copy.captionDragsItself, true, "the label starts a drag of its own");
  });

  it("moves a figure dragged by its label", { timeout: 90_000 }, async () => {
    app = await launch(workspace);
    const { page } = app;
    await createProject(page, "Label move");
    await page.rpc("pages.create", { title: "Harbor", content: harbor });
    await openForEditing(page);

    const moved = await page.evaluate(dragFigure, {
      selector: "end",
      keepDragging: false,
      from: "caption",
    });
    assert.equal(moved.figures, 1, "moved, not copied");
    assert.deepEqual(moved.order, ["paragraph", "paragraph", "paragraph", "figure"]);
    assert.equal(moved.prevented, true, "the drop was handled");
  });

  it("leaves a figure dropped on itself alone", { timeout: 90_000 }, async () => {
    app = await launch(workspace);
    const { page } = app;
    await createProject(page, "Dropping");
    await page.rpc("pages.create", { title: "Harbor", content: harbor });
    await openForEditing(page);

    const dropped = await page.evaluate(dragFigure, { selector: "frame", keepDragging: true });
    assert.equal(dropped.figures, 1);
    assert.equal(dropped.figureAt, 1, "the figure stayed where it was");
  });
});
