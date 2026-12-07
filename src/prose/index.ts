/** Prose checks with no AI, and reading aloud. */

import "../styles/prosecheck.scss";

export { ProsePanelHost } from "./ProsePanel";
export { registerProse } from "./register";
export { setProseOpen, useProse } from "./store";
export { analyze, segmentsFromDoc, type ProseReport } from "./analyze";
