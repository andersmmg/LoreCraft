import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { createWorkspace, launch } from "./driver.mjs";

const SELF = fileURLToPath(import.meta.url);
const ERR = "/tmp/lorecraft-bench.err";

if (!process.env.LORECRAFT_E2E_XWFB) {
  const run = spawnSync("xwfb-run", ["-e", ERR, "--", process.execPath, SELF], {
    stdio: "inherit",
    env: { ...process.env, LORECRAFT_E2E_XWFB: "1" },
  });
  if (run.error) console.error(`Could not start xwfb-run: ${run.error.message}`);
  else if (run.status !== 0 && existsSync(ERR))
    console.error(readFileSync(ERR, "utf8").slice(-4000));
  process.exit(run.status ?? 1);
}

const sleep = (ms) => new Promise((done) => setTimeout(done, ms));
const round = (ms) => Math.round(ms * 10) / 10;

function paragraphs(count, prefix) {
  return {
    type: "doc",
    content: Array.from({ length: count }, (_, index) => ({
      type: "paragraph",
      content: [
        {
          type: "text",
          text: `${prefix} paragraph ${index} has enough words to take up a line or two in the page.`,
        },
      ],
    })),
  };
}

function linkedDoc(label, targets) {
  return {
    type: "doc",
    content: [
      {
        type: "paragraph",
        content: [
          { type: "text", text: label },
          ...targets.flatMap((target) => [
            { type: "text", text: " " },
            { type: "text", text: target, marks: [{ type: "wikiLink", attrs: { target } }] },
          ]),
        ],
      },
    ],
  };
}

function stats(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const median = sorted[Math.floor(sorted.length / 2)];
  return {
    min: round(sorted[0]),
    median: round(median),
    max: round(sorted[sorted.length - 1]),
    mean: round(values.reduce((sum, value) => sum + value, 0) / values.length),
  };
}

