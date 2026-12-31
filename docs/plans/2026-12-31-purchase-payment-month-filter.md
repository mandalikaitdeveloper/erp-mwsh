# Plan: Purchase Payment month filter

Date: 2026-12-31 · Branch: `feature/purchase-payment-month-filter` (flow §2.0) · Tier: Full
Modules: [purchase/payment](../modules/purchase/payment/README.md) (BR25–BR29, AC37–AC45)

## Change brief

The cards and lists of `/purchase/payment` read every open PO, so the page always shows all transactions. This change adds one
month filter ([ui.md](../modules/purchase/payment/ui.md), [api.md](../modules/purchase/payment/api.md)).
The due month filters the cards and the tabs `Termin` and `Monitoring Invoice`. The paid month filters `Riwayat Pembayaran`.
The default stays all months.

- Tier Full: the `@erp/shared` query contract changes and both apps use it (flow §2).
- No Prisma change. Inspected: `PurchaseOrderPaymentTerm.due_date` and `PurchaseOrderPayment.paid_on` are `@db.Date` columns.
- No permission, response, route, or menu change. The category scope stays first (BR17).
- Non-goals: a month on `/suppliers`, a change to the forecast month, a PO date filter, and the correction of one PO with an unusual value.

Codebase findings for the plan:
- The three query schemas have one backend reader (`payment.service.ts`) and one web caller chain
  (`payment-search.ts` → `payment-page.tsx` → `use.payment.ts` → `payment.queries.ts` → `payment.service.ts`).
  The new fields are optional, so no caller breaks at the lock.
- `payment.queries.ts` derives its types and keys from the shared DTOs. A new filter enters the query key with no edit.
- `MonthPicker` (`apps/web/src/components/ui/form/month-picker.tsx`) has no clear control. The chip clears the month, so the
  shared component does not change.

## Per position

Hand-off order: SA → ARC → BE → FE → ARC (records) → QA. One session of one holder runs every position (roster `Inline`).

