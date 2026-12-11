import { chromium, expect, test, type BrowserContext } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync, chmodSync, mkdirSync, rmSync } from "node:fs";
import { createServer, type Server } from "node:http";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const ROOT = resolve(".");
const DIST = join(ROOT, "dist");
const FAKE = join(ROOT, "helper/tests/fake_claude.py");
let server: Server;
let base = "";

test.beforeAll(async () => {
  const pages: Record<string, string> = {
    "/signup": readFileSync(join(ROOT, "tests/fixtures/pages/signup-checkbox.html"), "utf8"),
    "/terms": readFileSync(join(ROOT, "tests/fixtures/pages/terms-page.html"), "utf8"),
  };
  server = createServer((req, res) => {
    const body = pages[req.url ?? ""];
    res.writeHead(body ? 200 : 404, { "content-type": "text/html; charset=utf-8" });
    res.end(body ?? "not found");
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  const addr = server.address();
  base = `http://127.0.0.1:${typeof addr === "object" && addr ? addr.port : 0}`;
});

test.afterAll(() => server.close());

function installHelper(userDataDir: string, work: string) {
  const bin = join(work, "bin");
  mkdirSync(bin, { recursive: true });
  // Stand-in `claude`: always answers with one high finding.
  writeFileSync(join(bin, "claude"), `#!/bin/bash\nFAKE_MODE=ok exec python3 "${FAKE}" "$@"\n`);
  chmodSync(join(bin, "claude"), 0o755);
  execFileSync("bash", [join(ROOT, "helper/install.sh")], {
    env: {
      ...process.env,
      PATH: `${bin}:${process.env.PATH}`,
      INSTALL_DIR: join(work, "helper"),
      NATIVE_HOSTS_DIRS: join(userDataDir, "NativeMessagingHosts"),
    },
  });
}

async function launch(userDataDir: string): Promise<BrowserContext> {
  return chromium.launchPersistentContext(userDataDir, {
    channel: "chromium",
    args: [`--disable-extensions-except=${DIST}`, `--load-extension=${DIST}`],
  });
}

const panelText = (ctx: BrowserContext, page = ctx.pages()[0]) =>
  page.evaluate(() => document.querySelector("[data-tc-warner]")?.shadowRoot?.textContent ?? "");

test("sign-up page shows the money trap found by Claude Code", async () => {
  const work = mkdtempSync(join(tmpdir(), "tcw-e2e-"));
  const userDataDir = join(work, "profile");
  installHelper(userDataDir, work);
  const ctx = await launch(userDataDir);
  try {
    const page = await ctx.newPage();
    await page.goto(`${base}/signup`);
    await expect.poll(() => panelText(ctx, page), { timeout: 20_000 })
      .toContain("If you can't deliver a ticket you sold");
    expect(await panelText(ctx, page)).toContain("up to 300% of the ticket price");
  } finally {
    await ctx.close();
    rmSync(work, { recursive: true, force: true });
  }
});

test("without the helper, the panel offers Check with Claude", async () => {
  const work = mkdtempSync(join(tmpdir(), "tcw-e2e-"));
  const ctx = await launch(join(work, "profile"));
  try {
    const page = await ctx.newPage();
    await page.goto(`${base}/signup`);
    await expect.poll(() => panelText(ctx, page), { timeout: 20_000 }).toContain("Check with Claude");
    expect(await panelText(ctx, page)).toContain("./helper/install.sh");
  } finally {
    await ctx.close();
    rmSync(work, { recursive: true, force: true });
  }
});
