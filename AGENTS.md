# AGENTS — how to work on سفرینو fast (and safely)

> **Start here:** `docs/حافظه-پروژه.md` is the living memory of this project —
> every standing constraint the owner has stated, every decision, every round,
> every dead end. Read it before touching anything. Nothing in it is ever
> deleted; superseded items move to its last section and stay there.

> Read this first. It exists because every command in this project used to take
> longer than it should. Everything below was measured, not guessed.

---

## 1. The one command that matters

```bash
npm run check          # 28s — typecheck + the 18 suites that cover real breakage
npm run check:full     # + 8 legacy suites + `next build`  (only before a risky change)
```

**Do not** run all 46 files in `scripts/` for a small edit. Most of them assert
against live provider data; when the sandbox cannot reach the provider they fail
for reasons that have nothing to do with your edit, and you lose ten minutes
reading the wrong evidence.

### What actually catches breakage

| Step | Time | Catches |
|---|---|---|
| `./node_modules/.bin/tsc --noEmit` | 5–7s | every import, type, prop and return shape |
| `npm run check` | 28s | the transport / accommodation / budget / plan / itinerary logic |
| browser probe (only when the *behaviour* changed) | 20–40s | anything the types cannot see |

`npx tsc` downloads and can pick a different compiler — **always** use
`./node_modules/.bin/tsc`.

---

## 2. The 40-second loop for a small fix

```bash
# 1. read only the function you are touching — never cat a 1000-line page
grep -n "functionName\|theCopyString" app/<page>/page.tsx

# 2. edit

# 3. typecheck (this is the real gate)
./node_modules/.bin/tsc --noEmit

# 4. the suites that own that area
npx tsx scripts/test-transport.ts        # or accommodation / budget / plan ...
npx tsx scripts/test-round54.ts          # the newest rule always has a test that pins it

# 5. commit and push (see §5)
```

Do **not** run `next build` for a copy change or a class tweak. It takes 5+
minutes in this sandbox and adds nothing that `tsc` did not already say.

---

## 3. Where things live

| Path | What it is |
|---|---|
| `app/**/page.tsx` | the 15 phases of the trip; state lives in `TravelContext` |
| `app/context/TravelContext.tsx` | **the single source of truth** for the trip; read it before touching any phase |
| `lib/transport-legs.ts` | outbound/return as two independent choices (round 54) |
| `lib/budget.ts`, `lib/budget-*.ts` | money; every total in the site comes from here |
| `lib/ai-*.ts` | the AI layer; **never** call a provider from a component |
| `components/**` | presentation only; no business logic |
| `scripts/test-*.ts` | one file per rule; each has a `check()` and a Persian summary |

### Rules that never change

1. **No invented data.** If a provider does not answer, say so in the UI.
2. **A traveller's real selection is never dropped silently.** Re-date it or keep it.
3. **Persian, RTL, the «غروب بنفش» palette, the glass surfaces.** No new colours.
4. **Nothing outside the request changes.** No «while I was here» refactors.
5. Every new rule gets one assertion in `scripts/` in the same commit.

---

## 4. Known traps (each one cost real time before)

| Trap | Reality |
|---|---|
| `npx tsc` | may fetch a different compiler — use `./node_modules/.bin/tsc` |
| `npm run dev` without `--turbo` | first compile ~35s; `--turbo` is now the default in `package.json` |
| `wrangler`/`next build` before tests | 5 min wasted; `tsc` first, build only when the change is structural |
| Playwright | already installed in the image; if `node_modules` was rebuilt run `npx playwright install chromium` **only** if a probe fails to launch |
| Probing the site | probes must live inside `safarino-backend/` and mock `**/api/providers/**`; never assert on live provider answers |
| Persian word counts | `wc -w` under-reports; use characters ÷ 2150 |
| `git push` | needs the askpass helper; delete it immediately after |
| Uppercase city codes | providers take `THR`/`MHD`, not «تهران» |

---

## 5. Ship

```bash
git add -A
git commit -F - <<'EOF'
<what changed, and why it was asked for>
EOF
# push, then confirm Vercel went green (~2 min)
```

Never commit: `probe-*.mjs`, `dbg*.mjs`, `node_modules`, `.next`.

---

## 6. Keeping the workspace small (it makes every command faster)

Files under `/home/user` are snapshotted at the end of every turn. Screenshots
and one-off debug scripts from old rounds are pure weight.

- ✅ keep: `safarino-backend/`, the Persian docs (`*.md`), the PDF/PPTX
  deliverables, `docs-build/`, the provider reference folders.
- 🗑 delete: `*.png` screenshots taken while checking, `dbg*.js`, `probe*.mjs`,
  duplicate project copies (`safarino-blue`, `safarino-green`, …), `uploads/`
  and old backup archives — git history and Vercel already hold the code.
- `node_modules`, `.next` and `dist` are **not** snapshotted — never delete them
  to save space, you are only making yourself reinstall.
