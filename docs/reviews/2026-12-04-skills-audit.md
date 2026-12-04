# Skills audit — 2026-12-04

Scope: all 39 skills in `.agents/skills/` (~19,700 markdown lines, ~175k words).
Method: four read-only subagents (Claude Opus 5.5) each read one group in full and
checked references with `ls` and `grep`. The main session checked the key claims against the code.
Branch: `docs/skill-guidance-fixes`. Plan: `docs/plans/2026-12-04-skill-guidance-fixes.md`.

Labels: [Certain] = checked in the code or the file, [Likely] = strong inference, [Guessing] = gap filled.

## Summary

- Wrong guidance is the main problem, not size. More than 25 places no longer match the code
  or contradict another skill. [Certain]
- Compaction saves about 2,100 lines (about 12–15% of the words). [Likely]
- Order: fix the wrong guidance first (step 1), then compact (step 2). A merge before the fix
  copies the wrong text into the merged file.

| Group | Skills | Words | Realistic saving |
|---|---|---|---|
| Workflow | start-feature, feature-discovery, feature-design, feature-plan, feature-execute, feature-context-load, branch-finish, bug-fix, orchestrator, lessons-learned, module-documentation, design-board, github-tracking | ~43k | 450–550 lines |
| Backend layer | backend-dev-flow, backend-module, backend-endpoint, backend-database, backend-auth, backend-jobs | ~44k | 600–750 lines |
| Frontend layer | frontend-dev-flow, frontend-api-client, frontend-route, frontend-forms, frontend-design, frontend-ui, frontend-auth | ~44k | 450–500 lines |
| Gates and cross-track | backend/frontend testing, security-review, code-review, verify; import-pipeline, export-csv, print-report, sheet-sync, file-upload | ~43k | ~580 lines |

Largest skills by words: backend-dev-flow 24,927 · orchestrator 12,089 · frontend-design 12,011 ·
frontend-dev-flow 9,898 · backend-database 6,539.

## A. Wrong guidance (input for step 1)

IDs are used by the plan.

### A1. Backend layer

| ID | Where | Problem | Fact |
|---|---|---|---|
| B1 | `backend-dev-flow/references/rules/testing.md:66`, `rules/bootstrap.md:83` | "The suite runs serially (`--serial`)" | `apps/api/package.json:27` `test` runs `scripts/test-parallel.ts` (ADR 0011) [Certain] |
| B2 | `backend-database/references/schema-design.md:71,73`, `soft-delete.md:180` | Raw SQL examples use a bare `now()` | R010 rejects it [Certain] |
| B3 | `backend-dev-flow/references/rules.md:20-47`, `rules/typescript-code.md:5` | Checker table has no R012/R013 rows; text says the check enforces only R001, R008, R009 | G06 and D07 cite R012/R013 [Certain] |
| B4 | `rules/security.md:137,172` | `nextDocumentNumber(tx, …)` | Real: `nextStockDocumentNumber("RJF")` without `tx` (`reject.service.ts:241`) [Certain] |
| B5 | `rules.md` S03, `rules/security.md:63`, `rules/owasp.md` | `SENSITIVE_KEY` | Real: `SENSITIVE_WORDS` / `isSensitiveKey`, word match (`logger.ts:6,20`) [Certain] |
| B6 | `rules/typescript-code.md:181` (C04), `rules/security.md:392` (S23) | "Exchange-rate fetch has no timeout" | Fixed: `AbortSignal.timeout` (`exchange-rate.worker.ts:99`) [Certain] |
| B7 | `backend-jobs/references/outbox.md:19`, `sheet-sync/references/backend.md:3` | Cite `sheet-sync.md` / `backend-jobs/references/sheet-sync.md` | File does not exist; point to the `sheet-sync` skill [Certain] |
| B8 | `backend-dev-flow/references/rules.md` checker row D1 | "Only the service imports `config/prisma.ts`" | Correction during T1: arch D1 forbids it only in controller, route, and schema files (and forecast `internal/`). `backend-database/SKILL.md:10` was right; the checker row was wrong [Certain] |
| B9 | `backend-auth/SKILL.md:96`, `rules/api.md` H05 vs `rules/security.md:230` | Self-action is 403 in one place, 400 `QC_APPROVAL_ACTOR_INVALID` in the other | Needs one rule [Likely] |
| B10 | `rules/jobs.md:12`, `rules/app-and-state.md:40` | API creates queues lazily | `module-jobs.md:36` and `supplier-import.queue.ts:5` create the queue at top level [Likely] |
| B11 | `backend-module/templates/02`, `03`, `backend-database/references/queries.md:71` | Three different sort-key lists | `supplier.service.ts:63` allows more keys [Certain, minor] |
| B12 | `rules/security.md` S20–S26, `backend-jobs/references/schedules.md` and others | About 20 stale line numbers (`app.ts:76`→91, `app.ts:92`→107, `schema.prisma:834`→1002, …) | Remove line numbers; cite the symbol [Certain] |