| Position | Holder | Tasks | Done when | Hand-off to |
|---|---|---|---|---|
| SA | Kujangga | T1 | Ready 2026-12-31; SA hand-off note in the README | ARC |
| ARC | Kujangga | T2–T5, T18, T12, T13 | Start bundle approved; contract commit with `packages/shared` gate green; records committed | BE, FE; after T13 QA |
| BE | Kujangga | T6–T8 | Affected tests and API type check green; security evidence | FE |
| FE | Kujangga | T9–T11 | Affected tests and web type check green; security evidence | ARC (records) |
| QA | Kujangga | T14–T17 | CODE branch review `APPROVED`, QA report PASS | User (end stop) |

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Rules | Verification | Depends |
|---|---|---|---|---|---|---|---|---|
| T1 | docs | SA | docs | `docs/modules/purchase/payment/{README,ui}.md` | `feature-discovery`, `feature-design` | – | Ready line and SA hand-off note exist | – |
| T2 | docs | ARC | docs | `docs/modules/purchase/payment/api.md`, `docs/plans/2026-12-31-purchase-payment-month-filter.md`, `docs/prd/README.md` | `feature-design`, `feature-plan` | H06 | DESIGN and PLAN reviews `APPROVED` | T1 |
| T4 | contract | ARC | self-review | – | `feature-plan` | – | Ledger row `self-review ARC` (the plan checklist, before the start bundle) | T2 |
| T18 | docs | ARC | docs | `docs/plans/2026-12-31-purchase-payment-month-filter.md`, `docs/prd/README.md`, `docs/modules/purchase/payment/README.md` | `feature-plan` | – | Start bundle approved; approval commit: mode recorded, PRD row `planned`, `Next: ARC` | T4 |
| T3 | contract | ARC | shared contract | `packages/shared/src/purchase/payment/payment.schema.ts`, `payment.schema.test.ts` | `backend-endpoint`, `backend-testing` | H02, H06 | `bun test packages/shared/src/purchase/payment` (fails first: `due_month`, `paid_month`, bad month, year out of range, strict on the other reads); `bun run --cwd packages/shared gate`; `bunx turbo run typecheck --filter=@erp/api --filter=@erp/web` | T18 |
| T5 | docs | ARC | hand-off | `docs/prd/README.md`, `docs/plans/2026-12-31-purchase-payment-month-filter.md` | none (hand-off) | – | PRD row `contract-locked`, `Next: BE, FE`; Contract SHA in Execution Context | T3 |
| T6 | be | BE | endpoint | `apps/api/src/modules/application/purchase/payment/payment.service.ts`, `apps/api/src/test/purchase/payment/{payment.service,payment.routes}.test.ts` | `backend-endpoint`, `backend-testing` | S05, S10, D04, D09, D10, T01 | `bun run --cwd apps/api test src/test/purchase/payment` (AC37–AC41, AC43 fail first, and the BR26 cases of N5; see N1, N2); `bun run --cwd apps/api typecheck` | T5 |
| T7 | be | BE | self-review | – | `backend-security-review` | – | `docs/reviews/2026-12-31-purchase-payment-month-filter-be-security.md`; ledger row `self-review BE` | T6 |
| T8 | be | BE | hand-off | – | none (hand-off) | – | CODE be review `APPROVED`; commit named in the ledger | T7 |
| T9 | fe | FE | route, ui | `apps/web/src/features/purchase/payment/payment-search.ts`, `components/payment-filters.tsx`, `components/payment-page.tsx`, `apps/web/src/test/purchase/payment/{payment-search.test.ts,payment-filters.test.tsx,payment-page.test.tsx}` | `frontend-route`, `frontend-design`, `frontend-ui`, `frontend-testing` | FD04, FT02, DS-G01, DS-W01 | `bun run --cwd apps/web test:logic src/test/purchase/payment` and `test:ui src/test/purchase/payment` (AC37–AC42, AC44, AC45 fail first; see N3, N4, N6); `bun run --cwd apps/web typecheck`; visual: the page at 390 and 1440 px | T8 |
| T10 | fe | FE | self-review | – | `frontend-security-review` | – | `docs/reviews/2026-12-31-purchase-payment-month-filter-fe-security.md`; every new `Elements` row checked; ledger row `self-review FE` | T9 |
| T11 | fe | FE | hand-off | – | none (hand-off) | – | CODE fe review `APPROVED`; commit named in the ledger | T10 |
| T12 | docs | ARC | docs | `docs/modules/purchase/payment/`, `docs/prd/README.md`, `apps/api/docs/postman/erp-flamboyan.postman_collection.json` | `module-documentation` | – | Items `implemented`; `bun run --cwd apps/api postman:validate`; PRD row `qa` | T8, T11 |
| T13 | docs | ARC | hand-off | – | none (hand-off) | – | Records commit named in the ledger | T12 |
| T14 | qa | QA | black box | `docs/qa/2026-12-31-purchase-payment-month-filter.md` | `backend-testing`, `frontend-testing` | – | One case per AC37–AC45 on the local production copy; every row PASS | T13 |
| T15 | qa | QA | white box | `docs/qa/2026-12-31-purchase-payment-month-filter.md` | `backend-code-review`, `frontend-code-review` | – | One row per BR25–BR29; CODE branch review `APPROVED` | T13 |
| T16 | qa | QA | self-review | – | none (QA checklist: docs/qa/README.md) | – | `backend-verify`, `frontend-verify`; ledger row `self-review QA`; QA final review `APPROVED` | T14, T15 |
| T17 | qa | QA | hand-off | – | none (hand-off) | – | QA sign-off, `branch-finish`, draft PR into `staging`, end stop | T16 |

Notes:
- N1: `getSummary` sums PO columns today (`payment.service.ts` → `getSummary`). T6 sums the term facts of the month only when
  `due_month` is set. Without it, the PO sums stay, because a PO without terms has PO amounts only (BR5, BR27).
