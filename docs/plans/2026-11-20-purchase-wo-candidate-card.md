# Plan: Purchase WO candidate card

Date: 2026-11-20 · Branch: `bugfix/purchase-wo-missing` (flow §2.0) · Tier: Bug · Job: bugfix
Modules: [purchase](../modules/purchase/README.md)

## Brief

- Goal: Purchase shows no Work Order that is not yet in a Draft PO, and offers no WO correction.
- Expected result: the "Draf & WO" tab shows the "Kebutuhan dari WO" card (DRAFT and APPROVED WOs with remaining quantity: approve, correction, print, add to draft) above "WO Siap Dibeli".
- Non-goals: no API, contract, permission, or Forecast RM change. "WO Siap Dibeli" stays as it is. T2 changes no behavior beyond the docs panel text.

## Design

- Symptom: on `/purchase/po`, tab "Draf & WO", period Nov 2026, no WO shows. Forecast RM shows 163 WOs (all DRAFT). Production dump `mandalika-20261120-034501.dump`.
- Evidence: `GET /purchase/po/candidates/{fragrance,general/local,general/import}` returns 13 / 62 / 88 rows for Nov 2026; `GET /purchase/po/candidates/ready` returns 0 (APPROVED only).
- Root cause: T13 (`44834e489`) removed `<PurchaseOrderCandidatesCard>` from the Draf tab (`git show 44834e489^:apps/web/src/features/purchase/po/components/index.tsx:183-190`). No screen renders it now. This also removed the WO print, against `docs/modules/purchase/flow-simplify/ui.md:68` ("Keep current WO approval and print consumers").
- Expected result source: the user, 2026-11-20 ("di purchase ada WO candidate ... yang belum masuk PO Draft ... dimana bisa dikoreksi"). Choices: restore the old card above "WO Siap Dibeli"; with "Semua kategori", one card per readable category; reviewer `codex:gpt-6-luna medium`.
- Fix: `apps/web/src/features/purchase/po/components/index.tsx` renders one `PurchaseOrderCandidatesCard` per readable category in scope (the selected one, or each readable one). The card period uses `wo_month`/`wo_year`, the same keys as "WO Siap Dibeli", so both lists show one period. The card subtitle names DRAFT and APPROVED WOs, not only approved ones (`candidates-card.tsx:57`).
- Docs: `flow-simplify/ui.md` gets the card row and the user decision.
- T2 (user, 2026-11-20: "tolong fix sekalian disini"): four web tests fail on `origin/main` 6f96ef7b4 too. Cause: PR #369 (`98cbbb099`) added `listOutlets`, `getOutlet` (tag `outlet`) and the seventh key `drp:outlet:read`. Three callers were not updated:
  - `apps/web/src/test/rbac/permission-scope-panel.test.tsx:81` expects six `drp:` keys; the registry has seven (`packages/shared/src/rbac/permissions.ts:205`).
  - `apps/web/src/test/integration-client/integration-docs.test.ts:12,93` does not exclude the `outlet` tag, which `integration-docs.panel.test.tsx:34-35` covers, and misses the object read `getOutlet`.
  - `apps/web/src/features/integration-client/integration-docs.content.ts:4` `ENDPOINT_PURPOSE` has no text for `listOutlets` and `getOutlet`, so the docs panel falls back to the OpenAPI summary.

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Verification | Depends |
|---|---|---|---|---|---|---|---|
| T1 | fe | FE | ui | `apps/web/src/features/purchase/po/components/index.tsx`, `apps/web/src/features/purchase/po/candidates/components/candidates-card.tsx`, `apps/web/src/test/purchase/po/components/po-list-page.test.tsx`, `docs/modules/purchase/flow-simplify/ui.md` | `frontend-ui`, `frontend-testing` | `bun run --cwd apps/web test:ui src/test/purchase/po/components/po-list-page.test.tsx src/test/purchase/po/candidates/components` (fails first: card per readable category, card for the chosen category only, card period from `wo_month`/`wo_year`); web typecheck | – |
| T2 | fe | FE | test and content | `apps/web/src/test/rbac/permission-scope-panel.test.tsx`, `apps/web/src/test/integration-client/integration-docs.test.ts`, `apps/web/src/features/integration-client/integration-docs.content.ts` | `frontend-testing` | `bun run --cwd apps/web test:logic src/test/integration-client` and `bun run --cwd apps/web test:ui src/test/rbac src/test/integration-client` (fail first on the base: 3 and 1 failed) | – |

