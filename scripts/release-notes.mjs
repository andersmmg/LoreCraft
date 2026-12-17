#!/usr/bin/env node
/**
 * Turns a version's section of CHANGELOG.md into the GitHub release body.
 *
 *   node scripts/release-notes.mjs              the notes for package.json's version
 *   node scripts/release-notes.mjs --tag v1.2.3  the notes for that tag's version
 *
 * The body has the notes under "## Changes", followed by the install and code-signing
 * notes every release carries. It is written to stdout and nothing else, so the release
 * workflow can capture it. See docs/RELEASING.md.
 */

import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");

export const FOOTER = `See the assets below to install. SHA256SUMS.txt lists each file's SHA-256, to check a download with \`sha256sum -c SHA256SUMS.txt --ignore-missing\` or PowerShell's \`Get-FileHash\`.

These builds are not code signed yet. Windows may show a SmartScreen warning: choose "More info", then "Run anyway".`;

/** The lines under `## <version>` in a changelog, up to the next version heading. */
export function notesFor(changelog, version) {
  const lines = changelog.replace(/\r\n/g, "\n").split("\n");
  const heading = `## ${version}`;
  const start = lines.findIndex((line) => line.trim() === heading);
  if (start < 0) return null;
  const next = lines.findIndex((line, index) => index > start && /^##\s+/.test(line));
  return lines
    .slice(start + 1, next < 0 ? lines.length : next)
    .join("\n")
    .trim();
}

export function releaseBody(changelog, version) {
  const notes = notesFor(changelog, version);
  if (!notes) throw new Error(`CHANGELOG.md has no notes under "${`## ${version}`}".`);
  return `## Changes\n\n${notes}\n\n${FOOTER}\n`;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const pkg = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8"));
  const at = process.argv.indexOf("--tag");
  let version = pkg.version;
  if (at !== -1) {
    const tag = process.argv[at + 1];
    if (!tag) {
      console.error("--tag needs a tag, such as --tag v1.2.3");
      process.exit(2);
    }
    const named = tag.replace(/^refs\/tags\//, "").replace(/^v/, "");
    if (named !== pkg.version) {
      console.error(`The tag ${tag} does not match version ${pkg.version}.`);
      process.exit(1);
    }
  }
  try {
    process.stdout.write(releaseBody(readFileSync(join(ROOT, "CHANGELOG.md"), "utf8"), version));
  } catch (error) {
    console.error(error.message);
    process.exit(1);
  }
}
