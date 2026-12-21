# Plan: QC receive with a quantity difference

Date: 2026-12-21 · Branch: `feature/qc-receiving-quantity` (flow §2.0) · Tier: Full (both tracks, an `@erp/shared` contract used by both apps, and cross-module behavior in `qc` and `notification`; flow §2 tier table)
Modules: [qc/receive-quantity-difference](../modules/qc/receive-quantity-difference/README.md)

## Change brief

`Terima Fisik` stops refusing a quantity above 110% of the shipment. Above the shipment it still needs a reason; above
110% it also needs a confirmation (BR1–BR3). A receive with a difference, over, under, or absent, writes one bell
notification per recipient (BR4, BR8). Both QC notifications go to accounts with `purchase:tracking:read` and the PO
category read key (BR5), and the bell shows for them (BR9). The receive stores its reference per Incoming item, because
it resets `allocated_qty` (data.md).

- Design delta: [README](../modules/qc/receive-quantity-difference/README.md) (BR1–BR9, AC1–AC28, AB1–AB5),
  [ui](../modules/qc/receive-quantity-difference/ui.md), [api](../modules/qc/receive-quantity-difference/api.md),
  [data](../modules/qc/receive-quantity-difference/data.md), [flow](../modules/qc/receive-quantity-difference/flow.md).
- Codebase findings: README → Codebase findings. The only 110% guard is `classifyOverReceipt`
  (`apps/api/src/modules/application/purchase/internal/purchase.coverage.utils.ts:56-63`). Its only caller is the QC
  receive (`apps/api/src/modules/application/qc/incoming/incoming.receive.service.ts:231`). No CHECK or trigger holds it.
- Non-goals: a configurable tolerance, an upper limit, a shortage reason, a new permission key, a change to the payment
  notification, a notification for Koreksi Terima Fisik.

## Per position

Hand-off order: SA → ARC → BE / FE → ARC (records) → QA (`docs/team.md` → Hand-offs).

| Position | Holder | Tasks | Done when | Hand-off to |
|---|---|---|---|---|
| SA | Kujangga | T1–T3 | Ready stop passed (`5d059499d`); SA hand-off note with the self-review (`e58675195`) | ARC (Kujangga) |
| ARC | Kujangga | T4–T6, T18–T19 | Start bundle approved, `self-review ARC` row, contract SHA with `packages/shared gate` green. Records: module docs `implemented`, PRD row `qa`, Postman | BE (Kujangga), FE (Kujangga); after T18: QA (Kujangga) |
| BE | Kujangga | T7–T12 | `be` tasks in the ledger, affected tests and API type check green, security checklist self-review | ARC (Kujangga) for records |
| FE | Kujangga | T13–T17 | `fe` tasks in the ledger, affected tests and web type check green, security checklist self-review | ARC (Kujangga) for records |
| QA | Kujangga | T20–T23 | CODE branch review `APPROVED`, QA report PASS, no open high or medium finding, sign-off | User (end stop) |