## Execution Context

- Plan approved: user, 2026-11-20 (Plan stop, flow §5)
- Execution mode: 1 (after the Plan stop; flow §5)
- Transport: inline. When the Main executor is not this session, hand the plan mini to that
  executor's session; it runs inline there. A plan mini never goes to the `orchestrator`
- Main executor: claude:opus-5-5 (this session)
- Code reviewer: codex:gpt-6-luna medium
- Review cap: 5
- Finish: stop before push
- Team mode: solo
- Positions: SA=Mikael Aditya N; ARC=Mikael Aditya N; BE=n/a; FE=Mikael Aditya N; QA=Mikael Aditya N

## Ledger

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| RED | T1 | claude:opus-5-5 | 8aceb5d28 → (uncommitted) | `bun run --cwd apps/web test:ui src/test/purchase/po/components/po-list-page.test.tsx` | 1 | 4 failed, 43 passed: no `PurchaseOrderCandidatesCard` on the page |
| RED | T1 | claude:opus-5-5 | 8aceb5d28 → (uncommitted) | `bun run --cwd apps/web test:logic src/test/purchase/po/po-list-tabs.test.ts` | 1 | 2 failed, 14 passed: `workOrderPeriod` missing |
| GREEN | T1 | claude:opus-5-5 | 8aceb5d28 → 273925022 | `test:ui src/test/purchase src/test/forecast/rm`; `test:logic src/test/purchase src/test/forecast/rm`; `bun run --cwd apps/web check` | 0 | UI 73 files, 827 tests; logic 88 files, 778 tests; check 0 error, 3 warn |
| security | T1 | claude:opus-5-5 | 273925022 → c209be8e4 | `bun run check:security -- --base 6f96ef7b4 --head HEAD` | 0 | `security-quality: PASS (9 changed files, 1 security scope(s))`, same line on rerun |
| probe | – | codex:gpt-6-luna 0.169.0 | – | reviewer probe (`transports.md` §4), scratch worktree | 0 | write and `git log --output` refused, no file left |
| CODE r1 | T1 | codex:gpt-6-luna medium | 78d298c64 | `codex exec -s read-only` (`.agents/prompt-review.md`, stage CODE) | 0 | attempt 1 BLOCKED (diff path unreadable); attempt 2 APPROVED, no findings |
| browser | T1 | claude:opus-5-5 | 13e7ff257 | Orca browser, `bun run dev`, dev DB restored from production dump 2026-11-20, account with role `manager-supply-chain`, `/purchase/po` | 0 | Nov 2026: cards Fragrance / Impor / Lokal show 13 / 88 / 62 DRAFT WOs, Cetak / PDF enabled; Detail opens "Setujui WO" and "Simpan koreksi"; Okt 2026: cards 2 / 37 / 24, WO Siap Dibeli 4 rows, all period pickers show Oktober 2026; no console error |
| verify | – | claude:opus-5-5 | d69642ffb | `frontend-verify` full gate: `apps/web check`; `test:logic`; `test:ui`; route tree; `verify-greps`; `check:security`; `check-parity --strict`; `check:bun` | 1 | check exit 0 (0 error, 3 warn in untouched files); test:logic 3 failed / 2997 passed (`integration-client/integration-docs.test.ts`); test:ui 1 failed / 2108 passed (`rbac/permission-scope-panel.test.tsx`, DRP scope AC25); the same 4 tests fail on `origin/main` 6f96ef7b4 in a scratch worktree, so they are a baseline problem outside this branch, no lesson; route tree clean; greps no hit (94 added lines); security PASS (10 changed files); parity 0 error; Bun 1.3.14 matches; build skipped (no route, config, or dependency change) |
| RED | T2 | claude:opus-5-5 | 6f96ef7b4 (origin/main, scratch worktree) and d69642ffb | `test:logic src/test/integration-client/integration-docs.test.ts`; `test:ui src/test/rbac/permission-scope-panel.test.tsx` | 1 | 3 failed / 13 passed; 1 failed / 3 passed (same on both commits) |
| GREEN | T2 | claude:opus-5-5 | b39ce342a → 33fd194ac | `test:logic src/test/integration-client`; `test:ui src/test/rbac src/test/integration-client`; `apps/web check` | 0 | 61 passed; 49 passed; check 0 error, 3 warn in untouched files |
| security | T2 | claude:opus-5-5 | 33fd194ac → da06737c6 | `check:security --base 6f96ef7b4 --head HEAD` | 0 | `security-quality: PASS (13 changed files, 1 security scope(s))`, same line on rerun |
| CODE r2 | T2 | codex:gpt-6-luna medium | da06737c6 | `codex exec -s read-only`, delta 78d298c64..da06737c6 | 0 | APPROVED, no findings (`docs/reviews/2026-11-20-purchase-wo-candidate-card-code-branch-r2.md`) |
| verify | – | claude:opus-5-5 | da06737c6 | `frontend-verify` full gate: `test:logic`; `test:ui`; route tree; `verify-greps`; `check-parity --strict`; `check:bun`; `apps/web check` reused from 33fd194ac (later commits are docs only) | 0 | logic 373 files, 3000 passed; UI 237 files, 2109 passed; route tree clean; greps no hit (102 added lines); parity 0 error; Bun 1.3.14 matches; build skipped (no route, config, or dependency change) |