### A2. Gates and cross-track

| ID | Where | Problem | Fact |
|---|---|---|---|
| G1 | `backend-verify/SKILL.md:3,45` | Step 8 called "serial" | Same as B1 [Certain] |
| G2 | `frontend-verify/SKILL.md:34` | `bun run check:parity` without `--strict` | AGENTS.md DoD and `backend-verify:46` use `--strict` [Certain] |
| G3 | `frontend-code-review/SKILL.md:40` | Looks only for `*-fe-security.md` | `scripts/check-security-quality.ts:240` accepts any `*-security.md` [Certain] |
| G4 | `backend-security-review:260` vs `frontend-security-review:207` | PASS when "no 🔴 remains" vs "no open finding" | Needs one rule [Certain] |
| G5 | `backend-testing/SKILL.md:82` vs `backend-verify/SKILL.md:96` | `test:setup` recommended without the worktree warning | Never from a worktree (L091) [Certain] |
| G6 | `backend-testing/SKILL.md:119-133` | "Known gaps" | All three fixed (`isMigrationTestDatabaseUrl`, `forecast-growth.seed.test.ts:22`) [Certain] |
| G7 | `export-csv/references/backend.md:140-145`, impl `:35` | "No report route has rateLimiter" | `sales-analytics.route.ts:15`, `discontinue/material/material.route.ts:19` have one [Certain] |
| G8 | `sheet-sync/references/backend.md:38-40`, checklist `:145`, impl `:33` | Add a `'` prefix in `<x>ToDataRow` | `google-sheets.ts:2-8` escapes every cell (`escapeSpreadsheetFormula`) [Certain] |
| G9 | `print-report/references/frontend.md:79-81` | `features/forecast/components/print-host.ts`; "move it when a second module uses it" | Moved to `apps/web/src/lib/utils/print-host.ts`, used by sales-analytics [Certain] |
| G10 | `frontend-testing/SKILL.md:154,194`, `references/patterns.md:319` | `scripts/browser_session.py` reads like the repo root | File is `.agents/skills/frontend-testing/scripts/browser_session.py` [Likely] |
| G11 | `import-pipeline/SKILL.md:132`, `references/plan-rows.md` | Requires a new `*-import-fe-uit.md`; no Owner column, no qa row | feature-plan rule 5: QA cases go to `docs/qa/`, no new UIT [Certain] |
| G12 | Plan rows of import/export vs print/sheet/file-upload, `backend-testing:103` | Three per-module test commands | Align on one form with `--timeout 60000` (L029) [Certain] |
| G13 | `import-pipeline/SKILL.md:167` vs `frontend-security-review:145`, `file-upload/references/frontend.md:64` | Hidden native file input forbidden vs prescribed | No shadcn file input exists (`file-upload` impl `:41`) [Likely] |
| G14 | `backend-verify` step 10 vs `frontend-verify` step 0 | Web typecheck filters differ | Minor [Certain] |
| G15 | BE vs FE security review `:16` | Gate order differs (after tests vs before tests) | Flow §7 decides [Certain] |

### A3. Frontend layer