The full gate (`backend-verify`, `frontend-verify`) runs once on the final commit in `branch-finish` §2. It is not a task.
Inline run: one session holds every position and runs the tracks one after the other on `feature/qc-receiving-quantity`.
No track branches and no track PRs.

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Rules | Verification | Depends |
|---|---|---|---|---|---|---|---|---|
| T1 | docs | SA | discovery | `docs/modules/qc/receive-quantity-difference/README.md`, `docs/modules/qc/receive-quantity-difference/ui.md` | `feature-discovery`, `module-documentation` | – | Ready stop recorded (`5d059499d`, done before this plan) | – |
| T2 | docs | SA | self-review | – | `feature-discovery` | – | Ledger row `self-review SA`, copied from the SA hand-off note in the README `## Ready` | T1 |
| T3 | docs | SA | hand-off | – | none (hand-off) | – | Hand-off note in the README `## Ready`, commit `e58675195`, next ARC (Kujangga). SA stops | T2 |
| T4 | contract | ARC | migration, shared contract | `apps/api/prisma/schema.prisma`, `apps/api/prisma/migrations/<ts>_qc_receive_notification_type/migration.sql`, `apps/api/prisma/migrations/<ts>_qc_receive_notification/migration.sql` (also `qc_incoming_items.receive_reference_qty`), `packages/shared/src/enums.ts`, `packages/shared/src/me/notification/notification.schema.ts`, `packages/shared/src/me/notification/notification.schema.test.ts`, `packages/shared/src/qc/incoming/incoming.schema.ts`, `packages/shared/src/qc/incoming/incoming.schema.test.ts`, `apps/api/src/test/setup.ts` | `backend-database`, `backend-endpoint` | D01, D11, H01, H06, H07 | see N1. Schema edit → `bunx prisma migrate dev --create-only` twice (enum value first) → SQL read (no unintended `DROP`, see N1). From `apps/api`: `bunx prisma migrate deploy`; `bunx prisma migrate status`; `bunx prisma generate`; `bun run test:setup` on the main checkout DB only (L091: never in a worktree); `bun run test:migration`. Then `bun test packages/shared/src/me/notification packages/shared/src/qc/incoming` (new cases fail first); `bun run --cwd packages/shared gate`; `bun scripts/check-parity.ts --strict`; `bunx turbo run typecheck --filter=@erp/api --filter=@erp/web` (L247) | T5 |
| T5 | contract | ARC | self-review | – | `feature-plan` | – | Ledger row `self-review ARC` before the start bundle: plan checklist, every endpoint has a consumer, plan checks re-run | T3 |
| T6 | contract | ARC | hand-off | – | none (hand-off) | – | Hand-off message: contract SHA, next BE (Kujangga) and FE (Kujangga) | T4, T5 |
| T7 | be | BE | service | `apps/api/src/modules/application/purchase/internal/purchase.coverage.utils.ts`, `apps/api/src/modules/application/qc/incoming/incoming.receive.service.ts`, `apps/api/src/modules/application/qc/incoming/internal/incoming-receive.shared.ts`, `apps/api/src/test/qc/incoming/incoming.receive.test.ts`, `apps/api/src/test/qc/incoming/incoming.direct-receive.test.ts` | `backend-endpoint`, `backend-testing` | S10, S11, A04, D03 | see N2. `bun run --cwd apps/api test src/test/qc/incoming/incoming.receive.test.ts src/test/qc/incoming/incoming.direct-receive.test.ts` (AC1–AC5, AC17, AC18, AC24, AC27 API part, AB2 fail first); `bun run --cwd apps/api typecheck` | T6 |
| T8 | be | BE | service | `apps/api/src/modules/application/qc/incoming/internal/quantity-difference-notification.shared.ts` (new), `apps/api/src/modules/application/qc/incoming/incoming.receive.service.ts`, `apps/api/src/modules/application/qc/incoming/internal/incoming-count-posting.shared.ts`, `apps/api/src/test/qc/incoming/incoming.receive-notification.test.ts` (new), `apps/api/src/test/qc/incoming/incoming.count-notification.test.ts`, `apps/api/src/test/purchase/po/payment/payment.notification.test.ts`, `apps/api/src/test/qc/qc.fixture.ts` | `backend-endpoint`, `backend-auth`, `backend-testing` | S05, S09, S11, D03, D09, A08 | see N3. `bun run --cwd apps/api test src/test/qc/incoming/incoming.receive-notification.test.ts src/test/qc/incoming/incoming.count-notification.test.ts src/test/purchase/po/payment/payment.notification.test.ts` (AC6–AC13, AC15, AC20, AC22, AC25, AB1, AB4 fail first); `bun run --cwd apps/api typecheck` | T7 |
| T9 | be | BE | endpoint | `apps/api/src/modules/application/me/notification/notification.service.ts`, `apps/api/src/test/me/notification/notification.routes.test.ts` | `backend-endpoint`, `backend-testing` | S05, S09, D09 | see N4. `bun run --cwd apps/api test src/test/me/notification/` (receive row shape with `shipment_slug`, absent item, AC23 mark read, AB4 fail first); `bun run --cwd apps/api typecheck` | T8 |
| T10 | be | BE | tests | `apps/api/src/test/migration/notifications.migration.test.ts` | `backend-database`, `backend-testing` | D01, D11 | `bun run --cwd apps/api test:migration` with the new cases: three-branch `notifications_source_check`, `notifications_receipt_po_id_fkey` Restrict with a cross-PO refusal (AB5), `@@unique([account_id, receipt_id])`, the `receive_reference_qty` CHECK; `bun run --cwd apps/api typecheck` | T6 |
| T11 | be | BE | self-review | – | `backend-security-review` | – | Affected tests and `bun run --cwd apps/api typecheck` green; `backend-security-review` checklist on the `be` diff; security evidence file; ledger row `self-review BE`. No full gate here | T7, T8, T9, T10 |
| T12 | be | BE | hand-off | – | none (hand-off) | – | Hand-off message: last `be` commit, next ARC (Kujangga) for records. BE stops | T11 |
| T13 | fe | FE | form | `apps/web/src/features/qc/incoming/incoming-forms.ts`, `apps/web/src/features/qc/incoming/use.incoming.ts`, `apps/web/src/test/qc/incoming/incoming-forms.test.ts`, `apps/web/src/test/qc/incoming/use.incoming.test.tsx` | `frontend-forms`, `frontend-api-client`, `frontend-testing` | FF05, FA02, FT02 | see N5. `bun run --cwd apps/web test:logic src/test/qc/incoming/incoming-forms.test.ts src/test/qc/incoming/use.incoming.test.tsx` (no 110% field error, items above 110%, confirm flag on every batch row, 422 details, AC19 resend fail first); `bun run --cwd apps/web typecheck` | T6 |
| T14 | fe | FE | ui | `apps/web/src/features/qc/incoming/components/incoming-receive-dialog.tsx`, `apps/web/src/features/qc/incoming/components/receive-item.tsx`, `apps/web/src/features/qc/incoming/components/receive-confirm-dialog.tsx` (new), `apps/web/src/test/qc/incoming/incoming-receive-dialog.test.tsx` | `frontend-design`, `frontend-ui`, `frontend-forms`, `frontend-testing` | DS-M03, DS-C08, DS-B01, DS-W01, DS-N01 | `bun run --cwd apps/web test:ui src/test/qc/incoming/incoming-receive-dialog.test.tsx` (AC16 warning and dialog, AC27 two items, AC28 "dialokasikan" reference, Batal keeps entries, server 422 opens the dialog; fail first); `bun run --cwd apps/web typecheck` | T13 |
| T15 | fe | FE | ui | `apps/web/src/features/me/notification/components/notification-list.tsx`, `apps/web/src/features/me/notification/components/notification-bell.tsx`, `apps/web/src/test/me/notification/notification-bell.test.tsx`, `apps/web/src/test/me/notification/notification-bell.badge.test.tsx` | `frontend-ui`, `frontend-auth`, `frontend-testing` | DS-W01, FA02 | see N6. `bun run --cwd apps/web test:ui src/test/me/notification/notification-bell.test.tsx` (AC6 text, AC15 "tidak datang (dikirim …)", AC26 every item on its own line, AC14 navigation, AC21 bell and count for `purchase:tracking:read`; fail first); `bun run --cwd apps/web typecheck` | T6 |
| T16 | fe | FE | self-review | – | `frontend-security-review` | – | Affected tests and `bun run --cwd apps/web typecheck` green; each `ui.md` `Elements` row and permission matrix line checked against the component (L230); `frontend-security-review` checklist; ledger row `self-review FE`. No full gate here | T14, T15 |
| T17 | fe | FE | hand-off | – | none (hand-off) | – | Hand-off message: last `fe` commit, next ARC (Kujangga) for records. FE stops | T16 |
| T18 | docs | ARC | docs | `docs/modules/qc/receive-quantity-difference/`, `docs/modules/qc/lot-inspection/README.md`, `docs/modules/qc/lot-inspection/ui.md`, `docs/modules/qc/lot-inspection/api.md`, `docs/modules/notification/`, `docs/prd/README.md`, `apps/api/docs/postman/erp-flamboyan.postman_collection.json` | `module-documentation` | – | Links resolve; status `implemented`; lot-inspection api.md 400 row for "above 110%" replaced; PRD row `qa` with `Next: QA`; `bun run --cwd apps/api postman:validate`; committed before the CODE branch review | T12, T17 |
| T19 | docs | ARC | hand-off | – | none (hand-off) | – | Hand-off message: records commit, next QA (Kujangga). ARC stops | T18 |
| T20 | qa | QA | black box | `docs/qa/2026-12-21-qc-receive-quantity-difference.md` → Black box | `frontend-testing`, `backend-testing` | – | Per `docs/qa/README.md` → Black box testing: one BB case per AC1–AC28, with negative, boundary (110% exactly), and permission cases; every row PASS | T19 |
| T21 | qa | QA | white box | `docs/qa/2026-12-21-qc-receive-quantity-difference.md` → White box, Security review | `backend-security-review`, `frontend-security-review`, `backend-code-review`, `frontend-code-review` | – | Per `docs/qa/README.md` → White box testing: one WB row per BR1–BR9 with `path:line` and its test; AB1–AB5 tested; security evidence files PASS; CODE branch review by `codex` `APPROVED` | T19 |
| T22 | qa | QA | self-review | – | none (QA checklist: docs/qa/README.md) | – | Ledger row `self-review QA`: every AC has a BB case, every BR has a WB row, every finding has a status | T20, T21 |
| T23 | qa | QA | hand-off | `docs/qa/2026-12-21-qc-receive-quantity-difference.md` → Sign-off | none (hand-off) | – | QA sign-off, then `branch-finish` (finish: stop before push), end stop to the user. QA stops | T22 |

