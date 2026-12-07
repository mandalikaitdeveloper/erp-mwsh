# Plan: item master data guards (Foundation F3, unit name rule)

Date: 2026-12-07 · Branch: `feature/item-master-data-guards` (flow §2.0) · Tier: Full (a `be` and an `fe` track, one module)
Modules: [master unit](../modules/master/unit/README.md)

## Change brief

- F3 (S6 of [slices-todo](../modules/item/slices-todo.md)) asked for delete guards that count items. Discovery found that only the unit has a delete, and BR4 already guards it. F3 now holds the unit name rule of issue #796 ([README](../modules/master/unit/README.md) BR5–BR9, AC3–AC11, AB5).
- Backend: `unit.service.ts` `create` and `update` write the plain slug `normalizeSlug(name)` with no number suffix. P2002 on `units.slug` maps to 409 `UNIT_NAME_TAKEN` with `details` path `name` ([api.md](../modules/master/unit/api.md)). A rename to the slug of the unit's current name keeps the stored slug (BR6).
- Frontend: the unit dialog shows the 409 under "Nama Unit" shows other confirmed failures as an `errorAtom` toast, and adopts DS-M07 for a lost answer (BR9; [ui.md](../modules/master/unit/ui.md) → Unit name rule). The helper `isConflictDetailsBody` moves from `features/forecast/settings/` to `src/lib/utils/` (second user, DRY).
- Schema inspected: model `Unit` has `slug @unique`; no Prisma or `@erp/shared` change, so no contract lock (flow §6.2 step 1). The error code is a `ConflictError` string, like `UNIT_IN_USE`.
- Non-goals: no merge of existing duplicates (BR7), no migration, no `normalizeSlug` change (`M²` / `M` ASSUMPTION), no size or category delete, no item unit resolution change, no `idempotency_key` on the unit contract (BR9).

## Per position

Hand-off order: SA → ARC → BE / FE → ARC (records) → QA (`docs/team.md` → Hand-offs). One holder holds every position.

| Position | Holder | Tasks | Done when | Hand-off to |
|---|---|---|---|---|
| SA | Mikael Aditya N | T1–T3 | Ready stop passed (`f4cd90c24`); `self-review SA` row | ARC (Mikael Aditya N) |
| ARC | Mikael Aditya N | T4–T5, T13–T14 | Start bundle approved, `self-review ARC` row, the approved plan commit is the hand-off SHA. Records: module docs `implemented`, PRD row, Postman | BE, FE (Mikael Aditya N); after T14: QA |
| BE | Mikael Aditya N | T6–T8 | T6 in the ledger, unit tests and API type check green, `self-review BE` with the security checklist | ARC for records |
| FE | Mikael Aditya N | T9–T12, T19 | T9, T10, T19 in the ledger, affected tests and web type check green, `self-review FE` with the security checklist | ARC for records |
| QA | Mikael Aditya N | T15–T18 | CODE branch review `APPROVED`, QA report PASS, no open high or medium finding, sign-off | User (end stop) |

