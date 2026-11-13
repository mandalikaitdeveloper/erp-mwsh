# Plan: manual PO draft idempotency

Date: 2026-11-12 · Branch: `feature/po-draft-idempotency` (flow §2.0) · Tier: Full
Modules: [purchase / po-draft-idempotency](../modules/purchase/po-draft-idempotency/README.md)
Issue: [#249](https://github.com/mandalikaitdeveloper/erp-flamboyan/issues/249)

## Change brief

`POST /api/app/purchase/po` (manual draft create) gets a required `idempotency_key`
([README](../modules/purchase/po-draft-idempotency/README.md) BR1–BR9). A replay with the same body
returns the current first draft with `replayed: true` and no second activity log. Another body
returns 409 `IDEMPOTENCY_CONFLICT`, and parallel calls give one draft. The key is stored in
`purchase_candidate_draft_requests` with the scope `po-draft:<actor id>`
([data.md](../modules/purchase/po-draft-idempotency/data.md)). The table gets no migration; the
model gets a doc comment only. The web hook keeps one key per form open (BR10). The PO editor shows
a 409 on create as a DS-W03 toast, not the version-conflict notice (BR11,
[ui.md](../modules/purchase/po-draft-idempotency/ui.md) → Messages).

Non-goals: the other PO writers (they use `expected_version`), duplicate draft cleanup, a table
rename.

## Tasks

| # | Track | Layer | Files | REQUIRED SKILL | Rules | Verification | Depends |
|---|---|---|---|---|---|---|---|
| T1 | contract | shared contract | `packages/shared/src/purchase/po/po.schema.ts`, `packages/shared/src/purchase/po/po.schema.test.ts`, `packages/shared/src/purchase/po/po.discount.schema.test.ts` (its `toEqual` list of error codes at `:145` gets the new code, L148), `apps/api/prisma/schema.prisma` (doc comment on `PurchaseCandidateDraftRequest` only, see N1) | `backend-dev-flow`, `backend-testing` | H01, H06, S11 | One contract-lock commit (L111). `cd packages/shared && bun test src/purchase/po/po.schema.test.ts` (new cases fail first: the base schema accepts a UUID key and refuses a non-UUID; `PURCHASE_ORDER_ERROR_CODE.WORK_ORDER_ALLOCATION_OVERFLOW` exists); `bun run --cwd packages/shared gate`; `cd apps/api && bunx prisma validate && env DATABASE_URL=<contract dev db> bunx prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma --script` prints no SQL; `bun run check:parity` | – |
| T2 | be | service | `apps/api/src/modules/application/purchase/po/po.service.ts`, `apps/api/src/modules/application/purchase/internal/` (request-key lock helper, see N2), `apps/api/src/modules/application/purchase/po/candidates/candidates.service.ts` (uses that helper), `apps/api/src/test/purchase/po/po-draft-idempotency.service.test.ts` | `backend-database`, `backend-testing` | S11, T08, T07, D12, D14, A04, A05, A08, S05 | `bun run --cwd apps/api test src/test/purchase/po/po-draft-idempotency.service.test.ts` fails first, then passes: AC2 (`replayed` false then true, one PO, one key row), AC4 (two parallel calls, one PO, same slug), AC6 (replay after replace returns the current draft), AC8 (failed create stores no key; same key then creates), BR6 (other body → 409, no write), BR9 (deleted draft → same key creates a new one), BR4 (the stored `request_hash` equals `hashRequest` of the body without `idempotency_key`; the same body with a new key gives the same hash); `bun run --cwd apps/api test src/test/purchase/po/candidates/` stays green | T1 |
| T3 | be | endpoint | `apps/api/src/modules/application/purchase/po/po.route.ts`, `po.controller.ts`, `apps/api/src/test/purchase/po/po.routes.test.ts`, `apps/api/src/test/purchase/po/po.discount.routes.test.ts`, `apps/api/src/test/purchase/po/po-draft-idempotency.routes.test.ts` | `backend-endpoint`, `backend-auth`, `backend-testing` | S01, S02, S05, S11, T08, H06, E01 | `bun run --cwd apps/api test src/test/purchase/po/po-draft-idempotency.routes.test.ts` fails first, then passes: AC1 (no key and non-UUID → 400, no PO), AC2 (same slug, one `CREATE` activity row), AC3 (other body → 409 `IDEMPOTENCY_CONFLICT`), AC5 (two actors → two POs), AC7 (the actor has `purchase:po:<category>:write` but not `:read` for the PO category, so the route middleware passes; the request reuses a stored key with the same body, so it is a replay; the result is 403 from the replay read check and no new PO), replace and cancel ignore an `idempotency_key` field and write no key row (their `po.route.ts` picks omit it, and the non-strict object strips it), 401 and 403 kept; T3 updates every existing create caller to send a key and keeps the purpose of each assertion (L121): in `po.routes.test.ts`, the create row of the permission table (`:64`) and every POST to `/api/app/purchase/po` (for example `:249`, `:276`, `:281`, `:322`, `:418`-`:427`, and the parallel test at `:1144-1156`, where each call gets its own key so the test still checks two drafts); in `po.discount.routes.test.ts`, every `send(..., "POST", "/", ...)` (`:74`, `:92`, `:100`, and the others); a grep for POSTs to the collection root without `idempotency_key` in `apps/api/src/test/` returns none and pass: `bun run --cwd apps/api test src/test/purchase/po/`; `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api gate`; `bun run --cwd apps/api build && bun run --cwd apps/web typecheck` | T2 |
| T4 | fe | api-client | `apps/web/src/features/purchase/po/use.po.ts`, `apps/web/src/test/purchase/po/use.po.test.tsx` | `frontend-api-client`, `frontend-forms`, `frontend-testing` | FS10, FA02, FT02 | `bun run --cwd apps/web test:logic src/test/purchase/po/use.po.test.tsx` fails first, then passes: AC9 (same key on a retry of one payload; new key after a payload change, after a success, and after a 409 `IDEMPOTENCY_CONFLICT`; replace sends no key) | T1 |
| T5 | fe | form, ui | `apps/web/src/features/purchase/po/components/form/po-editor.tsx`, `apps/web/src/features/purchase/po/` (message map file next to the editor, if one is needed), `apps/web/src/test/purchase/po/components/po-editor.test.tsx` | `frontend-design`, `frontend-forms`, `frontend-ui`, `frontend-testing` | BR11, DS-W03, FF06, FF07 | `bun run --cwd apps/web test:ui src/test/purchase/po/components/po-editor.test.tsx` fails first, then passes: AC10 (create 409 `IDEMPOTENCY_CONFLICT` and `WORK_ORDER_ALLOCATION_OVERFLOW` → ui.md toast text, no `PoConflictNotice`; replace 409 → notice as before); `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/web gate`; `bun run check:parity` | T4 |
| T6 | docs | docs | `docs/modules/purchase/po-draft-idempotency/`, `docs/modules/README.md`, `docs/prd/README.md`, `apps/api/docs/postman/erp-flamboyan.postman_collection.json` (draft create request near line 12078), `docs/testing/purchase-po-fe-uit.md` | `module-documentation` | – | Status `implemented`; links resolve; the Postman create request has `"idempotency_key": "{{$guid}}"`; `bun run --cwd apps/api postman:validate`; runs before the whole-branch CODE review | T3, T5 |

Gates (not tasks, `feature-plan` rule 6; flow §7): the `be` track ends at its security checkpoint
after T3 with `backend-security-review` and `docs/reviews/2026-11-12-po-draft-idempotency-be-security.md`;
the `fe` track ends after T5 with `frontend-security-review` and
`docs/reviews/2026-11-12-po-draft-idempotency-fe-security.md`. Each checkpoint runs
`bun run check:security`. Then the per-track CODE review loop runs, and the whole-branch CODE
review runs after T6.

T1 is the contract lock. The change needs no Prisma migration: the inspected model is
`PurchaseCandidateDraftRequest` (`apps/api/prisma/schema.prisma:1487-1500`; `idempotency_scope`
is `VarChar(64)`, unique with `idempotency_key`, `po_id` cascades).

Notes:
- N1: The shared base `RequestPurchaseOrderSchema` gets `idempotency_key` as an optional UUID. The
  create route picks it and makes it required (BR1, `po.route.ts:46-60`); replace and cancel do
  not pick it. `PURCHASE_ORDER_ERROR_CODE` gets `WORK_ORDER_ALLOCATION_OVERFLOW` so the web maps
  the code, not the text (BR11). The `schema.prisma` edit is a `///` doc comment only; T1 proves
  that `migrate diff` prints no SQL.
- N2: Order inside the manual create, same as Add To PO (`candidates.service.ts:95-111`): take an
  advisory lock on `scope:key`, look up the key, replay or create. The key row is written in the
  `createDraft` transaction through its existing `afterWrite` hook (`po.service.ts:1465-1479`).
  `po.service.ts` must not import `candidates.service.ts` (no cross-feature service import). T2 moves
  the request-key advisory lock of `withSupplierDraftLock` (`candidates.service.ts:458-477`) to a
  helper in `purchase/internal/` (AGENTS.md coding guideline 3: a second use moves to the shared
  place). Add To PO and the manual create both use it; Add To PO keeps its lock order (key, then
  supplier), and `bun run --cwd apps/api test src/test/purchase/po/candidates/` stays green.
- N3: The replay reads the PO through the read path that checks `purchase:po:<category>:read`
  (BR8), not `detailForWrite`.
- N4: The hash is `hashRequest` of the validated body without `idempotency_key` (BR4,
  `apps/api/src/lib/idempotency.ts`).

## Ownership

| Track | Owner | Worktree / branch | May write | Must not write |
|---|---|---|---|---|
| contract | claude:claude-opus-5-5 (main executor) | `feature/po-draft-idempotency` | `packages/shared/src/purchase/po/po.schema.ts`, `packages/shared/src/purchase/po/po.schema.test.ts`, `packages/shared/src/purchase/po/po.discount.schema.test.ts`, `apps/api/prisma/schema.prisma` (doc comment only) | `apps/web/`, `apps/api/src/`, `apps/api/prisma/migrations/` |
| be | claude:claude-opus-5-5 (main executor) | `feature/po-draft-idempotency-be` | `apps/api/src/modules/application/purchase/`, `apps/api/src/test/purchase/` | `apps/web/`, `packages/`, `apps/api/prisma/` |
| fe | claude:claude-opus-5-5 | `feature/po-draft-idempotency-fe` | `apps/web/src/features/purchase/po/`, `apps/web/src/test/purchase/po/` | `apps/api/`, `packages/` |
| docs | orchestrator (this session) | `feature/po-draft-idempotency`, after the tracks merge | `docs/modules/purchase/po-draft-idempotency/`, `docs/modules/README.md`, `docs/prd/README.md`, `apps/api/docs/postman/erp-flamboyan.postman_collection.json`, `docs/testing/purchase-po-fe-uit.md`, this plan's ledger | `apps/*/src/`, `packages/` |

## Execution Context

- Execution mode: 1 = Full execution (user, 2026-11-12)
- Transport: `cli` (no `ORCA_TERMINAL_HANDLE` in this Orca native chat session; each launch gets an Orca tail tab)
- Orchestrator: claude:claude-opus-5-5 (this session)
- Doc author: claude:claude-opus-5-5 (this session)
- Doc reviewer: codex:gpt-6-luna, effort high
- Main executor (contract + be): claude:opus (`--max-budget-usd 25` per launch)
- Parallel executors (fe, be-<module>, or `none`): fe = claude:opus (`--max-budget-usd 25` per launch)
- Code reviewer: codex:gpt-6-luna, effort medium
- Review cap: 3 per stage (user choice; Full default is 5)
- Finish: push + draft PR + CI check
- GitHub tracking: yes
- Team mode: solo
- Contract SHA: 859a0f35
- Fork SHA (track worktrees start here): 859a0f35
- Base commit: 6e443fa1 (contract launch); tracks start at 859a0f35
- Environment per track:

  | Owner | Worktree | Dev database | Test database | `REDIS_DB` (.env / .env.test) | Scope |
  |---|---|---|---|---|---|
  | contract (done) | this worktree | `flamboyan_pdi_be` | `flamboyan_pdi_be_test` | 7 / 6 | `migrate diff`, shared tests |
  | be | `../ERP-FLAMBOYAN-pdi-be` | `flamboyan_pdi_be` | `flamboyan_pdi_be_test` | 7 / 6 | API tests |
  | fe | `../ERP-FLAMBOYAN-pdi-fe` | none | none | none | Vitest only |
  | orchestrator O7 | this worktree | `flamboyan_pdi_be` | `flamboyan_pdi_be_test` | 7 / 6 | only after the be track settles |

## GitHub

- Milestone: #19
- Issues: contract #302, be #303, fe #304, docs #305 (source issue #249)
- Branch cleanup: ask after merge (`delete_branch_on_merge` is off, `POLICY.md`); a `keep` choice is a ledger `cleanup` row

## Ledger

Format and writer: `docs/ai-development-flow.md` §7.

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| review-DESIGN-r1 | – | codex:gpt-6-luna (high), codex-cli 0.167.0 | fc5957df | `codex exec -s read-only` | REVISE, 1 medium | [r1](../reviews/2026-11-12-po-draft-idempotency-design-r1.md) |
| review-DESIGN-r2 | – | codex:gpt-6-luna (high) | 1d520604 | `codex exec -s read-only` | REVISE, 1 medium | [r2](../reviews/2026-11-12-po-draft-idempotency-design-r2.md) |
| review-DESIGN-r3 | – | codex:gpt-6-luna (high) | b9ebbd90 | `codex exec -s read-only` | APPROVED, 0 open | [r3](../reviews/2026-11-12-po-draft-idempotency-design-r3.md) |
| design-approved | – | user | 64dc533f | – | approved 2026-11-12 (BR11 included) | this session |
| review-PLAN-r1 | – | codex:gpt-6-luna (high) | 76fae0d8 | `codex exec -s read-only` | REVISE, 1 medium | [r1](../reviews/2026-11-12-po-draft-idempotency-plan-r1.md) |
| review-PLAN-r2 | – | codex:gpt-6-luna (high) | d5821a6c | `codex exec -s read-only` | REVISE, 1 medium | [r2](../reviews/2026-11-12-po-draft-idempotency-plan-r2.md) |
| review-PLAN-r3 | – | codex:gpt-6-luna (high) | 239ddaa3 | `codex exec -s read-only` | REVISE, 1 medium | [r3](../reviews/2026-11-12-po-draft-idempotency-plan-r3.md) |
| review-PLAN-r4 (fix-only) | – | codex:gpt-6-luna (high) | ed5dc923 | `codex exec -s read-only` | APPROVED, 0 open | [r4](../reviews/2026-11-12-po-draft-idempotency-plan-r4.md) |
| plan-approved | – | user | f3f04bda | – | approved 2026-11-12, mode 1 | this session; milestone #19, issues #302–#305 |
| readiness-O3 | – | claude:opus (CLI 2.1.311), cli | c00a13be | worker probe in throwaway worktree `probe/pdi-opus` | pass: 2 commits, bun 1.3.14, Postgres and Redis reachable, no file left | `/tmp/po-draft-idempotency/probe.out`; slots: be dev `flamboyan_pdi_be` REDIS_DB 7, be test `flamboyan_pdi_be_test` REDIS_DB 6 (contract reuses them before be) |
| build-contract | T1 | claude:opus, `--max-budget-usd 25` | c00a13be → – | `launch-claude.sh` contract.spec | failed: scope gap (`po.discount.schema.test.ts:145` `toEqual` not in the write set) | `/tmp/po-draft-idempotency/contract.out`; L148 (filed as L145, renumbered at the main merge); user chose to widen T1 |
| build-contract | T1 | claude:opus, `--max-budget-usd 25` | 6e443fa1 → 859a0f35 | shared schema test; `packages/shared gate`; `prisma validate`; `migrate diff` (flamboyan_pdi_be); `check:parity`; api build; web `typecheck:heap` | succeeded (RED 3 fail → GREEN 90 pass; gate 1293 pass; empty migration). Orchestrator reran the shared schema test: 90 pass | `/tmp/po-draft-idempotency/contract2.out`; #302 T1 ticked |
| fan-out-O5 | T2–T5 | claude:opus ×2, `--max-budget-usd 25` each | 859a0f35 | worktrees `-be`, `-fe`; `launch-claude.sh` be.spec, fe.spec (bg shells bwmt6qqtp, bm828l6x4) | launched | `/tmp/po-draft-idempotency/{be,fe}.out` |
| build-fe | T4 | claude:opus | 859a0f35 → 5e5b31a9 | `bun run --cwd apps/web test:logic src/test/purchase/po/use.po.test.tsx` | RED 6 fail → GREEN 33 pass; orchestrator rerun 33 pass | AC9; #304 T4 ticked |
| build-fe | T5 | claude:opus | 5e5b31a9 → d771160c | `test:ui .../po-editor.test.tsx`; web gate; `check:parity` | RED 3 fail → GREEN 75 pass; gate 0; parity 0 | AC10, BR11; #304 T5 ticked |
| security-fe | – | claude:opus | d771160c → 5839a428 | `frontend-security-review`; `bun run check:security --base 859a0f35` | PASS; 0 high/medium, 1 low accepted as BR10 residual risk; no continuation needed (no accepted fix, track checks already green) | [fe-security](../reviews/2026-11-12-po-draft-idempotency-fe-security.md); default-base `check:security` fails on `main` drift (two-dot diff), O7 merges `origin/main` first; #304 G1 ticked |
| review-CODE-fe-r1 | – | codex:gpt-6-luna (medium) | 5839a428 | `codex exec -s read-only` | APPROVED, 0 open | [code-fe-r1](../reviews/2026-11-12-po-draft-idempotency-code-fe-r1.md); #304 G2 ticked |
| build-be | T2 | claude:opus | 859a0f35 → 908ea920 | `test .../po-draft-idempotency.service.test.ts`; `test .../candidates/` | 0 (7 pass; 119 pass); RED was a missing module and the first RED run used a pipe (L110), replaced by an AC4 mutation (lock removed → fail); 908ea920 alone fails R011, fixed in 34c1dfa3 | `/tmp/po-draft-idempotency/be.out`; #303 T2 ticked |
| build-be | T3 | claude:opus | 908ea920 → 34c1dfa3 | `test src/test/purchase/po/`; api gate; api build + web `typecheck:heap` | RED 5 fail → GREEN 10 pass; 791 pass; gate 0 | extra caller `po.charge-choices.test.ts` (accepted); N2 widened to lookup + insert (accepted); #303 T3 ticked |
| security-be | – | claude:opus | 34c1dfa3 → f51ed328 | `backend-security-review`; `check:security -- --base 4e59151b` | checkpoint: F1 low (P2028 → 500) accepted; F2, F3 info rejected (BR5; scope ≤ 45 chars) | [be-security](../reviews/2026-11-12-po-draft-idempotency-be-security.md) |
| continuation-be | F1 | claude:opus | f51ed328 → aeb4bf7b | held-lock test; api gate; `test src/test/purchase/`; api build; web `typecheck:heap`; `check:parity`; `check:security -- --base 4e59151b` | succeeded: RED raw Prisma error → GREEN 8 pass; 825 pass; all 0. Orchestrator rerun of both idempotency test files: 18 pass | `/tmp/po-draft-idempotency/be-cont.out`, `orch-be-rerun.txt`; #303 G1 ticked |
| review-CODE-be-r1 | – | codex:gpt-6-luna (medium) | aeb4bf7b | `codex exec -s read-only` | APPROVED, 0 open | [code-be-r1](../reviews/2026-11-12-po-draft-idempotency-code-be-r1.md); #303 G2 ticked |
| integrate-O7 | – | orchestrator | aeb4bf7b + 5839a428 → d9663f2b | `git merge --no-ff` be, fe; `git merge origin/main` (17 commits; lessons index conflict: own L145 renumbered to L148, main's L147 covers the check:security two-dot drift) | 0 | merges `6e354f64`, `f38b580b`, `d9663f2b` |
| docs | T6 | orchestrator | d9663f2b → 66273fb3 | `postman:validate`; `git diff --check` | 0 | module docs, PRD, Postman (3 create requests), UIT DI1–DI6; BR7 gained the lock-timeout 409 from be security F1; #305 T6 ticked |
| baseline-backend-verify | – | orchestrator | 66273fb3 | `backend-verify.ts` (all default steps) | 0: conventions 0 error 1 warn (R007 legacy); arch 23; shared 1293; API test 5360 pass 0 fail; parity --strict 0; web turbo typecheck; security PASS (41 files, 2 scopes) | `/tmp/po-draft-idempotency/o7-backend-verify.txt` |
| baseline-frontend-verify | – | orchestrator | 66273fb3 | web `check`; `test:logic`; `test:ui`; route tree; `verify-greps.ts` | 0: 0 error 1 warn (F003 legacy); logic 2616; ui 1768; route tree clean; greps no hit (187 lines). Step 0 reused from backend-verify; build skipped (no route, config, or dependency change) | `/tmp/po-draft-idempotency/o7-fe-*.txt` |
| review-CODE-branch-r1 | – | codex:gpt-6-luna (medium) | 26d12105 | `codex exec -s read-only` | APPROVED, 0 open | [code-branch-r1](../reviews/2026-11-12-po-draft-idempotency-code-branch-r1.md) |
| finish-O8 | – | orchestrator | 70f7a025 | `check-protected-branch`; `check-commit-msg --range origin/main..HEAD`; `check:security`; `check-parity --strict`; `lessons check`; `postman:validate`; arch without env files (L065); `test:migration` | 0 each: 30 subjects ok; security PASS (42 files, 2 scopes); parity 0; lessons ok; arch 23 pass; migration 240 pass. Code unchanged since 66273fb3, so the baseline verify rows stand (docs-only commits after it) | lessons: L148 (T1 scope gap); be RED pipe run is covered by L110, no new lesson |
