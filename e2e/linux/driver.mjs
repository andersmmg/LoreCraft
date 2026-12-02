/**
 * Linux end-to-end harness using WebKitWebDriver and
 * tauri-driver.
 *
 * Build first with `npm run app:debug`.
 */

import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
export const ARTIFACTS = join(ROOT, "e2e", "artifacts");
const ELEMENT = "element-6066-11e4-a52e-4f735466cecf";

const mods = {
  Alt: "\uE00A",
  Control: "\uE009",
  Meta: "\uE03D",
  Shift: "\uE008",
};

const keys = {
  ArrowDown: "\uE015",
  ArrowLeft: "\uE012",
  ArrowRight: "\uE014",
  ArrowUp: "\uE013",
  Backspace: "\uE003",
  Delete: "\uE017",
  End: "\uE010",
  Enter: "\uE007",
  Escape: "\uE00C",
  Home: "\uE011",
  PageDown: "\uE00F",
  PageUp: "\uE00E",
  Space: " ",
  Tab: "\uE004",
};

const sleep = (ms) => new Promise((done) => setTimeout(done, ms));

function keySequence(combo) {
  return combo
    .split("+")
    .map((part) => mods[part] ?? keys[part] ?? part)
    .join("");
}

function xpathLiteral(text) {
  if (!text.includes("'")) return `'${text}'`;
  if (!text.includes('"')) return `"${text}"`;
  return `concat(${text
    .split("'")
    .map((piece) => `'${piece}'`)
    .join(`, '"', `)})`;
}

function findBinary() {
  const candidates = [
    process.env.LORECRAFT_EXE,
    join(ROOT, "src-tauri", "target", "debug", "lorecraft"),
    join(ROOT, ".build", "target", "debug", "lorecraft"),
  ].filter(Boolean);
  const found = candidates.find((path) => existsSync(path));
  if (!found)
    throw new Error(`No built app. Run "npm run app:debug". Looked in:\n${candidates.join("\n")}`);
  return found;
}

function tool(name, fix) {
  const result = spawnSync("sh", ["-c", `command -v ${name}`], { stdio: "ignore" });
  if (result.status !== 0) throw new Error(`Linux end-to-end tests need ${name}. ${fix}`);
}

function freePort() {
  return new Promise((done, fail) => {
    const server = createServer();
    server.unref();
    server.on("error", fail);
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address();
      server.close(() => done(port));
    });
  });
}

async function httpJson(base, method, path, body) {
  const res = await fetch(base + path, {
    method,
    headers: body === undefined ? undefined : { "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(60_000),
  });
  const text = await res.text();
  let payload = null;
  try {
    payload = text ? JSON.parse(text) : null;
  } catch {
    throw new Error(`${method} ${path} returned ${res.status}: ${text.slice(0, 300)}`);
  }
  if (!res.ok || payload?.value?.error) {
    const detail = payload?.value?.message ?? payload?.value?.error ?? text.slice(0, 300);
    throw new Error(`${method} ${path} returned ${res.status}: ${detail}`);
  }
  return payload?.value;
}

export function createWorkspace() {
  const root = mkdtempSync(join(tmpdir(), "lorecraft-linux-e2e-"));
  return {
    root,
    dataDir: join(root, "data"),
    file: (name) => join(root, name),
    cleanup: () => {
      for (let attempt = 0; attempt < 20; attempt += 1) {
        try {
          rmSync(root, { recursive: true, force: true });
          return;
        } catch {
          Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 100);
        }
      }
    },
  };
}

