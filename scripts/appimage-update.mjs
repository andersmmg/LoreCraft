#!/usr/bin/env node
/**
 * Makes a built AppImage updateable with AppImageUpdate and similar tools.
 *
 *   node scripts/appimage-update.mjs --repo owner/name --tag v1.2.3 path/to/Yunus_1.2.3_amd64.AppImage
 *
 * An AppImage type-2 runtime reserves a 1 KiB `.upd_info` ELF section for one update
 * information string. Tauri leaves it empty. This fills it with
 * `gh-releases-zsync|owner|name|latest|Yunus_*_amd64.AppImage.zsync`, then writes the
 * matching `.zsync` file beside the AppImage from the patched bytes. The version in the
 * file name becomes `*` so every release points at the same pattern.
 *
 * Needs the `zsync` package (zsyncmake) on Linux. See docs/RELEASING.md and
 * https://docs.appimage.org/packaging-guide/optional/updates.html
 */

import { execFileSync } from "node:child_process";
import {
  closeSync,
  existsSync,
  openSync,
  readFileSync,
  readSync,
  rmSync,
  statSync,
  writeSync,
} from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");

function option(name) {
  const at = process.argv.indexOf(name);
  return at >= 0 ? process.argv[at + 1] : undefined;
}

/** Reads an ELF header or section header field, in the file's own byte order. */
function field(buffer, offset, size, littleEndian) {
  if (size === 2) return littleEndian ? buffer.readUInt16LE(offset) : buffer.readUInt16BE(offset);
  if (size === 4) return littleEndian ? buffer.readUInt32LE(offset) : buffer.readUInt32BE(offset);
  const value = littleEndian ? buffer.readBigUInt64LE(offset) : buffer.readBigUInt64BE(offset);
  if (value > BigInt(Number.MAX_SAFE_INTEGER)) throw new Error("ELF field is too large.");
  return Number(value);
}

/** The file offset and size of one named ELF section. */
export function elfSection(path, name) {
  const fd = openSync(path, "r");
  try {
    const fileSize = statSync(path).size;
    const header = Buffer.alloc(64);
    if (readSync(fd, header, 0, header.length, 0) < 52)
      throw new Error("File is too short to be an ELF.");
    if (header[0] !== 0x7f || header[1] !== 0x45 || header[2] !== 0x4c || header[3] !== 0x46) {
      throw new Error("Not an ELF file.");
    }
    const bits = header[4] === 2 ? 64 : header[4] === 1 ? 32 : 0;
    if (!bits) throw new Error("Unknown ELF class.");
    if (header[5] !== 1 && header[5] !== 2) throw new Error("Unknown ELF byte order.");
    const littleEndian = header[5] === 1;
    const shoff =
      bits === 64 ? field(header, 0x28, 8, littleEndian) : field(header, 0x20, 4, littleEndian);
    const shentsize = field(header, bits === 64 ? 0x3a : 0x2e, 2, littleEndian);
    const shnum = field(header, bits === 64 ? 0x3c : 0x30, 2, littleEndian);
    const shstrndx = field(header, bits === 64 ? 0x3e : 0x32, 2, littleEndian);
    const readEntry = (index) => {
      const buffer = Buffer.alloc(shentsize);
      if (readSync(fd, buffer, 0, shentsize, shoff + index * shentsize) < shentsize) {
        throw new Error("ELF section header is outside the file.");
      }
      return buffer;
    };
    const sectionAt = (index) => {
      const entry = readEntry(index);
      return {
        name: field(entry, 0, 4, littleEndian),
        offset: bits === 64 ? field(entry, 24, 8, littleEndian) : field(entry, 16, 4, littleEndian),
        size: bits === 64 ? field(entry, 32, 8, littleEndian) : field(entry, 20, 4, littleEndian),
      };
    };
    if (!shoff || !shnum || shstrndx >= shnum) throw new Error("ELF has no section table.");
    const strings = sectionAt(shstrndx);
    if (strings.offset + strings.size > fileSize)
      throw new Error("ELF string table is outside the file.");
    const names = Buffer.alloc(strings.size);
    readSync(fd, names, 0, names.length, strings.offset);
    for (let index = 0; index < shnum; index++) {
      const section = sectionAt(index);
      if (section.name >= names.length) continue;
      const end = names.indexOf(0, section.name);
      if (end < 0 || names.toString("utf8", section.name, end) !== name) continue;
      if (section.offset + section.size > fileSize) {
        throw new Error(`ELF section ${name} is outside the file.`);
      }
      return { offset: section.offset, size: section.size };
    }
    return null;
  } finally {
    closeSync(fd);
  }
}

/** Writes the update information into the reserved section and checks it reads back. */
function embed(path, updateInformation) {
  const section = elfSection(path, ".upd_info");
  if (!section) throw new Error("No .upd_info section. Is this an AppImage type-2 runtime?");
  if (section.size === 0) throw new Error("The .upd_info section is empty.");
  if (Buffer.byteLength(updateInformation) + 1 > section.size) {
    throw new Error(
      `Update information is ${Buffer.byteLength(updateInformation)} bytes and does not fit in .upd_info (${section.size} bytes).`,
    );
  }
  const data = Buffer.alloc(section.size);
  data.write(updateInformation, "utf8");
  const fd = openSync(path, "r+");
  try {
    writeSync(fd, data, 0, data.length, section.offset);
    const check = Buffer.alloc(section.size);
    readSync(fd, check, 0, check.length, section.offset);
    if (!check.equals(data)) throw new Error("The .upd_info section did not read back as written.");
  } finally {
    closeSync(fd);
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const repo = option("--repo") ?? process.env.GITHUB_REPOSITORY;
  const appimage = process.argv.at(-1);
  const version = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8")).version;
  let tag = option("--tag") || `v${version}`;
  if (!tag.startsWith("v")) tag = `v${tag}`;
  if (!repo || !/^[A-Za-z0-9._-]+\/[A-Za-z0-9._-]+$/.test(repo)) {
    console.error("Pass --repo owner/name (for example --repo andersmmg/Yunus).");
    process.exit(2);
  }
  if (!appimage || appimage.startsWith("--") || !existsSync(appimage)) {
    console.error("Pass the path to the built .AppImage.");
    process.exit(2);
  }
  const file = resolve(appimage);
  const base = basename(file);
  const at = `_${version}_`;
  if (!base.includes(at)) {
    console.error(
      `The AppImage name "${base}" does not contain "${at}", so its update pattern cannot be made.`,
    );
    process.exit(1);
  }
  const [owner, name] = repo.split("/");
  const all = `${base.replace(at, "_*_")}.zsync`;
  const updateInformation = `gh-releases-zsync|${owner}|${name}|latest|${all}`;
  try {
    embed(file, updateInformation);
    const zsync = `${file}.zsync`;
    rmSync(zsync, { force: true });
    execFileSync(
      "zsyncmake",
      ["-u", `https://github.com/${repo}/releases/download/${tag}/${base}`, "-o", zsync, file],
      { stdio: "inherit", env: { ...process.env, LC_ALL: "C" } },
    );
    if (!existsSync(zsync) || statSync(zsync).size === 0) {
      throw new Error("zsyncmake did not write a zsync file.");
    }
    console.log(`Embedded update information: ${updateInformation}`);
    console.log(`Wrote ${zsync}`);
  } catch (error) {
    console.error(
      error.code === "ENOENT"
        ? "zsyncmake was not found. Install the zsync package."
        : error.message,
    );
    process.exit(1);
  }
}
