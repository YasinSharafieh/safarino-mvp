#!/usr/bin/env node
/**
 * `npm run check` — the one gate that actually catches breakage, in about
 * a minute instead of fifteen.
 *
 * What it does, in order:
 *   1. typecheck          — the only thing that catches a broken edit reliably
 *   2. the core suites    — the tests that cover the parts of the site people touch
 *   3. (with --full) everything else, including `next build`
 *
 * Why not always run all 46 test files: most of them exercise data fetching that
 * the sandbox cannot reach, so they answer «provider unreachable», not «the site
 * is broken». `--full` runs them anyway when a change is risky.
 */
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const FULL = process.argv.includes("--full");
const fast = [
  "test-round57", "test-round56", "test-round55", "test-round54", "test-round53", "test-round52", "test-round51", "test-round50",
  "test-round49", "test-transport", "test-accommodation", "test-budget",
  "test-itinerary", "test-plan", "test-coverage", "test-start-flow", "test-quiz-sets",
  "test-snapshot-store", "test-live-reliability", "test-site", "test-share", "test-offline", "audit-interactions",
];
const slow = ["test-round45", "test-round44", "test-round43", "test-round42", "test-round41",
  "test-round40", "test-round33", "test-round25"];

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const NODE = process.execPath;

/**
 * Spawn without going through `node_modules/.bin` shims or `npx`.
 *
 * On Windows `.bin/tsc` is a POSIX shell script and `.bin/tsc.cmd` a batch file;
 * `spawnSync` (no shell) finds neither and answers ENOENT with a `null` stdout,
 * which used to crash the reporting code. Calling the JS entry points directly
 * with `process.execPath` works on every OS, costs no shell quoting, and never
 * reaches the network the way `npx tsx` did.
 */
const run = (args) => spawnSync(NODE, args, { stdio: "pipe", encoding: "utf8" });
const TSX = path.join(ROOT, "node_modules", "tsx", "dist", "cli.mjs");
const TSC = path.join(ROOT, "node_modules", "typescript", "bin", "tsc");
const NPM_CLI = path.join(path.dirname(NODE), "node_modules", "npm", "bin", "npm-cli.js");

/** A child that could not even start has `status === null`; never concatenate its null stdout. */
const outputOf = (child) => String(child.stdout ?? "") + String(child.stderr ?? "");
const failedToStart = (child) => Boolean(child.error) || child.status === null;

const stamp = () => new Date().toLocaleTimeString("fa-IR");
let failed = 0;

const tsc = run([TSC, "--noEmit"]);
if (tsc.status === 0) {
  console.log("✅ typecheck");
} else {
  failed++;
  console.log("❌ typecheck\n" + outputOf(tsc).split("\n").slice(0, 20).join("\n"));
}

const suites = FULL ? [...fast, ...slow] : fast;
const t0 = Date.now();
for (const name of suites) {
  const file = name.startsWith("audit") ? `scripts/${name}.ts` : `scripts/${name}.ts`;
  const r = run([TSX, file]);
  if (r.status === 0) {
    console.log(`✅ ${name}`);
  } else {
    failed++;
    const out = failedToStart(r)
      ? `the runner could not start (${r.error?.code || "status null"}) — try npm install`
      : outputOf(r).split("\n").filter((l) => l.trim()).slice(-6).join("\n");
    console.log(`❌ ${name}\n${out}`);
  }
}
console.log(`\n${suites.length + 1 - failed}/${suites.length + 1} در ${Math.round((Date.now() - t0) / 1000)}s`);

if (FULL) {
  const build = run([NPM_CLI, "run", "build"]);
  console.log(build.status === 0 ? "✅ build" : "❌ build\n" + outputOf(build).slice(-1500));
  if (build.status !== 0) failed++;
}

process.exit(failed ? 1 : 0);