- N2: `listPayments` runs two raw statements. T6 adds the same `paid_on` range to both through one `Prisma.sql` fragment (D04),
  so `total` and the rows agree. The range uses the first and last day of the month.
- N3: `due_month` stays between `Termin` and `Monitoring Invoice` and drops on the other tabs. A month in the URL wins over a due
  range. A month choice patches `due_from` and `due_to` to `undefined` (BR29).
- N4: The month is not part of the filter draft or the `Filter (n)` count. It has its own chip. It joins the `applied` key of
  `payment-filters.tsx`, so a month choice discards an open draft (AC44).
- N5: The BR26 service cases use November and December terms in IDR and USD at a locked rate. They check `due_today`, `upcoming`,
  and `overdue` with `term_count`, `lines`, and `amount_idr`. One case reads a month without terms: `lines` is `[]`, sums are 0.
- N6: `payment-page.test.tsx` renders the page with mocked hooks. It asserts the query of `usePaymentSummary` and of the active
  feed on each tab (AC37, AC41), and the rendered card amounts after a month choice (AC38).

## Ownership

One session writes one track at a time on `feature/purchase-payment-month-filter`. No track runs in parallel.

| Track | Owner | Worktree / branch | May write | Must not write |
|---|---|---|---|---|
| contract | ARC (Kujangga) | `<branch>` | `packages/shared/src/purchase/payment/` | `apps/` |
| be | BE (Kujangga) | `<branch>` | `apps/api/src/modules/application/purchase/payment/`, `apps/api/src/test/purchase/payment/`, `docs/reviews/2026-12-31-purchase-payment-month-filter-be-security.md` | `apps/web/`, `packages/` |
| fe | FE (Kujangga) | `<branch>` | `apps/web/src/features/purchase/payment/`, `apps/web/src/test/purchase/payment/`, `docs/reviews/2026-12-31-purchase-payment-month-filter-fe-security.md` | `apps/api/`, `packages/` |
| docs | ARC (Kujangga) | `<branch>` | `docs/modules/purchase/payment/`, `docs/prd/README.md`, the Postman collection, this plan | `apps/*/src/`, `packages/` |
| qa | QA (Kujangga) | `<branch>` | `docs/qa/2026-12-31-purchase-payment-month-filter.md`, `docs/reviews/2026-12-31-purchase-payment-month-filter-{code,qa-final}-*.md`, the ledger | `apps/`, `packages/`, `docs/modules/` |

## Execution Context

- Execution mode: `1` (Full execution; start bundle approved by the user, 2026-12-31)
- Transport: `inline`
- Orchestrator: `none`
- Doc author: `claude:claude-opus-5-6`
- Doc reviewer: `codex:gpt-6.1-sol` (effort high)
- Main executor (contract): `claude:claude-opus-5-6` (this session; user 2026-12-31)
- Parallel executors: `be = claude:claude-opus-5-6; fe = claude:claude-opus-5-6` (this session, one after the other; user 2026-12-31)
- Per-position fields: `SA executor = this session; Contract executor = this session; be run shape = inline; fe run shape = inline; Code reviewer (branch) = codex:gpt-6.1-sol; QA final reviewer = codex:gpt-6.1-sol`
- Code reviewer: `codex:gpt-6.1-sol` (effort high)
- Review cap: `5`
- Finish: `push + draft PR + CI check`
- GitHub tracking: `no`
- Team mode: `team`
- Positions: `SA=Kujangga; ARC=Kujangga; BE=Kujangga; FE=Kujangga; QA=Kujangga`
- QA report: `docs/qa/2026-12-31-purchase-payment-month-filter.md`
- Contract SHA: `8e2abf872`
- Fork SHA (track worktrees start here): `n/a — no track worktree`
- Base commit: `a18225ca5`
- Environment per track: one worktree; development database `flamboyan_paymonth_dev`, test database `flamboyan_paymonth_test` (localhost:5432), test `REDIS_DB` 12, API port 3271, Vite port 3272

