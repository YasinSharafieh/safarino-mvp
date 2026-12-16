/**
 * Round 55 — «هر مسافر کلید خودش را می‌آورد» (BYOK).
 *
 * The owner's rule: the site must be able to run on a traveller's own OpenRouter
 * key, so a visitor's requests never spend the owner's credit. That is only true
 * if the code enforces it, so these assertions fail the build when:
 *
 *   - the «traveller's key wins» rule is changed,
 *   - a route goes back to reading `process.env.OPENROUTER_API_KEY` directly
 *     (which would silently re-attach the owner's cost), or
 *   - the budget guard stops skipping the owner's charge for a BYOK request.
 */
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import {
  USER_AI_KEY_COOKIE,
  cleanAiKey,
  pickAiKey,
  readAiKeyFromBrowser,
  saveAiKeyToBrowser,
  clearAiKeyFromBrowser,
} from "../lib/ai-key";

/* 1. The one rule: the traveller's key always wins over the server's. */
assert.equal(pickAiKey("server-key", "user-key"), "user-key");
assert.equal(pickAiKey("server-key", ""), "server-key");
assert.equal(pickAiKey("server-key", "   "), "server-key");
assert.equal(pickAiKey(undefined, "user-key"), "user-key");
assert.equal(pickAiKey(undefined, ""), "");
assert.equal(pickAiKey("  server-key  ", "  user-key  "), "user-key");

/* 2. Cleanup is strict: only a real, trimmed string is a key. */
assert.equal(cleanAiKey("  sk-or-v1-abc  "), "sk-or-v1-abc");
assert.equal(cleanAiKey(""), "");
assert.equal(cleanAiKey(undefined), "");
assert.equal(cleanAiKey(null), "");
assert.equal(cleanAiKey(123 as unknown), "");

/* 3. Server-side the browser helpers are inert, never throwing. */
assert.equal(typeof document, "undefined");
assert.equal(readAiKeyFromBrowser(), "");
assert.doesNotThrow(() => saveAiKeyToBrowser("sk-or-v1-x"));
assert.doesNotThrow(() => clearAiKeyFromBrowser());

/* 4. The cookie name is fixed: changing it would silently log every visitor out. */
assert.equal(USER_AI_KEY_COOKIE, "safarino-openrouter-key");

/* 5. Exactly one file may read the raw env key — the BYOK reader. Any route
 *    that reads it again would re-attach the owner's cost to visitors. */
function walk(dir: string, out: string[] = []): string[] {
  for (const entry of readdirSync(dir)) {
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) walk(path, out);
    // Normalise to forward slashes: the assertion below compares against the
    // literal "lib/ai-key-server.ts", and Windows `join` yields backslashes.
    else if (path.endsWith(".ts") || path.endsWith(".tsx")) out.push(path.replace(/\\/g, "/"));
  }
  return out;
}
const files = [...walk("app"), ...walk("lib"), ...walk("components")];
const envReaders = files.filter((file) => /process\.env\.OPENROUTER_API_KEY/.test(readFileSync(file, "utf8")));
assert.deepEqual(
  envReaders,
  ["lib/ai-key-server.ts"],
  `only the BYOK reader may touch the env key directly: ${envReaders.join(", ")}`,
);

/* 6. The BYOK reader is the single source, and it is a plain pick. */
const reader = readFileSync("lib/ai-key-server.ts", "utf8");
assert.match(reader, /export function resolveAiKey/);
assert.match(reader, /export function aiKeyConfigured/);
assert.match(reader, /export function usingUserKey/);
assert.match(reader, /pickAiKey\(process\.env\.OPENROUTER_API_KEY, userAiKey\(\)\)/, "resolveAiKey must pick between the two keys");

/* 7. The shared model call skips the owner's budget guard on a BYOK request. */
const ask = readFileSync("lib/ai-openrouter.ts", "utf8");
assert.match(ask, /const chargeOwner = !usingUserKey\(\)/, "askJson must charge the owner only when the server key answered");
assert.match(ask, /chargeOwner \? await reserveAiBudget/, "a BYOK request must not reserve the owner's budget");

/* 8. The expensive path (a full plan) enforces the same rule in its own call. */
const plan = readFileSync("app/api/plan/route.ts", "utf8");
assert.match(plan, /const apiKey = resolveAiKey\(\)/, "the plan route must read the effective key");
assert.match(plan, /!usingUserKey\(\)/, "the plan route must not charge the owner on a BYOK request");

/* 9. The traveller's settings exist and use the browser helpers. */
const ui = readFileSync("components/AiKeySettings.tsx", "utf8");
assert.match(ui, /saveAiKeyToBrowser/);
assert.match(ui, /clearAiKeyFromBrowser/);
assert.match(ui, /readAiKeyFromBrowser/);

/* 10. Every AI gate asks the BYOK reader instead of the raw env. */
const gates = files.filter((file) => /aiKeyConfigured\(\)|resolveAiKey\(\)/.test(readFileSync(file, "utf8")));
assert.ok(gates.length >= 15, `expected the AI surface to gate on the effective key, saw ${gates.length}`);

console.log("✅ round 55: the traveller's key wins, every AI gate reads it, and a BYOK request never spends the owner's credit");