T4 is the contract lock: one task and one commit for the two migrations, the enum value, the shared schemas, and the
test cleanup in `setup.ts` (L111). `setup.ts` is an `ARC` path (`docs/team.md` → Path ownership), and the `Restrict` FK
breaks every test reset without it.

Notes (only decisions a skill template cannot show):

- N1 (T4): `NotificationType` gets `QC_RECEIVE_DIFFERENCE` in its own migration (precedent
  `apps/api/prisma/migrations/20261216074707_qc_count_notification_type/migration.sql`). The second migration adds
  `qc_incoming_items.receive_reference_qty` with its CHECK, and `notifications.receipt_id` (TEXT, as
  `purchase_receipts.id`) with the composite FK `(receipt_id, po_id)` → `purchase_receipts(id, po_id)` `Restrict`, the
  unique `(account_id, receipt_id)`, and the index. It drops and adds `notifications_source_check` with three branches
  (data.md → Constraints). The name stays, so
  `apps/api/src/test/migration/qc-lot-count.migration.test.ts:187` keeps passing. `ResponseNotificationSchema` gets
  `receive_difference` as `.nullable().optional()` (L212: `apps/api` keeps type-checking before T9). Its `superRefine`
  requires it non-null for `QC_RECEIVE_DIFFERENCE` only, and keeps `count_difference` non-null for
  `QC_COUNT_DIFFERENCE` only; today it ties `count_difference` to "not a payment"
  (`packages/shared/src/me/notification/notification.schema.ts:52-56`). `setup.ts` deletes
  `notification` rows with `receipt_id` not null before `purchaseReceipt.deleteMany()` (`apps/api/src/test/setup.ts:57-65`).
