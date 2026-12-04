import { beforeEach, describe, expect, it, vi } from "vitest";

import type { Page } from "../lib/types";
import * as cache from "./pageCache";

const { get } = vi.hoisted(() => ({ get: vi.fn() }));

vi.mock("../lib/api", () => ({ pages: { get } }));

function page(id: string, text = id): Page {
  return {
    id,
    title: id,
    pageType: "article",
    status: "canon",
    summary: "",
    wordCount: 1,
    isHome: false,
    revealNodeId: null,
    createdAt: "2026-01-01T00:00:00Z",
    updatedAt: "2026-01-01T00:00:00Z",
    deletedAt: null,
    aliases: [],
    categories: [],
    infobox: { fields: [] },
    content: {
      type: "doc",
      content: [{ type: "paragraph", content: [{ type: "text", text }] }],
    },
    notes: null,
  };
}

beforeEach(() => {
  cache.clearPages();
  get.mockReset();
});

describe("page cache", () => {
  it("opens a primed page once", () => {
    const held = page("a");
    cache.primePage(held);
    expect(cache.takePrimedPage("a")).toBe(held);
    expect(cache.takePrimedPage("a")).toBeNull();
  });

  it("keeps a page a tab showed for coming back to it", () => {
    cache.rememberPage(page("a", "shown first"));
    expect(cache.cachedPage("a")?.content).toMatchObject({
      content: [{ content: [{ text: "shown first" }] }],
    });
  });

  it("holds no more than its limit, dropping the oldest", () => {
    for (let i = 0; i < 17; i += 1) cache.rememberPage(page(`p${i}`));
    expect(cache.cachedPage("p0")).toBeUndefined();
    expect(cache.cachedPage("p1")).toBeDefined();
    expect(cache.cachedPage("p16")).toBeDefined();
  });

  it("reads a page once for repeated prefetches", async () => {
    get.mockResolvedValue(page("a"));
    await Promise.all([cache.prefetchPage("a"), cache.prefetchPage("a")]);
    expect(get).toHaveBeenCalledTimes(1);
    expect(cache.takePrimedPage("a")?.id).toBe("a");
  });

  it("does not read a page it already holds", async () => {
    const held = page("a", "newer");
    cache.primePage(held);
    get.mockResolvedValue(page("a", "older"));
    await cache.prefetchPage("a");
    expect(get).not.toHaveBeenCalled();
    expect(cache.takePrimedPage("a")).toBe(held);
  });

  it("fails quietly when a prefetched page cannot be read", async () => {
    get.mockRejectedValue(new Error("gone"));
    await expect(cache.prefetchPage("a")).resolves.toBeUndefined();
    expect(cache.takePrimedPage("a")).toBeNull();
  });
});
