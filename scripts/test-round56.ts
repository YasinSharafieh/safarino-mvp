/**
 * Round 56 — «هر بخش، کدام مدل و چرا» — شفافیت مدل‌ها.
 *
 * The promise: the site never *claims* a model it does not use, and every task
 * names a model whose price is known. Since the owner's rule «هزینهٔ کاربر نباید
 * به من بخورد» the price of the *first* model must be zero or near-zero, and the
 * chain must end on a priced safety net. These assertions fail the build when:
 *
 *   - a task is added without a model that exists in `AI_MODELS`,
 *   - a model is enabled without a verified price or without a plain reason,
 *   - a task loses its Persian label, or
 *   - the public transparency section stops reading the single source of truth.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { AI_MODELS, TASK_CHAINS, TASK_LABEL, estimateTaskCostUsd, modelSpec, modelTable } from "../lib/ai-models";

const tasks = Object.keys(TASK_CHAINS) as (keyof typeof TASK_CHAINS)[];

/* 1. Every enabled model states its price and a plain reason — no silent model.
      A free model is priced ۰; a paid model must state a real price. */
for (const spec of Object.values(AI_MODELS)) {
  assert.ok(spec.label.trim().length > 0, `${spec.id} needs a label`);
  assert.ok(spec.goodAt.trim().length > 0, `${spec.id} needs a plain «why»`);
  assert.ok(spec.inputPerMillion >= 0 && spec.outputPerMillion >= 0, `${spec.id} needs a verified price`);
  if (spec.free) {
    assert.equal(spec.inputPerMillion, 0, `${spec.id} is free, so its input price must be 0`);
    assert.equal(spec.outputPerMillion, 0, `${spec.id} is free, so its output price must be 0`);
    assert.match(spec.id, /:free$/, `${spec.id} claims to be free but is not an OpenRouter :free model`);
  } else {
    assert.ok(spec.inputPerMillion > 0 && spec.outputPerMillion > 0, `${spec.id} needs a verified price`);
  }
  assert.ok(spec.contextTokens > 0, `${spec.id} needs a context window`);
}

/* 1b. The owner's rule: no task may *start* on a paid model. */
for (const task of tasks) {
  const lead = AI_MODELS[TASK_CHAINS[task].models[0]];
  assert.ok(lead, `${task} leads with an unknown model`);
  assert.ok(
    lead.free || lead.inputPerMillion <= 0.5,
    `task «${task}» starts on ${lead.id} at $${lead.inputPerMillion}/M — the first choice must be free (or at most 50 cents per million)`,
  );
}

/* 2. Every task names only models that exist — an unlisted model is never called. */
for (const task of tasks) {
  const chain = TASK_CHAINS[task];
  assert.ok(chain.models.length > 0, `${task} needs at least one model`);
  for (const model of chain.models) {
    assert.ok(modelSpec(model), `task «${task}» points at an unknown model: ${model}`);
  }
  assert.ok(chain.maxTokens > 0, `${task} needs an output ceiling`);
}

/* 3. Every task explains itself in the traveller's language. */
for (const task of tasks) {
  assert.ok(TASK_LABEL[task] && TASK_LABEL[task].trim().length > 0, `${task} needs a Persian label`);
}

/* 4. The public table is exactly one row per task, each with a real model. */
const table = modelTable();
assert.equal(table.length, tasks.length, "the public table must cover every task exactly once");
for (const row of table) {
  assert.ok(modelSpec(row.model), `public row for «${row.task}» names an unknown model`);
  assert.ok(row.label.trim().length > 0, `public row for «${row.task}» needs a label`);
}

/* 5. Vision is only promised where a vision model actually leads the chain. */
assert.equal(Boolean(modelSpec(TASK_CHAINS.vision.models[0])?.vision), true, "the vision task must lead with a vision model");

/* 6. Every task can price itself — the meter never shows a hidden number.
      A free-first task honestly estimates ۰; a paid one must estimate above zero
      and the estimate must stay finite. */
for (const task of tasks) {
  const cost = estimateTaskCostUsd(task, 800);
  assert.ok(Number.isFinite(cost) && cost >= 0, `task «${task}» must have a computable cost`);
  const lead = AI_MODELS[TASK_CHAINS[task].models[0]];
  if (!lead.free) assert.ok(cost > 0, `task «${task}» leads with a paid model, so its estimate must be positive`);
}

/* 8. The safety net exists: every chain that starts free ends on a priced model,
      so a day when the free tier is exhausted is not a day without answers. */
for (const task of tasks) {
  const chain = TASK_CHAINS[task].models;
  const paid = chain.filter((id) => AI_MODELS[id] && !AI_MODELS[id].free);
  assert.ok(paid.length >= 1, `task «${task}» has no paid safety net — a free-tier outage would silence it`);
}

/* 7. The transparency section reads the one source — it cannot drift from the code. */
const page = readFileSync("app/status/page.tsx", "utf8");
assert.match(page, /from "@\/lib\/ai-models"/, "the status page must read the model table from the single source");
assert.match(page, /modelTable\(\)/, "the status page must build the model list from modelTable()");

console.log("✅ round 56: every task names a known, priced model with a stated reason, and the public page reads the single source");
