#!/usr/bin/env node
import { spawn, spawnSync } from "node:child_process";
import { appendFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { generateKeyPairSync } from "node:crypto";
import net from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import { chromium } from "playwright-core";

const root = path.resolve(import.meta.dirname, "..");
const convexCli = path.join(root, "node_modules", "convex", "bin", "main.js");
const nextBin = path.join(root, "node_modules", "next", "dist", "bin", "next");
const PRODUCT = { name: "Midnight Silk Blazer", slug: "midnight-silk-blazer" };
const BACKEND_TIMEOUT_MS = 300_000;
const PUSH_TIMEOUT_MS = 180_000;
const STEP_TIMEOUT_MS = 30_000;

const stamp = new Date().toISOString().replace(/[:.]/g, "-");
const evidence = process.env.VERIFY_EVIDENCE_DIR ?? path.join(tmpdir(), "lone-exo-verify", stamp);
mkdirSync(evidence, { recursive: true });
const work = mkdtempSync(path.join(tmpdir(), "lone-exo-convex-"));
const children = [];
const results = [];
let browser;
let page;

try {
  const webPort = await freePort();
  const site = `http://localhost:${webPort}`;

  const convex = await startConvex();
  await waitForLog(convex, /InvalidModules|Convex functions ready!/);
  await setConvexEnv(convex, site);
  await waitForLog(convex, /Convex functions ready!/);
  await convexCommand(["run", "seed:seedDatabase"]);
  record("convex backend pushed and seeded", true, convex.url);

  build(convex.url);
  const web = startWeb(webPort, convex.url);
  await waitForSite(web, site);
  record("web build served", true, site);

  browser = await launchChrome();
  page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  const consoleErrors = [];
  page.on("pageerror", (error) => consoleErrors.push(error.message));
  page.on("console", (message) => appendFileSync(path.join(evidence, "console.log"), `[${message.type()}] ${page.url()} ${message.text()}\n`));

  await step("storefront lists seeded products from Convex", async () => {
    await page.goto(`${site}/`);
    await page.getByText(PRODUCT.name).first().waitFor({ timeout: STEP_TIMEOUT_MS });
    await page.screenshot({ path: path.join(evidence, "1-home.png"), fullPage: true });
  });

  const email = `verify-${Date.now()}@example.com`;
  await step("visitor signs up with email and password", async () => {
    await page.goto(`${site}/auth/signup`);
    await page.locator("#name").fill("Verify Shopper");
    await page.locator("#email").fill(email);
    await page.locator("#password").fill("verify-pass-123");
    await page.locator("#confirmPassword").fill("verify-pass-123");
    await page.locator('button[type="submit"]').click();
    await page.waitForURL(`${site}/`, { timeout: STEP_TIMEOUT_MS });
    await page.screenshot({ path: path.join(evidence, "2-signed-up.png") });
  });

  await step("signed-in shopper adds a product to the cart", async () => {
    await page.goto(`${site}/products/${PRODUCT.slug}`);
    const add = page.getByRole("button", { name: "Add to Cart" });
    await add.waitFor({ timeout: STEP_TIMEOUT_MS });
    await add.click();
    await page.locator('a[href="/cart"] span', { hasText: /^1$/ }).first().waitFor({ timeout: STEP_TIMEOUT_MS });
    await page.screenshot({ path: path.join(evidence, "3-added.png") });
  });

  await step("cart page shows the added product", async () => {
    await page.goto(`${site}/cart`);
    await page.getByRole("link", { name: PRODUCT.name }).first().waitFor({ timeout: STEP_TIMEOUT_MS });
    await page.screenshot({ path: path.join(evidence, "4-cart.png"), fullPage: true });
  });

  record("no uncaught page errors", consoleErrors.length === 0, consoleErrors.join(" | "));
} catch (error) {
  record("harness", false, error.message);
  for (const child of children) {
    console.error(`--- ${child.label} log tail ---\n${child.log.slice(-3000)}`);
  }
} finally {
  await browser?.close().catch(() => {});
  for (const child of children.reverse()) {
    stop(child.process);
  }
  rmSync(work, { recursive: true, force: true, maxRetries: 10, retryDelay: 500 });
}

for (const { name, passed, detail } of results) {
  console.log(`${passed ? "pass" : "FAIL"}  ${name}${detail ? `  (${detail})` : ""}`);
}
console.log(`evidence: ${evidence}`);
process.exit(results.length > 0 && results.every((r) => r.passed) ? 0 : 1);

function record(name, passed, detail = "") {
  results.push({ name, passed, detail });
}

async function step(name, action) {
  try {
    await action();
    record(name, true);
  } catch (error) {
    record(name, false, error.message.split("\n")[0]);
    await page?.screenshot({ path: path.join(evidence, "failure.png"), fullPage: true }).catch(() => {});
    throw new Error(`step failed: ${name}`);
  }
}

function cleanEnv(extra = {}) {
  const env = { ...process.env, ...extra };
  for (const key of ["CONVEX_DEPLOYMENT", "CONVEX_URL", "CONVEX_SITE_URL", "CONVEX_DEPLOY_KEY", "CONVEX_SELF_HOSTED_URL", "CONVEX_SELF_HOSTED_ADMIN_KEY"]) {
    delete env[key];
  }
  return { ...env, CONVEX_AGENT_MODE: "anonymous", NEXT_TELEMETRY_DISABLED: "1" };
}

function track(label, child) {
  const entry = { label, process: child, log: "" };
  child.stdout?.on("data", (chunk) => (entry.log += chunk));
  child.stderr?.on("data", (chunk) => (entry.log += chunk));
  children.push(entry);
  return entry;
}

async function startConvex() {
  cpSync(path.join(root, "convex"), path.join(work, "convex"), { recursive: true });
  const version = JSON.parse(readFileSync(path.join(root, "node_modules", "convex", "package.json"), "utf8")).version;
  writeFileSync(path.join(work, "package.json"), JSON.stringify({ name: "lone-exo-verify", private: true, dependencies: { convex: version } }));
  symlinkSync(path.join(root, "node_modules"), path.join(work, "node_modules"), "junction");
  const dev = track(
    "convex dev",
    spawn(process.execPath, [convexCli, "dev", "--typecheck", "disable", "--tail-logs", "disable"], {
      cwd: work,
      env: cleanEnv(),
      stdio: ["ignore", "pipe", "pipe"],
      detached: process.platform !== "win32",
    }),
  );
  const envFile = path.join(work, ".env.local");
  const deadline = Date.now() + BACKEND_TIMEOUT_MS;
  while (Date.now() < deadline) {
    if (dev.process.exitCode !== null) {
      throw new Error(`convex dev exited with code ${dev.process.exitCode}`);
    }
    if (existsSync(envFile)) {
      const vars = Object.fromEntries(
        readFileSync(envFile, "utf8")
          .split(/\r?\n/)
          .filter((line) => line.includes("="))
          .map((line) => [line.slice(0, line.indexOf("=")), line.slice(line.indexOf("=") + 1)]),
      );
      if (vars.CONVEX_URL && (await reachable(`${vars.CONVEX_URL}/version`))) {
        return { dev, url: vars.CONVEX_URL, siteUrl: vars.CONVEX_SITE_URL };
      }
    }
    await sleep(500);
  }
  throw new Error(`local Convex backend did not start within ${BACKEND_TIMEOUT_MS / 1000}s`);
}

async function setConvexEnv(convex, site) {
  const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const pem = privateKey.export({ type: "pkcs8", format: "pem" }).trimEnd().replace(/\n/g, " ");
  const jwks = JSON.stringify({ keys: [{ use: "sig", ...publicKey.export({ format: "jwk" }) }] });
  const vars = {
    STRIPE_SECRET_KEY: "unused-by-verify",
    NEXT_CONVEX_SITE_URL: convex.siteUrl,
    SITE_URL: site,
    JWKS: jwks,
    JWT_PRIVATE_KEY: pem,
  };
  for (const [name, value] of Object.entries(vars)) {
    await retry(() => convexCommand(["env", "set", name, "--", value]));
  }
}

async function retry(action, attempts = 5) {
  for (let attempt = 1; ; attempt++) {
    try {
      return action();
    } catch (error) {
      if (attempt === attempts) {
        throw error;
      }
      await sleep(1000);
    }
  }
}

async function waitForLog(convex, pattern) {
  const deadline = Date.now() + PUSH_TIMEOUT_MS;
  while (Date.now() < deadline) {
    if (pattern.test(convex.dev.log)) {
      return;
    }
    if (convex.dev.process.exitCode !== null) {
      throw new Error(`convex dev exited with code ${convex.dev.process.exitCode}`);
    }
    await sleep(500);
  }
  throw new Error(`convex dev did not log ${pattern} within ${PUSH_TIMEOUT_MS / 1000}s`);
}

function convexCommand(args) {
  const result = spawnSync(process.execPath, [convexCli, ...args], { cwd: work, env: cleanEnv(), encoding: "utf8" });
  if (result.status !== 0) {
    throw new Error(`convex ${args.slice(0, 2).join(" ")} failed: ${(result.stderr || result.stdout).trim().split("\n").pop()}`);
  }
  return result.stdout;
}

function build(convexUrl) {
  const result = spawnSync(process.execPath, [nextBin, "build"], {
    cwd: path.join(root, "web"),
    env: cleanEnv({ NEXT_PUBLIC_CONVEX_URL: convexUrl }),
    encoding: "utf8",
  });
  if (result.status !== 0) {
    throw new Error(`next build failed:\n${(result.stdout + result.stderr).slice(-3000)}`);
  }
}

function startWeb(port, convexUrl) {
  return track(
    "next start",
    spawn(process.execPath, [nextBin, "start", "--port", String(port), "--hostname", "localhost"], {
      cwd: path.join(root, "web"),
      env: cleanEnv({ NEXT_PUBLIC_CONVEX_URL: convexUrl }),
      stdio: ["ignore", "pipe", "pipe"],
      detached: process.platform !== "win32",
    }),
  );
}

async function waitForSite(web, site) {
  const deadline = Date.now() + STEP_TIMEOUT_MS * 2;
  while (Date.now() < deadline) {
    if (web.process.exitCode !== null) {
      throw new Error(`next start exited with code ${web.process.exitCode}`);
    }
    if (await reachable(`${site}/`)) {
      return;
    }
    await sleep(250);
  }
  throw new Error(`${site} did not respond`);
}

function launchChrome() {
  const candidates = [
    process.env.CHROME,
    "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/usr/bin/google-chrome",
  ].filter(Boolean);
  const executablePath = candidates.find((candidate) => existsSync(candidate));
  if (!executablePath) {
    throw new Error("Chrome not found: set CHROME to its executable path");
  }
  return chromium.launch({ executablePath, headless: true });
}

async function reachable(url) {
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(2000) });
    return response.ok;
  } catch {
    return false;
  }
}

function freePort() {
  return new Promise((resolve, reject) => {
    const probe = net.createServer();
    probe.once("error", reject);
    probe.listen(0, "127.0.0.1", () => {
      const { port } = probe.address();
      probe.close(() => resolve(port));
    });
  });
}

function stop(child) {
  if (child.exitCode !== null) {
    return;
  }
  if (process.platform === "win32") {
    spawnSync("taskkill", ["/pid", String(child.pid), "/t", "/f"], { stdio: "ignore" });
  } else {
    process.kill(-child.pid, "SIGTERM");
  }
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