| ID | Where | Problem | Fact |
|---|---|---|---|
| F1 | `frontend-route/SKILL.md:135`, `references/list-modes.md:8`, `frontend-dev-flow/references/architecture.md:65` | No screen uses list mode 2 or 3 | PO lists use mode 3 (`loadMore=`) [Certain] |
| F2 | `list-modes.md:31,45`, `frontend-route/SKILL.md:180`, `list-route.md:185` vs `frontend-ui/references/data-table.md:76` | `maxPages` required vs "set no maxPages" | Code has both: PO none (`po.queries.test.ts:91`), stock opname 10 (`stock-opname.queries.ts:40`) — policy question [Certain] |
| F3 | `list-modes.md:43`, `list-route.md:159-168` | Load-more footer does not exist | `data.tsx` has `loadMore`, `showPagination`, and an auto-load sentinel [Certain] |
| F4 | `architecture.md:59`, `frontend-api-client/references/client.md:307`, `list-modes.md:30` | Next page computed by hand | Code uses `nextListPage` (`channel.queries.ts:17`) [Certain] |
| F5 | `anti-patterns.md:19-20`, `client.md:187-195`, `frontend-api-client/SKILL.md:129`, `frontend-route/SKILL.md:111`, `search-state.md:11-12,85` | "Known bugs" in `use.charge-category.ts` (ungated refetch, debounce) and "21 other lines" | Fixed (`:36-39`, `:100`); 2 lines remain (`use.recipe.ts:107`, `po-deletion-audit-page.tsx:37`) [Certain] |
| F6 | `frontend-design/references/component-map.md:53`, `object-and-form.md:70`, `frontend-ui/references/components.md:12` | RadioGroup not installed | `components/ui/radio-group.tsx` exists and is used [Certain] |
| F7 | `frontend-auth/references/files.md:103-136,198` | Shell guard excerpt; login `notice` enum | Real: `decideShell` in `features/auth/auth.shell.ts`; enum includes `account_changed` [Certain] |
| F8 | `frontend-route/references/form-routes.md:18`, `architecture.md:119` | `purchase/po/create.tsx`, `rm-picker.queries.ts` | Do not exist [Certain]. Correction during T2: `FormulaHeader` (`recommendation-columns.tsx`) and `listPageCount` (`@erp/shared/lib/boundary`) do exist; the subagent was wrong on those two |
| F9 | `search-state.md:11` | `use.integration-client.ts:90-94` | Search input now at `:149` [Certain] |
| F10 | `actions-and-messages.md:21`, `object-and-form.md:134` vs `form-component.md:61-62`, `server-errors.md:95-96`, `ux-writing.md:109` | Dialog footer: primary first vs `[Batal] [Simpan]` vs `[Hapus] [Batal]` | Policy question; code renders `[Batal] [Simpan]` [Certain] |
| F11 | `client.md:220`, `components.md:85`, `data-table.md:141`, `react.md:34` | Toast text "berhasil"; label "Edit" | DS-W03 forbids "berhasil"; design uses "Ubah" [Likely] |
| F12 | `components.md:117` vs DS-B02, `list-and-table.md:46` | Bulk actions on the filter row | DS-B02: table toolbar beside the selected count [Certain] |
| F13 | `frontend-dev-flow/references/rules.md:29` | FA10 sits in the machine Tool ID table | Move to the FA section [Certain] |

### A4. Workflow

| ID | Where | Problem | Fact |
|---|---|---|---|
| W1 | `feature-plan/templates/plan-mini.md:40-46` | Fast plan mini has a `## Ledger` | Flow §2.1: "a plan mini and no ledger table" — policy question [Certain] |
| W2 | `branch-finish/SKILL.md:33`, `github-tracking/SKILL.md:46` | Bug tier has no plan | `bug-fix/SKILL.md:98` writes a plan mini; flow §3 [Certain] |
| W3 | `start-feature/SKILL.md:28,43,294` | Standard goes straight to plan; feature-design is "Full tier" | Same file `:233-235` and flow §3: Standard runs feature-design (delta) [Certain] |
| W4 | `orchestrator/references/roster.md:56`, `review-loop.md` step 7 | "PLAN 2 … no DESIGN review" | Flow §7: one combined DESIGN+PLAN review on Standard [Likely] |
| W5 | `feature-plan/SKILL.md:170-171` vs `branch-finish/SKILL.md:104-111`, `feature-execute/SKILL.md:152-154` | Who sets `implemented` in solo mode, and when | Needs one rule [Likely] |
| W6 | `branch-finish` §6 vs github-tracking "step 6" | Cleanup question placed after the push it must precede | [Certain] |
| W7 | `lessons-learned/references/template.md:56` | Review slice at most 30 files | `review-lessons.md:19`, prompt-review rule 8: at most 10 [Certain] |
| W8 | `start-feature` (worktree setup), `orchestrator` O3/O5, `references/transports.md` §1 | `test-environment.ts:15-17` and `:18-24` | Name check now at `:25-26`, dev-database check at `:28-34`; cite `assertTestEnvironment` [Certain] |
| W9 | `feature-execute/SKILL.md:200`, `:33` | "prompt-review.md rule 6" (reviewer runs no gate); "rule 1" (model family) | Rule 6 is two writers in one tree; the family rule is rule 0 [Certain] |
| W10 | `github-tracking/SKILL.md:71`, `references/plan.md:101` | Auto-delete setting "not recorded yet" | `POLICY.md:41` records `delete_branch_on_merge` off [Certain] |
| W11 | `github-tracking/SKILL.md:42`, `scripts/gh.ts:22` | "Split mode" | Defined nowhere [Certain] |
| W12 | `feature-discovery/SKILL.md:14` | "`docs/team.md` → QA Security" | No such heading [Certain] |
| W13 | `module-documentation/templates/postman` | `take=25`, Indonesian `_comment` | `api.md` default 20; docs are English [Certain, minor] |

