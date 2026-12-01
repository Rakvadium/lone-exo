#!/usr/bin/env node
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const PASSED = 0;
const FAILED = 10;
const NO_MATCH = 11;
const SETUP = 12;

const root = path.resolve(import.meta.dirname, "..");
const [mode, file, name] = process.argv.slice(2);
if (!["only", "except"].includes(mode) || !file || !name) {
  console.error("usage: test-case.mjs <only|except> <file> <exact test name>");
  process.exit(SETUP);
}

const normalize = (p) => path.relative(root, path.resolve(root, p)).split(path.sep).join("/");
const target = { file: normalize(file), name };

let report;
try {
  report = runVitest(mode === "only" ? [target.file] : []);
} catch (error) {
  console.error(`setup error: ${error.message}`);
  process.exit(SETUP);
}

const broken = report.testResults.find((f) => f.status === "failed" && f.assertionResults.length === 0);
if (broken !== undefined) {
  console.error(`setup error: ${normalize(broken.name)} failed to load: ${String(broken.message).split("\n")[0]}`);
  process.exit(SETUP);
}

const cases = report.testResults.flatMap((f) =>
  f.assertionResults.map((a) => ({ file: normalize(f.name), name: a.fullName, status: a.status })),
);
const matches = cases.filter((c) => c.file === target.file && c.name === target.name);
if (matches.length !== 1 || (mode === "only" && !["passed", "failed"].includes(matches[0].status))) {
  console.error(`expected exactly one runnable case named "${target.name}" in ${target.file}, found ${matches.length}`);
  process.exit(NO_MATCH);
}
const relevant = mode === "only" ? matches : cases.filter((c) => c !== matches[0]);
const failed = relevant.filter((c) => c.status === "failed");
for (const c of failed) {
  console.error(`failed: ${c.file} > ${c.name}`);
}
process.exit(failed.length === 0 ? PASSED : FAILED);

function runVitest(files) {
  const out = mkdtempSync(path.join(tmpdir(), "test-case-"));
  const output = path.join(out, "report.json");
  try {
    spawnSync(
      process.execPath,
      [path.join(root, "node_modules", "vitest", "vitest.mjs"), "run", ...files, "--reporter=json", `--outputFile=${output}`],
      { cwd: root, stdio: ["ignore", "ignore", "inherit"], env: process.env },
    );
    if (!existsSync(output)) {
      throw new Error("vitest wrote no report");
    }
    return JSON.parse(readFileSync(output, "utf8"));
  } finally {
    rmSync(out, { recursive: true, force: true });
  }
}
