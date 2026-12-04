import * as api from "../lib/api";
import type { Page } from "../lib/types";

const MAX_PAGES = 16;

const primed = new Map<string, Page>();
const recent = new Map<string, Page>();

function keep(map: Map<string, Page>, page: Page) {
  map.delete(page.id);
  map.set(page.id, page);
  if (map.size <= MAX_PAGES) return;
  const oldest = map.keys().next().value;
  if (oldest !== undefined) map.delete(oldest);
}

export function primePage(page: Page) {
  keep(primed, page);
}

export function takePrimedPage(id: string): Page | null {
  const page = primed.get(id) ?? null;
  primed.delete(id);
  return page;
}

export function cachedPage(id: string): Page | undefined {
  const page = recent.get(id);
  if (page) keep(recent, page);
  return page;
}

export function rememberPage(page: Page) {
  keep(recent, page);
}

const prefetches = new Map<string, Promise<void>>();

// Used on cursor hover
export function prefetchPage(id: string): Promise<void> {
  if (primed.has(id)) return Promise.resolve();
  const running = prefetches.get(id);
  if (running) return running;
  const read = api.pages
    .get(id)
    .then((page) => {
      if (!primed.has(page.id)) primePage(page);
    })
    .catch(() => {})
    .finally(() => prefetches.delete(id));
  prefetches.set(id, read);
  return read;
}

export function clearPages() {
  primed.clear();
  recent.clear();
  prefetches.clear();
}