- N2 (T7): `classifyOverReceipt` (`purchase.coverage.utils.ts:56-63`) returns `OVER_TOLERANCE` without throwing. The
  receive loop (`incoming.receive.service.ts:226-235`) keeps the reason check first, collects the PO items above 110%
  with a batch row without `confirm_over_tolerance`, and throws one 422 `QC_RECEIVE_CONFIRMATION_REQUIRED` with
  `details.items` before the receipt number (`:238`). `receiveItemsHash` (`:89-99`) adds `confirm_over_tolerance` only
  when true. The Incoming item update (`:309-318`) also writes `receive_reference_qty` with the checked reference. `ReceiveItemSchema` picks `confirm_over_tolerance`
  (`internal/incoming-receive.shared.ts:6-8`). The test "a receive refused after the ATA write"
  (`incoming.direct-receive.test.ts:280-291`) still refuses 1000 kg for the missing reason; update its comment.
- N3 (T8): `notifyCountDifference` (`internal/incoming-count-posting.shared.ts:179-194`) and the new receive fan-out call
  one helper in `quantity-difference-notification.shared.ts`. It returns the required keys
  (`purchase:tracking:read`, the PO category read key) and the excluded accounts (actor, act-as person). The receive
  computes the differences from the Incoming items and the request rows after the lots exist, and calls `notifyAccounts`
  only when one differs. Absent items are the Incoming items without a request row and with reference > 0. Run `codegraph callers notifyCountDifference` before the edit and list each caller in the
  ledger (L229).