Note: T1 also touched `po-list-tabs.ts`, `ready-work-order-section.tsx`, and `po-list-tabs.test.ts`. The period rule moved to `workOrderPeriod` at its second use (DRY), so both WO lists read one helper.

## Record

Bug: `/purchase/po`, tab "Draf & WO", Nov 2026 shows no WO while Forecast RM has 163 WOs (all DRAFT); Purchase offers no WO correction and no WO print.
Root cause: T13 (`44834e489`) removed `<PurchaseOrderCandidatesCard>` from the page (`git show 44834e489^:apps/web/src/features/purchase/po/components/index.tsx:183-190`); "WO Siap Dibeli" lists APPROVED WOs only (`apps/api/src/modules/application/purchase/po/candidates/ready.service.ts:47`) — evidence: production dump probe, `GET /purchase/po/candidates/{bucket}` 13 / 62 / 88 rows, `GET /purchase/po/candidates/ready` total 0.
Fix (T1): one `PurchaseOrderCandidatesCard` per category in scope above "WO Siap Dibeli", period from `workOrderPeriod` (`wo_month`/`wo_year` or the business month), card title names the category, subtitle names DRAFT WOs; `flow-simplify/ui.md` row and user decision (273925022). T2: outlet reads get their docs panel purpose; the integration-docs and permission-scope-panel tests follow PR #369 (33fd194ac)
Test: `po-list-page.test.tsx` → "Kebutuhan dari WO: …" (4 tests) and `po-list-tabs.test.ts` → "workOrderPeriod: …" (2 tests) — failed before, pass after (ledger)
Verification: affected UI and logic suites of `purchase` and `forecast/rm` green; `apps/web` check (conventions, arch, typecheck) exit 0 after `apps/api` build (L024); security scan PASS; the full gate follows in `branch-finish` §2
Security: none — checked: route guard, `<Can>` on approve and correction, read check per card, backend `requirePerm` per category route, `idempotency_key` of add to draft, print `escapeHtml`, URL keys (`docs/reviews/2026-11-20-purchase-wo-candidate-card-fe-security.md`); scan `security-quality: PASS (9 changed files, 1 security scope(s))`
Review: `docs/reviews/2026-11-20-purchase-wo-candidate-card-code-branch-r1.md` — APPROVED by codex:gpt-6-luna medium on 78d298c64 (round 1; one BLOCKED attempt on an unreadable diff path, rerun); `…-code-branch-r2.md` — APPROVED on da06737c6 (T2 delta)
Related risks: with "Semua kategori", the page sends up to three candidate queries (each capped at 500 rows). Browser check passed on production data (ledger row `browser`).
Lessons: none — both incidents repeat folded lessons: T13 removed a working consumer that `ui.md:68` kept (L030), and the first review prompt named a diff outside `/tmp/<topic>/` (L099)

QA report: n/a — solo Bug tier
