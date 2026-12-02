/**
 * Runs the Linux suite on a private virtual display. Tests can be limited by passing
 * file names, or just will run every e2e/linux suite.
 */

import { spawnSync } from "node:child_process";

const hasXvfb = spawnSync("sh", ["-c", "command -v xwfb-run"], { stdio: "ignore" }).status === 0;
if (!hasXvfb) {
  console.error("Linux end-to-end tests need xwfb-run on your PATH.");
  process.exit(1);
}

const files = process.argv.slice(2);
const testArgs = [
  "--test",
  "--test-concurrency=1",
  "--test-reporter=spec",
  ...(files.length > 0 ? files : ["e2e/linux/*.test.mjs"]),
];
const result = spawnSync("xwfb-run", ["--", process.execPath, ...testArgs], {
  stdio: "inherit",
  env: { ...process.env, LORECRAFT_E2E_XWFB: "1" },
});
process.exit(result.status ?? 1);