## B. Duplication and compaction (input for step 2)

Ranked by lines saved. Fix section A first.

| # | Proposal | Saves |
|---|---|---|
| C1 | Remove all line numbers from skills; cite symbols | indirect (stops drift) |
| C2 | `backend-dev-flow/references/rules/security.md` 478 → ~300: one-line "Why" for S10–S26, one gaps table, single home of the S01 exceptions | ~170 |
| C3 | Merge `export-csv` and `print-report` into one table-report skill; keep popup/host, renderer, DS-P01 parts | ~150 |
| C4 | `orchestrator/references/transports.md`: move smoke-test history and dated notes to a probe log in `docs/` | ~120–150 |
| C5 | Drop stale drift tables in the five cross-track impl files; keep the canonical-files table | ~120 |
| C6 | Frontend list modes: one owner (`data-table.md`); delete `list-modes.md`; pointers elsewhere (9 copies today) | ~110 |
| C7 | D11 soft-delete retention: rule in `data.md`, how-to in `soft-delete.md` §6, "see D11" elsewhere | ~110 |
| C8 | Point to flow §5/§7 for Executor rule, position guard, plan gate list, review caps, verify-once, evidence format | ~80 |
| C9 | `frontend-design` SKILL: drop "Core rules" and "Floorplan quick pick"; point to DESIGN.md Screen Patterns | ~75 |
| C10 | One worktree-env reference (5 copies today) | ~70 |
| C11 | Gate protocol reference for BE/FE security and code review pairs | ~65 |
| C12 | S01 exceptions and 401/403 test rules once in T02 (~12 copies today) | ~60 |
| C13 | Shared cross-track reference (tier, contract lock, docs/qa rows, QA sentence, drift rule) | ~60 |
| C14 | One idempotency/outcome home (`client.md`) | ~60 |
| C15 | One copy of the charge-category list example (`list-route.md`) | ~60 |
| C16 | backend-module templates own the supplier code; `queries.md` and `soft-delete.md` §3 point to them | ~60 |
| C17 | High-miss tables in code reviews: keep rows that get missed [Guessing] | ~60 |
| C18 | feature-plan: move the L-numbered grep rules to `references/plan-checks.md` | ~50 |
| C19 | backend-jobs: merge `outbox.md` into J02; drop J08/Q1–Q4 from `setup.md` | ~50 |
| C20 | frontend-testing browser gate → `docs/testing/browser-ui.md` | ~50 |
| C21 | Two-phase migration once (6 copies today) | ~40 |
| C22 | start-feature: drop the Naming table and escalation list (flow §2.0 owns them) | ~40 |
| C23 | Errors: merge `architecture.md` E01–E05 with `errors.md` | ~40 |
| C24 | backend-auth: drop `rbac.md` checklist and mistakes table, `implementation.md` rate-limit section | ~40 |
| C25 | Point to AGENTS.md DoD and Testing policy instead of restating | ~40 |
| C26 | dev-flow SKILL §4 rule summaries (BE and FE) → pointer to `rules.md` | ~35 each |
| C27 | Verify pair: share bounded-verification and Lessons text | ~35 |
| C28 | Merge `bootstrap.md`, `dependencies.md`, `app-and-state.md` | ~30 |
| C29 | Delete orphaned `module-documentation/templates/fe-uit.md` | 57 (files only) |
| C30 | Lesson folds: require merging into existing bullets, not appending one-liners | unknown [Guessing] |

Already tight; leave mostly as is: design-board, github-tracking, feature-context-load,
feature-discovery, review-loop, worker-spec, backend-endpoint, backend-jobs SKILL, `owasp.md`,
`rules.md` (both catalogs), `offline-troubleshooting.md`, frontend-auth, frontend-forms SKILL,
`react.md`, backend-verify, import-pipeline `backend.md`, file-upload `backend.md`, backend-testing `integrity.md`.

## C. Other notes

- `lessons.ts check` warns: 46 active lessons (threshold 15) and a missing L344 row. [Certain]
- About 160 lesson-fold lines are one-off "Before X, grep Y" rules appended to sections
  (orchestrator 63, feature-plan 37). [Certain]