- N4 (T9): `notificationSelect` (`notification.service.ts:35-53`) adds `receipt` with its receipt items (`po_item_id`,
  `qty`) and its single `qc_incomings` row (shipment transport and reference, items with `sj_qty`, `allocated_qty`,
  names, units). `toReceiveDifference` derives the items as data.md → Read says. One nested select; no query per row.
- N5 (T13): `receiveProblems` (`incoming-forms.ts:110-128`) drops the 110% problem and keeps the reason problem.
  A new pure function lists the items above 110% (`isAboveTolerance`, `toleranceLimit` from
  `@erp/shared/qc/incoming/count-calculation`). `buildReceiveItems` sets `confirm_over_tolerance` on the listed items when
  the user confirmed. The receive mutation maps 422 `QC_RECEIVE_CONFIRMATION_REQUIRED` to the dialog state, as
  `use.incoming-count.ts` does for the count. The item total text (`receive-item.tsx:113`, `:159-160`, T14) uses
  `receiveReferences` (`incoming-forms.ts:84-85`) instead of `sj_qty`, with the label "dialokasikan" without a shipment. `RECEIVE_POST_REPLAY_CODES` (`use.incoming.ts:93-104`) adds the code.
- N6 (T15): `detailOf` (`notification-list.tsx:17-26`) adds the shipment part; the row lists every receive item on its own
  line ("dialokasikan" when `shipment_slug` is null).
  `NotificationBell` (`notification-bell.tsx:18-22`) checks `purchase:tracking:read` instead of `purchase:tracking:write`.
  The bell click (`notification-bell.tsx:39-42`) opens `/purchase/delivery/$poSlug` tab `all` for both QC types.

## Ownership