export async function launch(workspace, { env: extraEnv = {} } = {}) {
  tool("tauri-driver", 'Install it with "cargo install tauri-driver --locked".');
  tool(
    "WebKitWebDriver",
    "Install the WebKit driver package for your distribution, such as webkit2gtk-driver.",
  );
  if (!process.env.LORECRAFT_E2E_XWFB) {
    throw new Error(
      'Run the Linux suite through "npm run e2e:linux", which uses xwfb-run so it cannot open windows on your desktop.',
    );
  }
  if (!process.env.DISPLAY) {
    throw new Error(
      'The virtual display is missing. Run the Linux suite through "npm run e2e:linux".',
    );
  }

  const binary = findBinary();
  const port = await freePort();
  const nativePort = await freePort();
  const child = spawn(
    "tauri-driver",
    ["--port", String(port), "--native-port", String(nativePort)],
    {
      env: {
        ...process.env,
        LORECRAFT_E2E: "1",
        LORECRAFT_E2E_NO_PDF: "1",
        LORECRAFT_DATA_DIR: workspace.dataDir,
        ...extraEnv,
      },
      stdio: ["ignore", "ignore", "pipe"],
      detached: true,
    },
  );
  let said = "";
  child.stderr.on("data", (chunk) => {
    said = (said + chunk).slice(-4000);
  });
  let exited = false;
  child.on("exit", () => {
    exited = true;
  });

  const base = `http://127.0.0.1:${port}`;
  try {
    const start = Date.now();
    for (;;) {
      if (exited) throw new Error(`tauri-driver exited during startup: ${said.trim()}`);
      try {
        await httpJson(base, "GET", "/status");
        break;
      } catch (error) {
        if (Date.now() - start > 20_000) throw error;
        await sleep(150);
      }
    }

    const created = await httpJson(base, "POST", "/session", {
      capabilities: {
        alwaysMatch: {
          browserName: "wry",
          "tauri:options": { application: binary },
        },
      },
    });
    const sessionId = created.sessionId;
    const appPid = created.capabilities?.["webkit:processID"];
    const page = new Page(base, sessionId);

    const alive = () => {
      if (!appPid) return !exited;
      try {
        process.kill(appPid, 0);
        return true;
      } catch {
        return false;
      }
    };
    const killTree = (signal) => {
      try {
        process.kill(-child.pid, signal);
      } catch {
        try {
          child.kill(signal);
        } catch {
          // Already gone.
        }
      }
    };
    const stopDriver = () => {
      if (!exited) killTree("SIGTERM");
    };

    return {
      page,
      rpc: (method, params) => page.rpc(method, params),
      screenshot: (name) => page.screenshot(name),
      get exited() {
        return !alive();
      },
      alive,
      async waitForExit(timeout = 15_000) {
        const start = Date.now();
        while (alive()) {
          if (Date.now() - start > timeout)
            throw new Error("Timed out waiting for the app to exit");
          await sleep(100);
        }
        stopDriver();
      },
      async crash() {
        if (appPid) {
          try {
            process.kill(appPid, "SIGKILL");
          } catch {
            // Already gone.
          }
        }
        killTree("SIGKILL");
        for (let waited = 0; waited < 50 && (!exited || alive()); waited += 1) await sleep(100);
      },
      async kill() {
        await httpJson(base, "DELETE", `/session/${sessionId}`).catch(() => {});
        if (appPid) {
          try {
            process.kill(appPid, "SIGTERM");
          } catch {
            // Already gone.
          }
        }
        stopDriver();
        for (let waited = 0; waited < 50 && !exited; waited += 1) await sleep(100);
        if (!exited) killTree("SIGKILL");
      },
    };
  } catch (error) {
    child.kill("SIGKILL");
    throw new Error(`${error.message}${said.trim() ? `\n${said.trim()}` : ""}`);
  }
}

class Page {
  constructor(base, sessionId) {
    this.base = base;
    this.sessionId = sessionId;
  }

  command(method, path, body) {
    return httpJson(this.base, method, `/session/${this.sessionId}${path}`, body);
  }

  async execute(script, args = []) {
    return this.command("POST", "/execute/sync", { script, args });
  }

  async evaluate(fn, ...args) {
    const script = `const cb = arguments[arguments.length - 1];
      Promise.resolve((${fn}).apply(null, Array.from(arguments).slice(0, -1)))
        .then((value) => cb(value), (error) => cb({ __error: String(error?.stack ?? error) }));`;
    const value = await this.command("POST", "/execute/async", { script, args });
    if (value && typeof value === "object" && "__error" in value) throw new Error(value.__error);
    return value;
  }

  async rpc(method, params) {
    const value = await this.evaluate(
      async (name, payload) => {
        try {
          return await window.__TAURI_INTERNALS__.invoke("rpc", {
            method: name,
            params: payload ?? null,
          });
        } catch (error) {
          return { __rpcError: String(error?.message ?? error) };
        }
      },
      method,
      params ?? null,
    );
    if (value && typeof value === "object" && "__rpcError" in value)
      throw new Error(value.__rpcError);
    return value;
  }

  async find(selector, using = "css selector") {
    const value = await this.command("POST", "/element", { using, value: selector });
    return value[ELEMENT];
  }

  findXPath(xpath) {
    return this.find(xpath, "xpath");
  }

  async findAll(selector, using = "css selector") {
    const value = await this.command("POST", "/elements", { using, value: selector });
    return value.map((element) => element[ELEMENT]);
  }

  async waitFor(selector, using = "css selector", timeout = 10_000) {
    const start = Date.now();
    for (;;) {
      try {
        return await this.find(selector, using);
      } catch (error) {
        if (Date.now() - start > timeout) throw error;
        await sleep(100);
      }
    }
  }