## Ledger

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| self-review SA | – | claude:claude-opus-5-6 | a18225ca5 → 42243c806 | `feature-design` step 6 part A | 0 | README → Ready, SA hand-off note |
| review-DESIGN | 1 | codex:gpt-6.1-sol | 42243c806 | `codex exec -s read-only` | REVISE, 0 high, 2 medium | [r1](../reviews/2026-12-31-purchase-payment-month-filter-design-r1.md) |
| review-DESIGN | 2 | codex:gpt-6.1-sol | 967abef32 | `codex exec -s read-only` | APPROVED, 0 high, 0 medium | [r2](../reviews/2026-12-31-purchase-payment-month-filter-design-r2.md) |
| review-PLAN | 1 | codex:gpt-6.1-sol | 967abef32 | `codex exec -s read-only` | REVISE, 0 high, 2 medium | [r1](../reviews/2026-12-31-purchase-payment-month-filter-plan-r1.md) |
| self-review ARC | T4 | claude:claude-opus-5-6 | 967abef32 | `feature-plan` checklist | 0 | Every AC37–AC45 and BR25–BR29 maps to T6 or T9; one owner per path |
| review-PLAN | 2 | codex:gpt-6.1-sol | b7437f8f5 | `codex exec -s read-only` | APPROVED, 0 high, 0 medium | [r2](../reviews/2026-12-31-purchase-payment-month-filter-plan-r2.md) |
| task | T18 | claude:claude-opus-5-6 | 42fde57c6 → 5e782e49f | start bundle | 0 | User approved design, plan, and mode 1 on 2026-12-31 |
| verify | baseline | claude:claude-opus-5-6 | 5e782e49f | payment tests of shared, API, web | 0 | 19 shared, 107 API, 33 logic, 74 UI |
| task | T3 | claude:claude-opus-5-6 | 5e782e49f → 8e2abf872 | shared payment tests, shared gate, API and web typecheck | 0 | RED 1 failure; GREEN 21 tests; gate 3,637 tests |
| task | T6 | claude:claude-opus-5-6 | b8eadb493 → 5e78a88cb | API payment tests, typecheck, conventions, arch | 0 | RED 10 failures; GREEN 118 tests |
| self-review BE | T7 | claude:claude-opus-5-6 | 0512237d5 | `backend-security-review`, `check:security` | 0 | [evidence](../reviews/2026-12-31-purchase-payment-month-filter-be-security.md); scan PASS |
| review-CODE be | 1 | codex:gpt-6.1-sol | 0512237d5 | `codex exec -s read-only` | APPROVED, 0 high, 0 medium | [r1](../reviews/2026-12-31-purchase-payment-month-filter-code-be-r1.md); closes T8 |
| task | T9 | claude:claude-opus-5-6 | 0512237d5 → abc0176f6 | web payment tests, typecheck, conventions, arch | 0 | RED 4 logic and 9 UI failures; GREEN 38 logic, 85 UI |
| self-review FE | T10 | claude:claude-opus-5-6 | abc0176f6 | `frontend-security-review`, `check:security` | 0 | [evidence](../reviews/2026-12-31-purchase-payment-month-filter-fe-security.md); each new `Elements` row checked |
| review-CODE fe | 1 | codex:gpt-6.1-sol | 0b4f9dcfd | `codex exec -s read-only` | REVISE, 0 high, 1 medium, 1 low | [r1](../reviews/2026-12-31-purchase-payment-month-filter-code-fe-r1.md); fixed in d1bf187a2 (3 RED tests, then 88 UI and 38 logic GREEN) |
| review-CODE fe | 2 | codex:gpt-6.1-sol | 3d25d6474 | `codex exec -s read-only` | APPROVED, 0 high, 0 medium | [r2](../reviews/2026-12-31-purchase-payment-month-filter-code-fe-r2.md); closes T11 |
| task | T12 | claude:claude-opus-5-6 | 3d25d6474 → c91688589 | `postman:validate` | 0 | Items `implemented`; PRD row `qa`; closes T13 |
| lesson | L701 (L698 before the merge of `staging`) | claude:claude-opus-5-6 | e7da85714 | `lessons.ts check` | 0 | From review r1 (fe) F1. F2: no lesson, one missed branch of N4 |
| review-CODE branch | 1 | codex:gpt-6.1-sol | e7da85714 | `codex exec -s read-only` | APPROVED, 0 high, 0 medium, 1 low | [r1](../reviews/2026-12-31-purchase-payment-month-filter-code-branch-r1.md); F1 fixed in ccfa74855; no lesson, one stale word |
| verify | backend | claude:claude-opus-5-6 | e7da85714 | `backend-verify` steps; `bun run --cwd apps/api test` | 1 | Static steps, shared, and parity pass. API suite: 15,464 pass, 1 fail outside this branch (stock opname test with the fixed day 2026-12-31; equal to staging) |
| verify | frontend | claude:claude-opus-5-6 | e7da85714 | `frontend-verify` steps | 0 | `check`, `test:logic`, `test:ui`, `build`, greps, `check:security` pass |
| task | T14, T15 | claude:claude-opus-5-6 | ccfa74855 | API and browser black box, white box rows | 0 | [QA report](../qa/2026-12-31-purchase-payment-month-filter.md): 24 BB and 16 WB rows PASS |
| review-QA final | 1 | codex:gpt-6.1-sol | 2492b2f1c | `codex exec -s read-only` | BLOCKED, 0 high, 3 medium | [r1](../reviews/2026-12-31-purchase-payment-month-filter-qa-final-r1.md); evidence was not readable (L208 keeps it out of `/tmp`); F1 fixed in 58746f819; no lesson, F1 was a wrong claim in one row |
| self-review QA | T16 | claude:claude-opus-5-6 | 58746f819 | `docs/qa/README.md` checklist | 0 | 24 BB and 17 WB rows PASS on saved assertions; Q1, Q2 fixed. The API suite is not green: 1 fail outside this branch (stock opname, fixed day 2026-12-31) |
| verify | frontend, final | claude:claude-opus-5-6 | 8f7778f28 | `check`, `test:logic`, `test:ui` (3 shards), `build`, greps, `check:security` | 0 | 8,270 logic and 8,053 UI tests pass; scan PASS |
| review-QA final | 2 | codex:gpt-6.1-sol | 8f7778f28 | `codex exec -s read-only` | REVISE, 0 high, 1 medium | [r2](../reviews/2026-12-31-purchase-payment-month-filter-qa-final-r2.md); assertions completed and rerun, 26 of 26 PASS; lesson L379 covers it |
| review-QA final | 3 | codex:gpt-6.1-sol | d3080bbe5 | `codex exec -s read-only` | APPROVED, 0 high, 0 medium | [r3](../reviews/2026-12-31-purchase-payment-month-filter-qa-final-r3.md) |
| history rewrite | - | claude:claude-opus-5-6 | - | rewrite of the branch commits, user approval 2026-12-31 | 0 | real figures removed from two records; no change under `apps/`, `packages/`, or `scripts/`; commit ids in the records follow the new history |
| hand-off QA | T17 | Kujangga | - | end stop | 0 | QA sign-off given in the QA report |
| merge | staging | claude:claude-opus-5-6 | 778055883 | `git merge origin/staging` (252141ed2) | 0 | one conflict, `docs/lessons/README.md`: both sides added L698; the MonthPicker lesson is now L701 |
| review-CODE branch | 2 | codex:gpt-6.1-sol | 537763254 | `codex exec -s read-only` | APPROVED, 0 high, 0 medium, 1 low | [r2](../reviews/2026-12-31-purchase-payment-month-filter-code-branch-r2.md); delta after the merges of `staging` and the stock opname fix; F1 accepted: L698 in the record of the stock opname plan is now L701 |