| Track | Owner | Worktree / branch | May write | Must not write |
|---|---|---|---|---|
| contract | ARC (Kujangga), this session | `feature/qc-receiving-quantity` | `apps/api/prisma/schema.prisma`, `apps/api/prisma/migrations/`, `packages/shared/src/me/notification/`, `packages/shared/src/qc/incoming/incoming.schema*.ts`, `packages/shared/src/enums.ts`, `apps/api/src/test/setup.ts`. `ARC` keeps these after the lock | `apps/web/`, `apps/api/src/modules/` |
| be | BE (Kujangga), this session | `feature/qc-receiving-quantity` | `apps/api/src/modules/application/qc/incoming/`, `apps/api/src/modules/application/purchase/internal/purchase.coverage.utils.ts`, `apps/api/src/modules/application/me/notification/`, `apps/api/src/test/qc/`, `apps/api/src/test/me/notification/`, `apps/api/src/test/purchase/po/payment/payment.notification.test.ts`, `apps/api/src/test/migration/notifications.migration.test.ts` | `apps/web/`, `packages/`, `apps/api/prisma/`, `apps/api/src/test/setup.ts` |
| fe | FE (Kujangga), this session | `feature/qc-receiving-quantity` | `apps/web/src/features/qc/incoming/`, `apps/web/src/features/me/notification/`, `apps/web/src/test/qc/incoming/`, `apps/web/src/test/me/notification/` | `apps/api/`, `packages/` |
| docs | ARC (Kujangga), this session | `feature/qc-receiving-quantity`, after the tracks | `docs/modules/qc/receive-quantity-difference/`, `docs/modules/qc/lot-inspection/`, `docs/modules/notification/`, `docs/prd/README.md`, Postman collection, the plan's ledger | `apps/*/src/`, `packages/` |
| qa | QA (Kujangga), this session | `feature/qc-receiving-quantity`, after the records commit | `docs/qa/2026-12-21-qc-receive-quantity-difference.md`, its review records in `docs/reviews/`, the plan's ledger | `apps/`, `packages/`, `docs/modules/` |

## Execution Context

- Execution mode: `PENDING`
- Transport: `inline`
- Orchestrator: `none`
- Doc author: `claude:claude-opus-5-5`
- Doc reviewer: `codex` (effort `high`), DESIGN review, then PLAN review (Full)
- Main executor (contract, or the only track; solo: may also run `be`): `PENDING`
- Parallel executors (one per other track; team mode: `be` apart from the `ARC` contract executor): `be = PENDING; fe = PENDING`
- Code reviewer: `codex` (effort `high`), per track (`be`, `fe`) after its security gate, then the CODE branch review started by QA (T21)
- Review cap: `3` per stage (user 2026-12-21; flow §7 allows at most 5 on Full)
- Finish: `stop before push`
- GitHub tracking: `no`
- Team mode: `team`
- Positions: `SA=Kujangga; ARC=Kujangga; BE=Kujangga; FE=Kujangga; QA=Kujangga`
- QA report: `docs/qa/2026-12-21-qc-receive-quantity-difference.md` (black box AC1–AC28, white box BR1–BR9)
- Contract SHA: `PENDING`
- Fork SHA (track worktrees start here): `n/a` (inline, one branch)
- Base commit: `PENDING`
- Environment per track (development database, test database, `REDIS_DB` index, API port, Vite port): `PENDING`

## Ledger

Format and writer: `docs/ai-development-flow.md` §7.

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| self-review SA | – | claude:claude-opus-5-5 | `5d059499d` → `e58675195` | – | 0 | Copied from the SA hand-off note: every BR has an AC; BR2, BR3, BR4, BR5 have negative cases (AC2, AC4, AC8, AC9); AC5 is the 110% boundary; every `ui.md` element names its source; one ASSUMPTION |
| self-review ARC | – | claude:claude-opus-5-5 | `e58675195` → plan commit | `bun run check:workflow`; plan-checks greps (L115, L148, L167, L174) | 0 | Every task has Owner, skill, rules, Verification; groups end with self-review and hand-off; every BR1–BR8 and AC1–AC15 maps to T7–T10, T13–T15, T20–T21; both endpoints have a consumer; L148: `notifications_source_check` keeps its name; L174: the old 110% assertions are in T7 (`incoming.direct-receive.test.ts`) and T13 and T14 (`incoming-forms.test.ts:120`, `incoming-receive-dialog.test.tsx:513`); L115: web narrowings in T15; L167: the receive service is the only receive write |
