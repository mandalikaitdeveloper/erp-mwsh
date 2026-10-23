# Plan: PO negotiated exchange rate

Date: 2026-10-23 · Branch: `feature/po-negotiated-rate` (flow §2.0) · Tier: Standard
Modules: purchase (no module docs; legacy `docs/App/purchase/PRD.md`,
`apps/api/docs/application/purchase/po/`)

## Change brief

- Today a non-IDR PO takes its rate from the master (BI) snapshot. The draft rate is only an
  estimate: approve replaces it with the latest master snapshot and recomputes every amount
  (PRD §5, §15). Amend can change the rate only through a currency change, again from master.
- Business need: the rate is negotiated with the supplier. The user can edit it on the PO DRAFT
  (create and edit), in "Add To PO", and in the amend of an ORDERED PO.
- User decisions (2026-10-23):
  - D1: approve locks the **draft rate**. The master snapshot stays as a comparison only.
  - D2: no reason field for a rate that differs from master.
  - D3: amend of ORDERED / PARTIALLY_RECEIVED can change the rate.
  - D4: "Add To PO" that merges into an existing draft keeps that draft's rate. Its rate input
    applies only when it creates a new draft.
- Non-goals: no Prisma change, no new endpoint, no new permission key, no change to IDR POs
  (rate stays `1`), no change to Work Order rate lock (`RMWorkOrder.exchange_rate_history_id`).

Design note:
- **Approach.** Draft create and replace already accept `exchange_rate` and
  `exchange_rate_date` (`resolvePurchaseExchangeRate`, `po.service.ts:1273`). The backend change is
  in approve (stop replacing the rate) and amend (accept a rate). The frontend makes the rate an
  editable input that defaults to master, with a "Pakai kurs master" reset.
- **Permissions.** Unchanged. Draft: `purchase:po:<category>:write`. Approve: `…:approve`.
  Amend: `…:order`. Separation of duties stays: the creator or submitter cannot approve
  (`approvePurchaseOrder`). This is the only control on the rate (D2).
- **Data change.** None. Inspected model `PurchaseOrder`: `exchange_rate Decimal(18,6)`,
  `exchange_rate_date Date?`, `exchange_rate_history_id String?` (master snapshot reference).
  After this change `exchange_rate_history_id` means "master snapshot seen at approval, for
  comparison"; it no longer means "source of `exchange_rate`" (see N2).
- **Contract change** (`@erp/shared`, see N1):
  - `ResponsePurchaseOrderApprovalPreviewSchema`: shape unchanged (it is `.strict()`, and an open
    tab of the previous build parses it, `apps/web/src/features/purchase/po/po.service.ts:155`).
    Meaning changes: `exchange_rate` = draft rate to be locked; `exchange_rate_history_id`,
    `fetched_at`, `stale` = latest master snapshot for comparison, null when master is missing.
    The approve dialog reads the master rate from the existing master query (`useExchangeRates`).
  - `RequestPurchaseOrderApproveSchema.expected_exchange_rate_history_id` becomes optional and
    ignored (an open tab of the old web build still sends it; `.strict()` would reject it).
  - `RequestPurchaseOrderAmendSchema`: add `exchange_rate` (`PurchaseExchangeRateSchema`,
    optional). `expected_exchange_rate_history_id` is required only when `currency` changes
    without `exchange_rate`.
  - `ResponsePurchaseRmSupplierCompareSchema.suppliers[]`: add `merge_draft:
    { slug, exchange_rate } | null`, the draft that "Add To PO" would merge into (D4, N7). The
    schema is not strict, so the previous build strips the new key.