async function installProbe(page) {
  await page.evaluate(() => {
    const pane = () => document.querySelector('[data-pane-id="main"] .content');
    const targetShown = (mode, title) => {
      const root = pane();
      if (!root) return false;
      if (mode === "wiki") {
        const shown = root.querySelector(".wiki-title")?.textContent?.trim();
        return shown === title && !!root.querySelector(".wiki-article .ProseMirror");
      }
      if (mode === "write") {
        const shown = root.querySelector(".scene-title")?.value?.trim();
        return shown === title && !!root.querySelector(".write-page .ProseMirror");
      }
      return false;
    };
    const somethingShown = () => {
      const root = pane();
      return !!root && !!root.querySelector(".wiki-page, .write-page, .view-pad, .write-empty");
    };

    window.__bench = {
      start(mode, title, points = []) {
        const began = performance.now();
        const state = {
          mode,
          title,
          began,
          firstPaint: null,
          samples: 0,
          blank: 0,
          old: 0,
          marks: {},
          done: false,
          timedOut: false,
        };
        const tick = () => {
          state.samples += 1;
          const elapsed = performance.now() - began;
          for (const point of points) {
            if (state.marks[point] === undefined && document.querySelector(point)) {
              state.marks[point] = elapsed;
            }
          }
          if (targetShown(mode, title)) {
            state.firstPaint = elapsed;
            state.done = true;
            return;
          }
          if (!somethingShown()) state.blank += 1;
          else state.old += 1;
          if (performance.now() - began > 15_000) {
            state.timedOut = true;
            state.done = true;
            return;
          }
          requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
        window.__benchState = state;
      },

      run(mode, title, how, selector, points = []) {
        window.__bench.start(mode, title, points);
        const element =
          how === "xpath"
            ? document.evaluate(selector, document, null, XPathResult.FIRST_ORDERED_NODE_TYPE, null)
                .singleNodeValue
            : document.querySelector(selector);
        if (!element) throw new Error(`nothing to click: ${selector}`);
        const options = { bubbles: true, cancelable: true, view: window };
        if (how === "enter") {
          element.dispatchEvent(new KeyboardEvent("keydown", { ...options, key: "Enter" }));
        } else {
          element.dispatchEvent(new MouseEvent("click", { ...options, button: 0 }));
        }
      },

      onNextClick(mode, title, selector, points = []) {
        const handler = (event) => {
          if (!event.target?.closest?.(selector)) return;
          document.removeEventListener("click", handler, true);
          window.__bench.start(mode, title, points);
        };
        document.addEventListener("click", handler, true);
        window.setTimeout(() => document.removeEventListener("click", handler, true), 15_000);
      },

      onNextKey(mode, title, key, points = []) {
        const handler = (event) => {
          if (event.key !== key) return;
          document.removeEventListener("keydown", handler, true);
          window.__bench.start(mode, title, points);
        };
        document.addEventListener("keydown", handler, true);
        window.setTimeout(() => document.removeEventListener("keydown", handler, true), 15_000);
      },

      read() {
        return window.__benchState ?? null;
      },

      async rpcBatch(method, params, times) {
        const began = performance.now();
        for (let index = 0; index < times; index += 1) {
          await window.__TAURI_INTERNALS__.invoke("rpc", { method, params: params ?? null });
        }
        return (performance.now() - began) / times;
      },
    };
  });
}

const WIKI_POINTS = [".wiki-page", ".wiki-title", ".wiki-article .ProseMirror"];
const WRITE_POINTS = [".write-view", ".write-bar", ".scene-title", ".write-page .ProseMirror"];

async function run(page, mode, title, selector, how = "css", points = []) {
  try {
    await page.waitFor(selector, how === "xpath" ? "xpath" : "css selector", 3000);
  } catch (error) {
    const found = await page.evaluate(() => ({
      area: document.querySelector(".area-tab.is-active")?.textContent,
      binder: !!document.querySelector(".binder-tree"),
      rows: [...document.querySelectorAll("[data-row-id]")].map((row) => row.dataset.rowId),
    }));
    throw new Error(`${error.message}; ${JSON.stringify(found)}`);
  }
  await page.evaluate(
    (m, t, s, h, p) => window.__bench.run(m, t, h, s, p),
    mode,
    title,
    selector,
    how,
    points,
  );
  return result(page, title);
}

async function runClick(page, mode, title, selector, points = []) {
  await page.evaluate(
    (m, t, s, p) => window.__bench.onNextClick(m, t, s, p),
    mode,
    title,
    selector,
    points,
  );
  await page.click(selector);
  return result(page, title);
}

async function result(page, title) {
  await page.waitForFunction(() => window.__benchState?.done === true, [], 20_000, title);
  const state = await page.evaluate(() => window.__bench.read());
  if (state.timedOut) {
    const showing = await page.evaluate(() => ({
      title: document.querySelector(".wiki-title")?.textContent?.trim(),
      scene: document.querySelector(".scene-title")?.value,
      missing: document.querySelector(".view-pad")?.textContent?.slice(0, 120),
    }));
    throw new Error(`${title} did not appear; showing ${JSON.stringify(showing)}`);
  }
  return {
    paint: round(state.firstPaint),
    blank: state.blank,
    old: state.old,
    samples: state.samples,
    marks: state.marks,
  };
}

async function openBySearch(page, title) {
  await page.fill(".top-search-input", title);
  await page.evaluate(
    (m, t, p) => window.__bench.onNextKey(m, t, "Enter", p),
    "wiki",
    title,
    WIKI_POINTS,
  );
  await page.pressFocused("Enter");
  return result(page, title);
}

async function main() {
  const workspace = createWorkspace();
  let app = null;
  const phases = [];
  const rpc = [];
  const navigation = [];
  let ui = null;
  let boot = null;

  const report = () => {
    if (phases.length === 0 && rpc.length === 0 && navigation.length === 0) return;
    console.log(`\nLoreCraft Linux benchmark`);
    // linux bundle loading workaround
    const source = ui?.href?.match(/localhost:\d+/) ? "dev server" : "bundled assets";
    console.log(
      `${ui ? `${ui.width}x${ui.height} · ${ui.userAgent} · ${source}` : "(stopped early)"} · 16 pages · 1 book, 6 scenes\n`,
    );

    console.log("Wall clock");
    for (const phase of phases)
      console.log(`  ${phase.label.padEnd(44)} ${String(phase.ms).padStart(7)} ms`);
    if (boot)
      console.log(
        `  renderer: DOM interactive ${round(boot.interactive)} ms, DOMContentLoaded ${round(boot.domContentLoaded)} ms, load ${round(boot.load)} ms`,
      );
    if (ui?.resources?.length) {
      console.log("  slowest resources");
      for (const resource of ui.resources)
        console.log(
          `    ${resource.name.padEnd(46)} ${String(round(resource.ms)).padStart(7)} ms  ${resource.type}`,
        );
    }

    console.log("\nRPC, inside the page (ms per call, 3 batches of 25)");
    console.log(
      `  ${"call".padEnd(16)} ${"note".padEnd(28)} ${"median".padStart(7)} ${"min".padStart(7)} ${"max".padStart(7)}`,
    );
    for (const row of rpc)
      console.log(
        `  ${row.label.padEnd(16)} ${row.note.padEnd(28)} ${String(row.median).padStart(7)} ${String(row.min).padStart(7)} ${String(row.max).padStart(7)}`,
      );

    console.log("\nNavigation, click to first painted target");
    console.log(
      `  ${"action".padEnd(44)} ${"paint".padStart(7)} ${"blank".padStart(6)} ${"old".padStart(5)} ${"samples".padStart(8)}`,
    );
    for (const row of navigation) {
      console.log(
        `  ${row.label.padEnd(44)} ${String(row.paint).padStart(7)} ${String(row.blank).padStart(6)} ${String(row.old).padStart(5)} ${String(row.samples).padStart(8)}`,
      );
      const marks = Object.entries(row.marks ?? {}).filter(([, ms]) => ms !== undefined);
      if (marks.length > 0)
        console.log(
          `      at  ${marks.map(([selector, ms]) => `${selector} ${round(ms)} ms`).join(" · ")}`,
        );
    }

    const slowestPhase = [...phases].sort((a, b) => b.ms - a.ms)[0];
    const slowestRpc = [...rpc].sort((a, b) => b.median - a.median)[0];
    const slowestNav = [...navigation].sort((a, b) => b.paint - a.paint)[0];
    console.log("\nSlowest");
    if (slowestPhase) console.log(`  phase: ${slowestPhase.label} (${slowestPhase.ms} ms)`);
    if (slowestRpc)
      console.log(`  RPC: ${slowestRpc.label}, ${slowestRpc.note} (${slowestRpc.median} ms)`);
    if (slowestNav) console.log(`  navigation: ${slowestNav.label} (${slowestNav.paint} ms)`);
  };

  const time = async (label, action) => {
    const began = Date.now();
    const value = await action();
    phases.push({ label, ms: Date.now() - began });
    return value;
  };

  try {
    app = await time("launch (tauri-driver + session)", () => launch(workspace));
    const { page } = app;
    await time("start screen painted", () => page.waitForHeading("LoreCraft"));
    boot = await page.evaluate(() => {
      const [entry] = performance.getEntriesByType("navigation");
      return entry
        ? {
            interactive: entry.domInteractive,
            domContentLoaded: entry.domContentLoadedEventEnd,
            load: entry.loadEventEnd,
          }
        : null;
    });

    await time("new project dialog", async () => {
      await page.clickButton("New project");
      await page.waitFor("input");
    });
    await time("create project (write + shell)", async () => {
      await page.fill("input", "Bench World");
      await page.clickButton("Create");
      await page.waitFor(".topbar");
    });
    await time("home page painted", () => page.waitFor(".wiki-article .ProseMirror"));
    await installProbe(page);

    const home = await page.rpc("pages.home");

    const seededPages = await time("seed 12 wiki pages (40 paragraphs)", async () => {
      const made = [];
      for (let index = 0; index < 12; index += 1) {
        made.push(
          await page.rpc("pages.create", {
            title: `Page ${index}`,
            summary: `Benchmark page ${index}`,
            content: paragraphs(40, `Page ${index}`),
          }),
        );
      }
      return made;
    });

    const longPage = await time("seed one long page (300 paragraphs)", () =>
      page.rpc("pages.create", {
        title: "Long Page",
        summary: "A long article",
        content: paragraphs(300, "Long page"),
      }),
    );

    await time("seed linked pages", async () => {
      const target = await page.rpc("pages.create", {
        title: "Link Target",
        content: paragraphs(40, "Link target"),
      });
      const source = await page.rpc("pages.create", {
        title: "Link Source",
        content: linkedDoc("Go to", ["Link Target"]),
      });
      const hub = await page.rpc("pages.create", {
        title: "Hub",
        content: linkedDoc("Open", ["Page 3", "Page 4"]),
      });
      return { target, source, hub };
    });

    const scenes = await time("seed 5 more scenes (40 paragraphs)", async () => {
      const [{ id: bookId }] = await page.rpc("books.list");
      const rows = await page.rpc("nodes.tree", { bookId });
      const chapter = rows.find((row) => row.kind === "chapter");
      const seeded = rows.find((row) => row.kind === "scene");
      if (!chapter || !seeded) throw new Error("the new project has no chapter and scene");
      const made = [seeded];
      for (let index = 2; index <= 6; index += 1) {
        made.push(
          await page.rpc("nodes.create", {
            bookId,
            parentId: chapter.id,
            kind: "scene",
            title: `Scene ${index}`,
            content: paragraphs(40, `Scene ${index}`),
          }),
        );
      }
      return { bookId, made };
    });

    await page.fill(".top-search-input", "Link Target");
    await page.waitForFunction(
      () => (document.querySelector("#top-search-0")?.textContent ?? "").includes("Link Target"),
      [],
      10_000,
      "the title list to know Link Target",
    );
    await page.pressFocused("Escape");
    await page.evaluate(() => document.querySelector(".top-search-input")?.blur());

    const rpcCalls = [
      ["pages.titles", undefined, "16 titles"],
      ["pages.home", undefined, "the main page"],
      ["pages.get", { id: seededPages[3].id }, "Page 3 (40 paragraphs)"],
      ["pages.get", { id: longPage.id }, "Long Page (300 paragraphs)"],
      ["books.list", undefined, "1 book"],
      ["nodes.tree", { bookId: scenes.bookId }, "chapter and 6 scenes"],
      ["nodes.get", { id: scenes.made[1].id }, "one scene (40 paragraphs)"],
    ];
    for (const [method, params, note] of rpcCalls) {
      const values = [];
      for (let batch = 0; batch < 3; batch += 1) {
        values.push(
          await page.evaluate(
            (m, p, n) => window.__bench.rpcBatch(m, p, n),
            method,
            params ?? null,
            25,
          ),
        );
      }
      rpc.push({ label: method, note, ...stats(values) });
    }

    // Wiki: opening pages by a title typed into the search box
    navigation.push({
      label: "search click: Page 3 (typed, prefetched)",
      ...(await openBySearch(page, "Page 3")),
    });
    navigation.push({
      label: "search click: Page 5 (typed, prefetched)",
      ...(await openBySearch(page, "Page 5")),
    });

    // Wiki: a link followed cold, no prefetch
    await openBySearch(page, "Link Source");
    navigation.push({
      label: "link click: cold (no hover)",
      ...(await runClick(
        page,
        "wiki",
        "Link Target",
        'a[data-wiki-target="Link Target"]',
        WIKI_POINTS,
      )),
    });

    // Wiki: the same link with hover prefetch
    await openBySearch(page, "Link Source");
    await page.evaluate(() => {
      const link = document.querySelector('a[data-wiki-target="Link Target"]');
      link?.dispatchEvent(new MouseEvent("mouseover", { bubbles: true, clientX: 20, clientY: 20 }));
    });
    await sleep(400);
    navigation.push({
      label: "link click: hovered 400 ms (prefetched)",
      ...(await runClick(
        page,
        "wiki",
        "Link Target",
        'a[data-wiki-target="Link Target"]',
        WIKI_POINTS,
      )),
    });

    // Switch between opened tabs
    await openBySearch(page, "Hub");
    await page.pressFocused("Control+t");
    await page.waitForFunction(
      () => document.querySelectorAll('[role="tab"]').length >= 2,
      [],
      5000,
      "a second tab",
    );
    await openBySearch(page, "Page 3");

    navigation.push({
      label: "tab switch: Hub (recently shown)",
      ...(await run(page, "wiki", "Hub", '[role="tab"][aria-label="Hub"]', "css", WIKI_POINTS)),
    });
    navigation.push({
      label: "tab switch: Page 3 (recently shown)",
      ...(await run(
        page,
        "wiki",
        "Page 3",
        '[role="tab"][aria-label="Page 3"]',
        "css",
        WIKI_POINTS,
      )),
    });

    navigation.push({
      label: "open the long article (typed in search)",
      ...(await openBySearch(page, "Long Page")),
    });

    // Write: the area's first visit, then two scenes in a row
    navigation.push({
      label: "switch to Write: first scene",
      ...(await run(
        page,
        "write",
        "Scene 1",
        "//button[contains(@class,'area-tab') and normalize-space(.)='Write']",
        "xpath",
        WRITE_POINTS,
      )),
    });

    navigation.push({
      label: "binder click: Scene 4",
      ...(await run(
        page,
        "write",
        "Scene 4",
        `[data-row-id="${scenes.made[3].id}"]`,
        "css",
        WRITE_POINTS,
      )),
    });
    navigation.push({
      label: "binder click: Scene 2",
      ...(await run(
        page,
        "write",
        "Scene 2",
        `[data-row-id="${scenes.made[1].id}"]`,
        "css",
        WRITE_POINTS,
      )),
    });

    navigation.push({
      label: "switch back to Wiki: main page",
      ...(await run(
        page,
        "wiki",
        home.title,
        "//button[contains(@class,'area-tab') and normalize-space(.)='Wiki']",
        "xpath",
        WIKI_POINTS,
      )),
    });

    ui = await page.evaluate(() => ({
      userAgent: navigator.userAgent,
      href: location.href,
      width: window.innerWidth,
      height: window.innerHeight,
      resources: performance
        .getEntriesByType("resource")
        .map((entry) => ({
          name: entry.name.split("/").pop() ?? entry.name,
          type: entry.initiatorType,
          ms: entry.duration,
        }))
        .sort((a, b) => b.ms - a.ms)
        .slice(0, 8),
    }));
    report();
  } catch (error) {
    report();
    throw error;
  } finally {
    if (app) await app.kill().catch(() => {});
    workspace.cleanup();
  }
}

main().catch((error) => {
  console.error(error.stack ?? error);
  process.exit(1);
});