The full gate (`backend-verify`, `frontend-verify`) runs once on the final commit in `branch-finish` §2. It is not a task.

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Rules | Verification | Depends |
|---|---|---|---|---|---|---|---|---|
| T1 | docs | SA | discovery | `docs/modules/master/unit/README.md`, `docs/modules/master/unit/ui.md` (Unit name rule) | `feature-discovery`, `module-documentation` | – | Ready stop recorded (`f4cd90c24`, before this plan) | – |
| T2 | docs | SA | self-review | – | `feature-discovery` | – | Ledger row `self-review SA`: every BR5–BR8 has an AC, BR5 has negative cases (AC3, AC5, AC6), every dialog element names its source | T1 |
| T3 | docs | SA | hand-off | – | none (hand-off) | – | Hand-off note in README `## Ready`: commit `f4cd90c24`, next ARC (Mikael Aditya N). SA stops | T2 |
| T4 | docs | ARC | self-review | – | `feature-plan` | – | Ledger row `self-review ARC` before the start bundle: plan checklist; no contract task (schema fits, brief) | T3 |
| T5 | docs | ARC | hand-off | – | none (hand-off) | – | Approved plan commit = hand-off SHA; next BE and FE (Mikael Aditya N). ARC stops until T8 and T12 | T4 |
| T6 | be | BE | service | `apps/api/src/modules/application/master/unit/unit.service.ts`, `apps/api/src/test/master/unit/unit.service.test.ts`, `apps/api/src/test/master/unit/unit.routes.test.ts` | `backend-endpoint`, `backend-database`, `backend-testing` | D13, E01, A04, T07 | `bun run --cwd apps/api test src/test/master/unit/` fails first on AC3, AC5, AC6, AC7, AC8 (service) and on the 409 body of AC3 (route: status, `code` `UNIT_NAME_TAKEN`, `details[0].path` `["name"]`); then green with AC4 and the 400 for a name without a valid slug; `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api typecheck`. See N1, N2 | T5 |
| T7 | be | BE | self-review | – | `backend-security-review` | – | Unit tests and API type check green; security evidence file; ledger row `self-review BE` (AB5, D14 race test AC6) | T6 |
| T8 | be | BE | hand-off | – | none (hand-off) | – | `feature/item-master-data-guards-be` merged into `feature/item-master-data-guards` (`feature-execute` §5, solo inline subagent tracks; one holder, no track PR); next ARC for records. BE stops | T7 |
| T9 | fe | FE | ui | `apps/web/src/features/forecast/settings/conflict-details.ts` (move to `apps/web/src/lib/utils/conflict-details.ts`), `apps/web/src/features/forecast/settings/components/buffer-form-dialog.tsx`, `apps/web/src/features/forecast/settings/components/anchor-group-form-dialog.tsx` | `frontend-dev-flow`, `frontend-forms` | FS1, A08 (lib never imports features) | Same behavior: `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/web typecheck`; `bun run --cwd apps/web test:ui src/test/forecast/settings/components`; `rg -n conflict-details apps/web/src` shows only the `lib/utils` path. See N3 | T5 |
| T19 | fe | FE | api-client | `apps/web/src/features/master/unit/unit.service.ts`, `apps/web/src/features/master/unit/use.unit.ts`, `apps/web/src/test/master-unit/unit.service.test.ts`, `apps/web/src/test/master-unit/use.unit.test.tsx` | `frontend-api-client`, `frontend-forms`, `frontend-testing` | FS12 (without key, README SOP), FQ08, FT02 | `bun run --cwd apps/web test:logic src/test/master-unit` fails first: create and update opt in to `throwOnUnknownOutcome` (exact call list); a lost answer is uncertain; "Kirim Ulang" sends the same payload; resend 201 or 200 resolves success (AC10); create and rename resend 409 `UNIT_NAME_TAKEN` stay uncertain with the name-taken flag (AC11 a, c); resend 403 stays uncertain (AC11 d); a first-send rejection unlocks; a refresh failure after success keeps the success. Then green; web typecheck. See N5 | T9 |
| T10 | fe | FE | form | `apps/web/src/features/master/unit/components/unit-form-dialog.tsx`, `apps/web/src/features/master/unit/components/index.tsx` (list search from "Periksa Data"), `apps/web/src/test/master-unit/components/unit-form-dialog.test.tsx` | `frontend-design`, `frontend-forms`, `frontend-ui`, `frontend-testing` | DS-F04, DS-M01, DS-M06, DS-M07 | `bun run --cwd apps/web test:ui src/test/master-unit` fails first: (0) the form renders in a side panel (`Sheet`), not a `Dialog` (DS-F04); (a) 409 with `details` path `name` shows "Nama unit sudah ada" under "Nama Unit", dialog open (AC9, create and edit); (b) 409 without `details` calls the `errorAtom` toast, dialog open; (c) uncertain shows the DS-M07 title, body, "Periksa Data", "Kirim Ulang", read-only field, no error toast (AC10); (d) "Kirim Ulang" 201 closes the dialog and shows the success toast (AC10); (e) create resend 409 shows the name-taken message and stays uncertain (AC11 a); (f) "Periksa Data" closes the dialog and the list search holds the name (AC11 b); (g) rename resend 409 shows the same message and stays uncertain (AC11 c); (h) close while uncertain asks "Tutup tanpa memastikan status?"; (i) a refresh failure after a save shows the list `Alert` "Unit tersimpan. Data terbaru gagal dimuat." with "Muat Ulang" (AC12). Then green; web typecheck; visual: unit dialog uncertain state. See N4 | T19 |
| T11 | fe | FE | self-review | – | `frontend-security-review` | – | Affected tests and web type check green; security evidence file; ledger row `self-review FE`; each `ui.md` Elements row and permission matrix line checked against the component (L230) | T10 |
| T12 | fe | FE | hand-off | – | none (hand-off) | – | `feature/item-master-data-guards-fe` merged into `feature/item-master-data-guards` after the `be` merge; next ARC for records. FE stops | T11 |
| T13 | docs | ARC | docs | `docs/modules/master/unit/` (README BR5–BR9 and AC3–AC11 `implemented` with test titles, api.md, ui.md), `docs/modules/item/slices-todo.md` (F3 row, S6 last line), `docs/prd/README.md`, `apps/api/docs/postman/erp-flamboyan.postman_collection.json` (409 example on `POST /master/unit`) | `module-documentation` | – | Links resolve; status `implemented`; PRD row `qa`, `Next: QA`; `bun run --cwd apps/api postman:validate`; committed before the CODE branch review | T8, T12 |
| T14 | docs | ARC | hand-off | – | none (hand-off) | – | Records commit; next QA (Mikael Aditya N). ARC stops | T13 |
| T15 | qa | QA | black box | `docs/qa/2026-12-07-item-master-data-guards.md` → Black box | `backend-testing`, `frontend-testing` | – | One BB case per AC3–AC11, plus AB5 and a 403 without `master:unit:create`; every row PASS (live dialog check for AC9 on the dev server) | T14 |
| T16 | qa | QA | white box | `docs/qa/2026-12-07-item-master-data-guards.md` → White box, Security review | `backend-security-review`, `frontend-security-review`, `backend-code-review`, `frontend-code-review` | – | One WB row per BR5–BR9 with `path:line` and its test; security evidence files PASS; CODE branch review (codex) `APPROVED` | T14 |
| T17 | qa | QA | self-review | – | none (QA checklist: docs/qa/README.md) | – | Ledger row `self-review QA`: every AC has a BB case, every BR has a WB row, every finding has a status | T15, T16 |
| T18 | qa | QA | hand-off | `docs/qa/2026-12-07-item-master-data-guards.md` → Sign-off | none (hand-off) | – | QA sign-off, then `branch-finish` (push, draft PR to `staging` that closes #796, CI check; the PR body repeats the README Rollout query, BR7); end stop to the user | T17 |

Notes:
- N1: Present code: `unit.service.ts:44-66` `generateUniqueSlug` loops on `-2`, `-3`; `create` (`:106`) and `update` (`:125`) call it and map P2002 to 400 "Slug unit sudah digunakan". T6 removes the loop and writes the plain slug; P2002 and a pre-check hit map to `ConflictError("Nama unit sudah ada", "UNIT_NAME_TAKEN", [{ path: ["name"], message: "Nama unit sudah ada" }])`, like `forecast/rm/buffer/buffer.service.ts:38`. The 400 for an empty slug stays. P2002 inside `$transaction` aborts the transaction; map it after the transaction, as today.
- N2: `update`: when `name` is sent and `normalizeSlug(name) === normalizeSlug(existing.name)`, keep `existing.slug` (BR6, AC7, AC8). Otherwise use the plain slug. AC6 is a parallel test: two `create` calls with `Promise.allSettled`, one fulfilled, one rejected with the 409, one `box` row.
- N3: A08 forbids `src/lib/` importing `src/modules/`; the moved helper imports nothing from a feature. No test imports the old path (grep 2026-12-07).
- N4: Present code: `unit-form-dialog.tsx:51-53` calls only `handleApiFormError`, so a 409 or any non-400/422 error shows nothing. T10 keeps that call first, then maps a 409 with `details` to the field (pattern `buffer-form-dialog.tsx:86-99`), else sets `errorAtom` for a confirmed failure. The uncertain state uses the outcome hook of T19.
- N5: Present code: `use.unit.ts:44-73` `useFormInventoryUnit` is two plain `useMutation` hooks. T19 moves them onto `useCommandOutcome` (`apps/web/src/hooks/use-command-outcome.ts`, ADR 0015) with a client attempt key that the service does not send (the unit contract has no `idempotency_key`, BR9). `postReplayCodes`: none (no server replay check). A resend 409 keeps the outcome uncertain with a name-taken flag, as the FG builder `skuTaken`. Reference: the tracking shipment sheet (FS12). Callers of `useFormInventoryUnit` (grep 2026-12-07): `unit-form-dialog.tsx` and the tests `use.unit.test.tsx`, `components/unit-form-dialog.test.tsx`.
- N6: Tracks run in separate worktrees (flow §6.1): `feature/item-master-data-guards-be` and `-fe` from the Fork SHA (the approved plan commit). The `fe` track owns `apps/web/src/lib/utils/conflict-details.ts` (§6.3 Frontend wiring, one writer).

## Ownership

| Track | Owner | Worktree / branch | May write | Must not write |
|---|---|---|---|---|
| be | claude:sonnet subagent (inline), holder BE | `feature/item-master-data-guards-be` (own worktree) | `apps/api/src/modules/application/master/unit/`, `apps/api/src/test/master/unit/` | `apps/web/`, `packages/`, `apps/api/prisma/` |
| fe | claude:sonnet subagent (inline), holder FE | `feature/item-master-data-guards-fe` (own worktree) | `apps/web/src/features/master/unit/`, `apps/web/src/test/master-unit/`, `apps/web/src/lib/utils/conflict-details.ts` (only file under `lib/`), the two forecast settings dialogs and the old `conflict-details.ts` of T9 | `apps/api/`, `packages/` |
| docs | this session (ARC) | `feature/item-master-data-guards`, after T8 and T12 | `docs/modules/master/unit/`, `docs/modules/item/slices-todo.md`, `docs/prd/README.md`, Postman collection, the plan's ledger | `apps/*/src/`, `packages/` |
| qa | this session (QA) | `feature/item-master-data-guards`, after T14 | `docs/qa/2026-12-07-item-master-data-guards.md`, `docs/reviews/`, the plan's ledger | `apps/`, `packages/`, `docs/modules/` |

## Execution Context

- Execution mode: `1` (Full execution; user, start bundle 2026-12-07)
- Transport: `inline` (Agent tool subagents in track worktrees, N6; this session has no Orca terminal handle)
- Orchestrator: `none`
- Doc author: `claude:claude-opus-5-5`
- Doc reviewer: `codex:gpt-6-luna` effort high, one combined DESIGN+PLAN review (user 2026-12-07, Full tier exception)
- Main executor: `none` (no contract task)
- Parallel executors: `be = claude:sonnet (subagent); fe = claude:sonnet (subagent)` (user answer "sonnet inline", 2026-12-07)
- Per-position fields: `SA executor = claude:claude-opus-5-5; Contract executor = n/a; be run shape = inline; fe run shape = inline; Code reviewer (branch) = codex:gpt-6-luna medium; QA final reviewer = codex:gpt-6-luna medium`
- Code reviewer: `codex:gpt-6-luna` effort medium (`cli`, `codex exec -s read-only` with saved diffs)
- Review cap: 2
- Finish: `push + draft PR + CI check` (PR to `staging`, closes #796)
- GitHub tracking: `yes`
- Team mode: `team`
- Positions: `SA=Mikael Aditya N; ARC=Mikael Aditya N; BE=Mikael Aditya N; FE=Mikael Aditya N; QA=Mikael Aditya N`
- QA report: `docs/qa/2026-12-07-item-master-data-guards.md`
- Contract SHA: `n/a` (no contract lock)
- Fork SHA: `PENDING`
- Base commit: `PENDING`
- Environment per track: `PENDING`

## GitHub

- Milestone: #70
- Phase issues: SA #809, ARC #810, BE #811, FE #812, QA #813
- Issues: be #814, fe #815 (docs and qa run on the phase issues ARC #810 and QA #813)
- Branch cleanup: ask after merge (repo setting off, `POLICY.md`)

## Ledger

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| self-review SA | – | claude:claude-opus-5-5 | `f4cd90c24` | – | – | BR5–BR8 each have an AC; BR5 negatives AC3, AC5, AC6; ASSUMPTION `M²`/`M` recorded; Coverage all Clear or N/A |
| self-review ARC | – | claude:claude-opus-5-5 | `25d58b1ca` | plan-checks greps (old 400 text, `generateUniqueSlug`, `conflict-details` importers) | 0 | No test asserts the old suffix or 400; two importers of `conflict-details` listed in T9; every BR5–BR8 and AC3–AC9 maps to T6 or T10 Verification; no contract task |
| start bundle | – | user | `a934ef1e7` | – | – | Docs and plan approved; mode 1; review r1–r3 records in `docs/reviews/2026-12-07-item-master-data-guards-design-plan-r{1,2,3}.md` |
| scope change | T10 | user | `e5005de1c` | – | – | DS-F04 adoption: the unit form moves to a side panel (user 2026-12-07, before the fe dispatch) |
| build | T6 | worker-be:claude-sonnet-5-5 | e5005de1c → 78b6da6d2 | `bun run --cwd apps/api test src/test/master/unit/` (RED 27 pass 4 fail, then GREEN 31 pass) | 1, then 0 | `/tmp/item-master-data-guards/red.txt`, `green.txt`; AC7, AC8 passed before the change (regression guards); old suffix test replaced; worker did not read the REQUIRED SKILL files (deviation, CODE review checks the catalogs) |
| security | T6 | worker-be:claude-sonnet-5-5 | 78b6da6d2 → 092f7f3ee | `backend-security-review`; API gate; `check:parity` | 0 | `docs/reviews/2026-12-07-item-master-data-guards-be-security.md` (5 info, Status PASS); self-review BE |
| security fix | T6 | worker-be:claude-sonnet-5-5 | 092f7f3ee → 85c06c4fc | OWASP coverage block completed (CODE be r1 F1) | – | evidence file, 17 rows |
| code-be | – | codex:gpt-6-luna medium | 092f7f3ee; 85c06c4fc | CODE review r1 REVISE (1 medium, evidence format), r2 APPROVED | – | `docs/reviews/2026-12-07-item-master-data-guards-code-be-r{1,2}.md` |
| hand-off be | – | claude:claude-opus-5-5 (ARC) | 85c06c4fc → merge | `git merge --no-ff feature/item-master-data-guards-be` | 0 | be track merged into the plan branch |
| build | T9 | worker-fe:claude-sonnet-5-5 | 39dcf51b3 → 4d0177af8 | typecheck; `test:ui src/test/forecast/settings/components` | 0; 0 | 253 tests; `rg conflict-details` shows only the `lib/utils` path |
| build | T19 | worker-fe:claude-sonnet-5-5 | 4d0177af8 → e561457f4 | `test:logic src/test/master-unit`; typecheck | 1 then 0; 0 | `/tmp/item-master-data-guards/fe/t19-{red,green}.log`; the old dialog UI test stayed red at this commit until T10 |
| build | T10 | worker-fe:claude-sonnet-5-5 | e561457f4 → df79409fb | `test:ui src/test/master-unit`; `test:logic`; typecheck | 1 then 0; 0; 0 | `/tmp/item-master-data-guards/fe/t10-{red,green}.log`; DS-O05 discard guard added (frontend-forms) |
| security | T9, T19, T10 | worker-fe:claude-sonnet-5-5 | df79409fb → 3934e6661 | `frontend-security-review`; web gate; verify-greps | 0; 0; 0 | `docs/reviews/2026-12-07-item-master-data-guards-fe-security.md` (3 info, Status PASS); self-review FE |
| scope gap | T10 | claude:claude-opus-5-5 (ARC) | – | – | – | The ui.md refresh-failure row (DS-M07) had no AC; added AC12 and sent to the fe worker. Plan T10 Verification gets clause (i) |
| build | T10 (i), AC12 | worker-fe:claude-sonnet-5-5 | 3934e6661 → cf3b095f3 | test:ui and test:logic master-unit; typecheck; web gate; verify-greps | 1 then 0; 1 then 0; 0; 0; 0 | `/tmp/item-master-data-guards/fe/ac12-*.log` |
| fix | T19, T10 (CODE fe r1) | worker-fe:claude-sonnet-5-5 | cf3b095f3 → dd581ae06 | FQ08 paths and AC12 resend tests; web gate | 0 | `/tmp/item-master-data-guards/fe/fq08-break.log` |
| fix | T19 (CODE fe r2) | worker-fe:claude-sonnet-5-5 | dd581ae06 → acbbddff2 | resend after a rejected resend; web gate | 0 | `/tmp/item-master-data-guards/fe/f1-break.log` |
| code-fe | – | codex:gpt-6-luna medium | cf3b095f3; dd581ae06; acbbddff2 | CODE review r1 REVISE (2 slices, FQ08 and AC12 test gaps), r2 REVISE (1 medium), r3 scope-limited APPROVED | – | `docs/reviews/2026-12-07-item-master-data-guards-code-fe-r{1,2,3}.md` |
| hand-off fe | – | claude:claude-opus-5-5 (ARC) | acbbddff2 → merge | `git merge --no-ff feature/item-master-data-guards-fe` | 0 | fe track merged into the plan branch |
| records | T13 | claude:claude-opus-5-5 (ARC) | c1742df8b → (this commit) | `bun run --cwd apps/api postman:validate` | 0 | Unit README BR5–BR9 and AC3–AC12 implemented with test titles; api.md, ui.md; slices-todo F3 row and S6 line; PRD row `qa`, Next QA; Postman `Create Unit` with the 409 example |
| verify | – | claude:claude-opus-5-5 (QA) | 21f98bb7d | check:bun; api gate; api test; parity --strict; web gate; web test:ui; check:security | 0 (all) | api 12360 pass; security-quality PASS (36 files, 2 scopes); `/tmp/item-master-data-guards/verify/` |
| code-branch | – | codex:gpt-6-luna medium | 21f98bb7d | CODE branch review r1 APPROVED (1 low, fixed 271d99053) | – | `docs/reviews/2026-12-07-item-master-data-guards-code-branch-r1.md` |
| qa black box | – | claude:claude-opus-5-5 + haiku (live UI) | 271d99053 | API BB1–BB11 (python), live UI BB12–BB20b (Playwright via proxy) | – | 20 of 21 PASS; BB17 FAIL → Q1; Q2 from the fe worker note |
| fix | T10 QA Q1 | worker-fe:claude-sonnet-5-5 | 271d99053 → 134e92160 | test:ui, test:logic master-unit, web gate, verify-greps | 0 | `/tmp/item-master-data-guards/fe/q1-{red,green}.log`; lesson L511 |
| fix | T10 QA Q2 | worker-fe:claude-sonnet-5-5 | 134e92160 → 0e3b04d1f | test:ui, test:logic master-unit, web gate, verify-greps | 0 | `/tmp/item-master-data-guards/fe/q2-{red,green}.log`; merged 2529fac48 |
| code-qa-fix | – | codex:gpt-6-luna medium | 0e3b04d1f; f6dcc8c4a | CODE review of the Q1 and Q2 fixes: r1 REVISE (1 medium, reopen after an outside close), r2 APPROVED | – | `docs/reviews/2026-12-07-item-master-data-guards-code-qa-fix-r{1,2}.md` |
| fix | T10 review F1 | worker-fe:claude-sonnet-5-5 | 0e3b04d1f → f6dcc8c4a | test:ui, test:logic master-unit, web gate, verify-greps | 0 | `/tmp/item-master-data-guards/fe/f1b-{red,green}.log` |
| qa live rerun | – | haiku (Playwright) | 2529fac48 | BB12–BB22 live, proxy modes | 0 | 12 of 12 PASS; `.design-board/qa/item-master-data-guards/ui-qa-results-r2.json`, `ui-qa-r2-extra-results.json` |
| verify | – | claude:claude-opus-5-5 (QA) | 66570c401; 516bd885d | check:bun; api gate; web gate; parity --strict; check:security; api test; web test:ui | 0 (final runs) | first runs at 66570c401: 12 api and 1 web timeouts under load from a parallel session (untouched modules); reruns green: api 12360 pass, web ui 4946 pass |
| self-review BE | – | worker-be:claude-sonnet-5-5 | 85c06c4fc | backend-security-review checklist | – | `docs/reviews/2026-12-07-item-master-data-guards-be-security.md` |
| self-review FE | – | worker-fe:claude-sonnet-5-5 | 516bd885d | frontend-security-review checklist, QA fixes re-review | – | `docs/reviews/2026-12-07-item-master-data-guards-fe-security.md` |
| self-review QA | – | claude:claude-opus-5-5 (QA) | 516bd885d | QA checklist (`docs/qa/README.md`) | – | every AC3–AC12 has a BB case, every BR5–BR9 has a WB row, Q1–Q3 fixed; `docs/qa/2026-12-07-item-master-data-guards.md` PASS |
| merge | – | claude:claude-opus-5-5 (ARC) | 61c83e5fc → 4f64b3f5f | `git merge origin/staging` (#798, #799); conflicts in `master/unit/components/index.tsx` and `docs/lessons/README.md` resolved; lessons renumbered L505, L506 first | 0 | web typecheck 0; 2 AC12 UI tests red after the merge |
| fix | T10 AC12 after the merge | worker-fe:claude-sonnet-5-5 | 4f64b3f5f → 0ee98ff20 | test:ui, test:logic, web gate, verify-greps | 0 | `/tmp/item-master-data-guards/fe/ac12b-{red,green}.log` |
| fix | T10 merge review F1, F2 | worker-fe:claude-sonnet-5-5 | 0ee98ff20 → 735daa0c2 | same | 0 | `f1c-{red,green}.log` |
| fix | T10 QA Q4 | worker-fe:claude-sonnet-5-5 | 735daa0c2 → a8b80dee7 | same | 0 | `q4-{red,green}.log`; lesson L512 |
| code-merge | – | codex:gpt-6-luna medium | 0ee98ff20; 735daa0c2; a8b80dee7 | r1 REVISE (1 medium, 1 low), r2 REVISE (F2 rejected with evidence), r3 scope-limited APPROVED | – | `docs/reviews/2026-12-07-item-master-data-guards-code-merge-r{1,2,3}.md` |
| verify (api part) | – | claude:claude-opus-5-5 (QA) | 0ee98ff20 | check:bun; api gate; api test; parity --strict | 0 | apps/api unchanged after 0ee98ff20; `/tmp/item-master-data-guards/verify4/` |
| verify (web and repo) | – | claude:claude-opus-5-5 (QA) | d44814afb | check:bun; web gate; web test:ui; web build; parity --strict; check:security; postman:validate; plan-gate; commit-msg; lessons check | 0 (lessons 1 → fixed: L512 sentence length) | `/tmp/item-master-data-guards/verify5/` |
| qa live r3, r4 | – | haiku (Playwright) | 0ee98ff20; a8b80dee7 | BB12–BB24 live | – | r3: BB13, BB14 FAIL → Q4; r4: all PASS (BB24 expectation corrected: busy skeleton during the reload, DS-M04) |
| self-review QA | – | claude:claude-opus-5-5 (QA) | a8b80dee7 | QA checklist after the merge | – | QA report updated: BB1–BB26, WB1–WB7, Q1–Q5 fixed, Result PASS |
| merge | – | claude:claude-opus-5-5 (QA) | 67afe1e53 → 9f6a35afa | `git merge origin/staging` (#816); conflicts in `docs/lessons/README.md` and `docs/modules/item/slices-todo.md` resolved; lessons renumbered L505–L507 → L510–L512 (L118); no code file changed on both sides | 0 | postman:validate 0; parity --strict 0; api + web typecheck 0; api `src/test/master/unit` 100 pass; web master-unit logic 41 + ui 80 pass; lessons check ok; no lesson |