- **Codebase findings.**
  - `approvePurchaseOrder` (`po.service.ts` ≈2900) calls `resolveApprovalRate`, checks
    `expected_exchange_rate_history_id` (409 `PURCHASE_EXCHANGE_RATE_CHANGED`), and writes
    `exchange_rate: resolved.rate`. Master unavailable → 400 `PURCHASE_EXCHANGE_RATE_UNAVAILABLE`.
  - `previewPurchaseOrderApproval` computes totals at the master rate.
  - `amend.service.ts:40-64` changes the rate only on a currency change; it refuses a currency
    change while a term is PAID (`AMEND_CURRENCY_PAID_TERM_EXISTS`).
  - `candidates.service.ts:370-445` "Add To PO": new draft uses the body rate; merge replays
    `detail.exchange_rate` (D4 already holds in the backend).
  - `po-editor.tsx:95-100` overwrites `exchange_rate` with master on every rates change, and
    `:216` refuses save without master. `use-amend-drawer-state.ts:34` takes master on a
    currency change. `rm-supplier-compare-dialog.tsx:146-153` sends the master rate.
  - `suppliers/suppliers.service.ts:11` `listSuppliersForRmWithClient` produces the compare
    response and parses it with the shared schema (`:54`); `listSuppliers` in candidates calls it.
  - `candidates.service.ts:375-389` picks the merge draft: same supplier and supplier currency,
    first the newest draft of this month that holds the RM, else the newest draft. The compare
    response (`candidates.schema.ts:77`) has no draft data, so the UI cannot show its rate.
  - `po-timeline.tsx:58` shows the rate only when the currency changes. `po.service.ts:3118`
    (`payPurchaseOrderPaymentTerm`) and `amend.service.ts:27` both take `lockPurchaseOrder`.
  - `discrepancy.service.ts` reads `po.exchange_rate` live, so an amended rate also changes the
    IDR value of open discrepancies (same as today's currency amend).

## Tasks

| # | Track | Layer | Files | REQUIRED SKILL | Rules | Verification | Depends |
|---|---|---|---|---|---|---|---|
| T1 | contract | shared contract | `packages/shared/src/purchase/approval/approval.schema.ts`, `approval.schema.test.ts`, `packages/shared/src/purchase/po/amend/amend.schema.ts`, `amend.schema.test.ts`, `packages/shared/src/purchase/po/candidates/candidates.schema.ts`, `candidates.schema.test.ts` | `backend-dev-flow`, `backend-module` | H01, H06, D07 | `cd packages/shared && bun test src/purchase` (new cases fail first: preview keeps its strict shape and accepts null master snapshot; approve without `expected_exchange_rate_history_id`; amend `exchange_rate` bounds; currency change with `exchange_rate` needs no snapshot id; supplier compare row requires `merge_draft` key, null allowed); `bun run --cwd packages/shared gate` (pre-existing `table-report.schema.test.ts:37` TS error on `main` is out of scope) | – |
| T2 | be | service | `apps/api/src/modules/application/purchase/po/po.service.ts` (preview + approve only), `apps/api/src/test/purchase/po/po.approval.test.ts`, `po.correction.test.ts` | `backend-database`, `backend-testing`, `backend-security-review` | D03, D07, D12, D14, E01, N3 | `bun test --serial --timeout 60000 src/test/purchase/po/po.approval.test.ts src/test/purchase/po/po.correction.test.ts` in `apps/api` (fail first: draft USD rate 15.800 with master 16.000 → ORDERED keeps 15.800 and IDR totals at 15.800; `exchange_rate_history_id` = latest master id; approve succeeds when master is missing (snapshot null); preview returns the draft rate and totals at the draft rate, with the latest master snapshot id or null; old 409/400 rate tests rewritten per N3); API typecheck | T1 |
| T3 | be | service | `apps/api/src/modules/application/purchase/po/amend/amend.service.ts`, `apps/api/src/test/purchase/po/amend/amend.service.test.ts`, `amend.terms.test.ts` | `backend-database`, `backend-testing` | D03, D07, D12, E01, N4 | `bun test --serial --timeout 60000 src/test/purchase/po/amend` in `apps/api` (fail first: rate-only amend recomputes line, charge, and term IDR; PAID term → 400 `AMEND_RATE_PAID_TERM_EXISTS`; IDR PO with `exchange_rate` ≠ 1 → 400; currency change with `exchange_rate` uses it; same rate → no change → 400 "Tidak ada perubahan"; audit `before/after` carry `exchange_rate` on any rate change; rate-only amend and pay race on the same version → exactly one succeeds, then rate, line/charge/term IDR, version, and change rows are consistent in the database) | T1 |
| T4 | be | service | `apps/api/src/modules/application/purchase/po/suppliers/suppliers.service.ts`, `apps/api/src/modules/application/purchase/po/candidates/candidates.service.ts`, `apps/api/src/test/purchase/po/suppliers/suppliers.service.test.ts`, `apps/api/src/test/purchase/po/candidates/candidates.service.test.ts` | `backend-database`, `backend-testing` | A05, D09, N7 | `bun test --serial --timeout 60000 src/test/purchase/po/suppliers src/test/purchase/po/candidates/candidates.service.test.ts` (fail first: producer fills `merge_draft` (null for a supplier without a draft); new draft takes a non-master body rate; merge keeps the draft rate when the body rate differs (D4); supplier list `merge_draft` equals the draft `addToDraft` merges into, also when the supplier draft holds another RM only; one draft query for all suppliers) | T1 |
| T5 | fe | form | `apps/web/src/features/purchase/po/components/form/po-editor.tsx`, `po-exchange-rate-panel.tsx`, `po.form.schema.ts`, `apps/web/src/features/purchase/po/components/po-detail-summary.tsx` (N8), `apps/web/src/test/purchase/po/po-form-currency.test.ts`, `apps/web/src/test/purchase/po/components/po-edit.test.tsx` | `frontend-forms`, `frontend-ui`, `frontend-testing` | FF01, FF02, FF06, FT05, FD08, FD09, FU01, N5 | `bun run --cwd apps/web test:logic src/test/purchase/po/po-form-currency.test.ts` and `test:ui src/test/purchase/po/components/po-edit.test.tsx` (fail first: edit draft keeps saved rate 15.800 after rates load; typed rate is sent; "Pakai kurs master" resets; save works when master is missing but rate filled; IDR estimate uses the form rate) | T1 |
| T6 | fe | ui | `apps/web/src/features/purchase/po/components/actions/approve-dialog.tsx`, `apps/web/src/test/purchase/po/components/approve-dialog.test.tsx`, `apps/web/src/test/purchase/po/po.service.test.ts` | `frontend-ui`, `frontend-api-client`, `frontend-testing` | FT02, FD09, FU04, FU08 | `bun run --cwd apps/web test:ui src/test/purchase/po/components/approve-dialog.test.tsx` (fail first: shows "Kurs kesepakatan" from the preview and "Kurs master" from the master query with the rate difference; master missing shows "Kurs master tidak tersedia" and approve stays enabled; body has no `expected_exchange_rate_history_id`) | T1 |
| T7 | fe | form | `apps/web/src/features/purchase/po/components/actions/amend-drawer.tsx`, `use-amend-drawer-state.ts`, `amend-form.ts`, `apps/web/src/features/purchase/po/po-amend-payload.ts`, `apps/web/src/features/purchase/po/components/po-timeline.tsx`, `apps/web/src/test/purchase/po/po-amend-payload.test.ts`, `use-amend-drawer-state.test.ts`, `apps/web/src/test/purchase/po/components/po-detail.test.tsx` | `frontend-forms`, `frontend-testing` | FF02, FF06, FT05, FD09 | `bun run --cwd apps/web test:logic src/test/purchase/po/po-amend-payload.test.ts src/test/purchase/po/use-amend-drawer-state.test.ts` (fail first: rate edit → payload `exchange_rate`, terms rebalanced to the new IDR payable; currency change prefills master and sends `exchange_rate`; IDR hides the input; unchanged rate sends nothing); `test:ui src/test/purchase/po/components/po-detail.test.tsx` (timeline shows `Kurs: 15.800 → 16.000` for a rate-only amend) | T1 |
| T8 | fe | ui | `apps/web/src/features/purchase/po/candidates/components/rm-supplier-compare-dialog.tsx`, `candidates/components/candidate-rate-input.tsx` (new), `candidates/candidates.totals.ts` (N8), `apps/web/src/test/purchase/po/candidates/components/rm-supplier-compare-dialog.test.tsx` | `frontend-ui`, `frontend-testing` | FA08, FU01, FD09, N6 | `bun run --cwd apps/web test:ui src/test/purchase/po/candidates` (fail first: per-currency rate input defaults to master or locked rate; edited rate is sent and drives the IDR estimate; supplier with `merge_draft` shows "Masuk ke draft <slug> · kurs draft tetap dipakai", disables its input, and estimates IDR with the draft rate) | T1, T4 |
| T9 | docs | docs | `docs/App/purchase/PRD.md` (§5 + new §18), `apps/api/docs/application/purchase/po/README.md`, `apps/api/docs/application/purchase/po/frontend-integration.md`, `apps/api/docs/postman/erp-flamboyan.postman_collection.json`, `docs/testing/purchase-po-fe-uit.md` | `module-documentation` | – | rate rule rewritten everywhere it is cited (L005: grep `otoritatif`, `PURCHASE_EXCHANGE_RATE_CHANGED`, `expected_exchange_rate_history_id`); `bun run --cwd apps/api postman:validate`; runs before the CODE review | T2–T8 |

Notes:
- N1: H06 contract change. No response shape changes in a way the previous build rejects:
  the strict preview keeps its keys; the non-strict compare row gains one key; request schemas
  only loosen (approve key optional, amend `exchange_rate` optional). An open tab of the previous
  build still previews and approves; it shows the draft rate as "kurs" and sends a snapshot id
  the API ignores. T2 verifies a previous-build approve body is accepted.
- N2: Approve keeps `po.exchange_rate` and `po.exchange_rate_date` from the draft. It reads the
  latest master snapshot with `findLatestSnapshotFor` only for `exchange_rate_history_id` and
  the preview comparison. A missing master gives `null`, not 400. IDR stays rate 1, snapshot null.
  The approve totals are still recomputed with `computeLockedAmounts(…, po.exchange_rate)` to
  freeze the line snapshots.
- N3: L022. These tests encode the old rule and change by user decision D1:
  "rejects a stale previewed snapshot with 409", "no snapshot … → 400 unavailable", and the
  `po.approval.test.ts` cases that expect the master rate in ORDERED. Rewrite them to the new
  rule; do not delete coverage of SoD, version, and status checks.
- N4: Amend rate rules. `nextRate = body.exchange_rate ?? (currencyChanged ? master : po.exchange_rate)`.
  IDR forces `1`. A rate change (same currency) is refused while a term is PAID
  (`AMEND_RATE_PAID_TERM_EXISTS`, same reason as currency). A rate change rewrites every line
  snapshot and the charges (IDR amounts move) and needs `payment_terms` when the IDR payable
  moves (existing `AMEND_PAYMENT_TERMS_REQUIRED`). `exchange_rate_date` = Jakarta day of the
  amend; `exchange_rate_history_id` is kept on a rate-only amend. Activity text adds
  `kurs <old>→<new>`.
- N5: The form fills `exchange_rate` from master only when the field is empty or the currency
  changes, never over a saved draft rate or a typed value (no derive-in-effect over user
  input, FT05). `exchange_rate_date` = master `fetched_at` day when master is used, else the
  local day of the edit.
- N8: Two texts still say approve takes the master rate. T5 changes the DRAFT label in
  `po-detail-summary.tsx:46` from "Estimasi (kurs belum dikunci)" to "Kurs kesepakatan · dikunci
  saat approve". T8 changes `CANDIDATE_RATE_ESTIMATE_NOTE` (`candidates.totals.ts:90`) to say the
  PO keeps the entered rate.
- N7: Put the merge-draft choice in one helper in `suppliers/suppliers.service.ts` (candidates
  already imports that file). `listSuppliersForRmWithClient` fills `merge_draft` before its
  parse; `addCandidateToDraft` uses the same helper for its one supplier, so the UI shows the
  draft the backend uses. The list loads the DRAFT rows of all listed suppliers in one query and
  picks per supplier in memory (D09). Merge stays under `withSupplierDraftLock`; the list is
  advisory.
- N6: The compare dialog holds one rate per foreign currency in local state (default: Work Order
  locked rate, else master). `rm-supplier-compare-dialog.tsx` is 394 lines, so the input goes in
  a new component (FA08).

## Ownership

| Track | Owner | Worktree / branch | May write | Must not write |
|---|---|---|---|---|
| contract | cc/claude-opus-5-5 (this session) | `feature/po-negotiated-rate` | `packages/shared/src/purchase/approval/`, `packages/shared/src/purchase/po/amend/`, `packages/shared/src/purchase/po/candidates/` | `apps/web/`, `apps/api/src/` |
| be | cc/claude-opus-5-5 (this session) | `feature/po-negotiated-rate` | `apps/api/src/modules/application/purchase/po/` (suppliers included), `apps/api/src/test/purchase/po/` | `apps/web/`, `packages/` |
| fe | cc/claude-opus-5-5 (this session) | `feature/po-negotiated-rate` | `apps/web/src/features/purchase/po/` (timeline included), `apps/web/src/test/purchase/po/` | `apps/api/`, `packages/` |
| docs | cc/claude-opus-5-5 (this session) | `feature/po-negotiated-rate`, after T2–T8 | `docs/App/purchase/PRD.md`, `apps/api/docs/application/purchase/po/`, Postman collection, `docs/testing/purchase-po-fe-uit.md`, this plan's ledger | `apps/*/src/`, `packages/` |

## Execution Context

- Execution mode: `1 = Full execution` (user, 2026-10-23)
- Transport: `inline`
- Orchestrator: `none`
- Doc author: `cc/claude-opus-5-5`
- Doc reviewer: `codex:gpt (effort medium)`
- Main executor (contract + be): `cc/claude-opus-5-5`
- Parallel executors (fe, be-<module>, or `none`): `none`
- Code reviewer: `codex:gpt (effort medium)`
- Review cap: `3`
- Finish: `stop before push`
- GitHub tracking: `no`
- Team mode: `solo`
- Contract SHA: `n/a` (inline, no parallel tracks)
- Fork SHA (track worktrees start here): `n/a`
- Base commit: `0653b9bd` (main)
- Environment per track (development database, test database, `REDIS_DB` index, API port, Vite port): one track inline; dev DB from `apps/api/.env` (remote, not used by tests), test DB `flamboyan_test` on 127.0.0.1, `REDIS_DB=1`, API 3000, Vite 3001

## Ledger

Format and writer: `docs/ai-development-flow.md` §7.

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| PLAN r1 | – | codex:gpt-6.1-sol medium | 5f4cc0c6 | codex exec -s read-only | 0 | REVISE, F1–F3 accepted (`docs/reviews/2026-10-23-po-negotiated-rate-plan-r1.md`) |
| PLAN r2 | – | codex:gpt-6.1-sol medium | e914f12a | codex exec -s read-only | 0 | REVISE, F1–F2 accepted (`…-plan-r2.md`) |
| PLAN r3 | – | codex:gpt-6.1-sol medium | 03e59a76 | codex exec -s read-only | 0 | APPROVED (`…-plan-r3.md`) |
| contract | T1 | cc/claude-opus-5-5 | 03e59a76 → d1d4ea0f | `bun test src/purchase`; `bun run --cwd packages/shared gate` | 0 | 152 pass; gate 900 pass (after `3fef1121` fixed a main typecheck error) |
| be | T2 | cc/claude-opus-5-5 | f91c3349 → ae57e9c1 | `bun test --serial src/test/purchase/po/po.correction.test.ts po.approval.test.ts` | 0 | 40 pass (4 red first) |
| be | – | cc/claude-opus-5-5 | ae57e9c1 → 90fbfb0d | API typecheck | 0 | fixed main typecheck error in `buckets.routes.test.ts` (48fef499) |
| be | T4 | cc/claude-opus-5-5 | → 53e9bf20 | `bun test --serial src/test/purchase/po/suppliers src/test/purchase/po/candidates` | 0 | 69 pass (6 red first) |
| be | T3 | cc/claude-opus-5-5 | → b7dd74ce | `bun test --serial src/test/purchase/po/amend`; `src/test/purchase` | 0 | 51 pass (5 red first); purchase 519 pass |
| fe | T5 | cc/claude-opus-5-5 | → d27343ef | `test:ui po-editor.test.tsx po-detail.test.tsx`; `test:logic src/test/purchase/po` | 0 | 66 + 24 pass (4 red first); logic 238 |
| fe | T6 | cc/claude-opus-5-5 | → 29a242ac | `test:ui approve-dialog.test.tsx` | 0 | 6 pass (4 red first) |
| fe | T7 | cc/claude-opus-5-5 | → 0bd6ab6b | `test:logic po-amend-payload use-amend-drawer-state`; `test:ui po-actions po-timeline` | 0 | 243 logic; 36 ui (5 red first) |
| fe | T8 | cc/claude-opus-5-5 | → c8752e44 | `test:ui src/test/purchase/po`; `apps/web gate` | 0 | 276 ui (3 red first); gate 1774 logic, 0 error |
| CODE r1 | – | codex:gpt-6.1-sol medium | dbbe553e | codex exec -s read-only (slices A, B) | 0 | REVISE: A F1–F4, B F1–F7 (`…-code-branch-r1.md`) |
| verify | – | cc/claude-opus-5-5 | dbbe553e | `backend-verify` all steps | 0 | api 3976 pass, shared 900, parity, web typecheck, security PASS |
| fix | A-F1, A-F2 | cc/claude-opus-5-5 | → eb2d9a6c | `bun test --serial src/test/purchase/po/amend src/test/purchase/po/suppliers src/test/purchase/po/candidates` | 0 | 52 + 70 pass (A-F1 red first) |
| fix | A-F3 | cc/claude-opus-5-5 | → 6d470d12 | migration `20261023200000_purchase_candidate_draft_idempotency` on flamboyan_test; `src/test/purchase`; `test:migration` file | 0 | 523 pass; migration 2 pass (replay/race red first) |
| fix | B-F1–F7, A-F4 | cc/claude-opus-5-5 | → 954eb110 | `test:logic src/test/purchase/po src/test/lib`; `test:ui src/test/purchase/po`; web tsc | 0 | 296 logic, 282 ui (new tests red first) |
| CODE r2 | – | codex:gpt-6.1-sol medium | 79f02ec8 | codex exec -s read-only (slices A, B) | 0 | REVISE: A F1–F4, B F1 (`…-code-branch-r2.md`) |
| fix | r2 A-F1..F4 | cc/claude-opus-5-5 | → f5e7be99 | `bun test --serial src/test/purchase/po/suppliers src/test/purchase/po/candidates`; shared candidates | 0 | 74 pass; 12 shared (red first; A-F3 mutation-checked) |
| fix | r2 B-F1 | cc/claude-opus-5-5 | → 6e4cc939 | `test:ui src/test/purchase/po/candidates`; `test:logic src/test/purchase/po/candidates`; web tsc | 0 | 72 ui, 44 logic (red first) |
| CODE r3 | – | codex:gpt-6.1-sol medium | 2119c81a | codex exec -s read-only | 0 | APPROVED; 1 low (race test barrier) (`…-code-branch-r3.md`) |
| fix | r3 F1 | cc/claude-opus-5-5 | → 51a825f8 | `bun test --serial buckets.routes.test.ts -t A-F2` | 0 | pass; fails without key lock (mutation-checked) |
| migrate | – | cc/claude-opus-5-5 | 7d2b40e7 | `prisma migrate deploy` on the remote dev DB (`postgres` @ db.prisma.io; user-approved) | 0 | `20261023200000_purchase_candidate_draft_idempotency` applied; production not migrated |
| verify | – | cc/claude-opus-5-5 | 7d2b40e7 | `backend-verify` all steps | 0 | api 3982 pass, shared 901, parity 0 error, web typecheck, security PASS (65 files) |
| verify | – | cc/claude-opus-5-5 | 7d2b40e7 | `bun run --cwd apps/api test:migration` (flamboyan_test) | 0 | 153 pass |
| verify | – | cc/claude-opus-5-5 | 7d2b40e7 | `frontend-verify`: check, test:logic, test:ui, route tree, greps | 0 | conventions 0 error (1 warn, untouched file), logic 1776, ui 1172, route tree clean, greps no hit (739 lines); build skipped (no route/config/dependency change) |

### Lessons of this branch

Every failed command, retry, user correction, and accepted finding, with its lesson (`branch-finish` §3):

| Incident | Lesson |
|---|---|
| Lessons batched at branch-finish instead of each fix commit (user correction) | L032 |
| Full web gate run four times; one run passed the 10-minute timeout (user correction) | L033 |
| PLAN r2 F2: key added to a `.strict()` response an open old tab parses | L034 |
| CODE r2 B-F1: render-time `new Date()` in an idempotent body renewed the key on retry | L035 |
| CODE r3 F1: race test without a barrier passed without the guard | L036 (and L009) |
| PLAN r1 F1–F3, r2 F1 (missed producer, timeline caller, race test); CODE r1 A-F1..F4, B-F1..F7; CODE r2 A-F1..F4 | no lesson: one-off defects of this change, each fixed with a test; the habits behind them are L034–L036 |
| `prisma migrate dev` refused (modified applied migration on `flamboyan_test`); used `migrate diff` + deploy instead | no lesson: pre-existing test DB drift, L023 covers naming the target DB |
| `prisma migrate deploy` to dev killed (exit 137), rerun after a read-only status check | no lesson: transient process kill; status was checked before the retry |
| `timeout` not found on macOS | no lesson: one-off shell slip, fixed in one step |
| Debug `console.log` probes in tests while finding the native `required` submit block | no lesson: probes removed in the same task; cause (native `required` in jsdom) fixed by schema-only validation |
