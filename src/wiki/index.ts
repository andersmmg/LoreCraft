import "../styles/wiki.scss";

export * from "./views";
export { registerWiki } from "./register";
export { clearPages, prefetchPage } from "./pageCache";
export { allPageTypes, usePageTypes } from "./pageTypes";
export type { PageTemplate } from "./templates";