  async waitForGone(selector, timeout = 10_000) {
    const start = Date.now();
    for (;;) {
      if ((await this.findAll(selector)).length === 0) return;
      if (Date.now() - start > timeout) throw new Error(`Timed out waiting for ${selector} to go`);
      await sleep(100);
    }
  }

  async waitForHeading(name, timeout = 10_000) {
    return this.waitFor(
      `//h1[normalize-space(.)=${xpathLiteral(name)}] | //h2[normalize-space(.)=${xpathLiteral(name)}]`,
      "xpath",
      timeout,
    );
  }

  async waitForText(text, timeout = 10_000) {
    return this.waitForFunction(
      (wanted) => document.body.innerText.includes(wanted),
      [text],
      timeout,
      `"${text}" to appear`,
    );
  }

  async waitForFunction(fn, args = [], timeout = 10_000, label = "the condition") {
    const start = Date.now();
    for (;;) {
      if (await this.evaluate(fn, ...args)) return;
      if (Date.now() - start > timeout) throw new Error(`Timed out waiting for ${label}`);
      await sleep(100);
    }
  }

  async clickElement(elementId) {
    await this.execute('arguments[0].scrollIntoView({ block: "center", inline: "center" });', [
      { [ELEMENT]: elementId },
    ]);
    await this.command("POST", `/element/${elementId}/click`, {});
  }

  async retryStale(action) {
    for (let attempt = 0; ; attempt += 1) {
      try {
        return await action();
      } catch (error) {
        if (attempt >= 3 || !/not found|stale|no such element/i.test(error.message)) throw error;
        await sleep(150);
      }
    }
  }

  async click(selector, using = "css selector") {
    await this.retryStale(async () => this.clickElement(await this.waitFor(selector, using)));
  }

  async clickXPath(xpath) {
    await this.click(xpath, "xpath");
  }

  async clickButton(name) {
    await this.clickXPath(`//button[normalize-space(.)=${xpathLiteral(name)}]`);
  }

  async typeElement(elementId, text) {
    await this.command("POST", `/element/${elementId}/value`, { text });
  }

  async type(selector, text) {
    await this.retryStale(async () => {
      const elementId = await this.waitFor(selector);
      await this.clickElement(elementId);
      await this.typeElement(await this.waitFor(selector), text);
    });
  }

  async fill(selector, text) {
    await this.retryStale(async () => {
      await this.clickElement(await this.waitFor(selector));
      const elementId = await this.waitFor(selector);
      await this.command("POST", `/element/${elementId}/clear`, {});
      await this.typeElement(elementId, text);
    });
  }

  async activeElement() {
    const value = await this.execute("return document.activeElement;");
    return value[ELEMENT];
  }

  typeFocused(text) {
    return this.activeElement().then((elementId) => this.typeElement(elementId, text));
  }

  pressFocused(combo) {
    return this.activeElement().then((elementId) =>
      this.typeElement(elementId, keySequence(combo)),
    );
  }

  async text(selector) {
    return this.command("GET", `/element/${await this.waitFor(selector)}/text`);
  }

  async count(selector, using = "css selector") {
    return (await this.findAll(selector, using)).length;
  }

  async inputValue(selector) {
    return this.command("GET", `/element/${await this.waitFor(selector)}/property/value`);
  }

  async attribute(selector, name) {
    return this.command("GET", `/element/${await this.waitFor(selector)}/attribute/${name}`);
  }

  async reload() {
    await this.command("POST", "/refresh", {});
  }

  collectErrors() {
    return this.evaluate(() => {
      window.__linuxE2eErrors = [];
      window.addEventListener("error", (event) => {
        window.__linuxE2eErrors.push(String(event.error?.stack ?? event.message));
      });
      window.addEventListener("unhandledrejection", (event) => {
        window.__linuxE2eErrors.push(String(event.reason?.stack ?? event.reason));
      });
    });
  }

  errors() {
    return this.evaluate(() => window.__linuxE2eErrors ?? []);
  }

  async screenshot(name) {
    const data = await this.command("GET", "/screenshot");
    mkdirSync(ARTIFACTS, { recursive: true });
    const path = join(ARTIFACTS, `linux-${name}.png`);
    writeFileSync(path, Buffer.from(data, "base64"));
    return path;
  }
}

export { xpathLiteral };

export async function createProject(page, name = "Test World") {
  await page.clickButton("New project");
  await page.fill("input", name);
  await page.clickButton("Create");
  await page.waitFor(".topbar");
}

export async function waitUntil(fn, timeout = 10_000, label = "the condition") {
  const start = Date.now();
  for (;;) {
    if (await fn()) return;
    if (Date.now() - start > timeout) throw new Error(`Timed out waiting for ${label}`);
    await sleep(100);
  }
}
