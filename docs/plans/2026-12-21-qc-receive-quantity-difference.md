# Plan: QC receive with a quantity difference

Date: 2026-12-21 · Branch: `feature/qc-receiving-quantity` (flow §2.0) · Tier: Full (both tracks, an `@erp/shared` contract used by both apps, and cross-module behavior in `qc` and `notification`; flow §2 tier table)
Modules: [qc/receive-quantity-difference](../modules/qc/receive-quantity-difference/README.md)

## Change brief

`Terima Fisik` stops refusing a quantity above 110% of its reference. Above the reference it still needs a reason; above
110% it also needs a confirmation on every batch row of the PO item (BR1–BR3). A receive with a difference, over, under,
or absent, writes one bell notification per recipient (BR4, BR8). Both QC notifications go to accounts with
`purchase:tracking:read` and the PO category read key (BR5), and the bell shows for them (BR9). The receive stores its
reference per Incoming item, because it resets `allocated_qty` (data.md).

- Design: [README](../modules/qc/receive-quantity-difference/README.md) (BR1–BR9, AC1–AC28, AB1–AB5),
  [ui](../modules/qc/receive-quantity-difference/ui.md), [api](../modules/qc/receive-quantity-difference/api.md),
  [data](../modules/qc/receive-quantity-difference/data.md), [flow](../modules/qc/receive-quantity-difference/flow.md).
  DESIGN review closed `APPROVED` at `4da7687f7` (`docs/reviews/2026-12-21-qc-receive-quantity-difference-design-r4.md`).
- Codebase findings: README → Codebase findings. The only 110% guard is `classifyOverReceipt`
  (`apps/api/src/modules/application/purchase/internal/purchase.coverage.utils.ts:56-63`). Its only caller is the QC
  receive (`apps/api/src/modules/application/qc/incoming/incoming.receive.service.ts:231`). No CHECK or trigger holds it.
- Non-goals: a configurable tolerance, an upper limit, a shortage reason, a new permission key, a change to the payment
  notification, a notification for Koreksi Terima Fisik.

## Per position

Hand-off order: SA → ARC → BE / FE → ARC (records) → QA (`docs/team.md` → Hand-offs).

| Position | Holder | Tasks | Done when | Hand-off to |
|---|---|---|---|---|
| SA | Kujangga | T1–T3, T30–T32 | Ready stop passed (`5d059499d`); SA hand-off note with the self-review (`e58675195`); after the tracks merge, the requirement text of the touched module docs states the built behavior | ARC (Kujangga); after T32: ARC (Kujangga) for the records |
| ARC | Kujangga | T4–T8, T21–T23 | Start bundle approved and recorded; contract SHA (= hand-off SHA) with `packages/shared gate` green; test reset commit; tracks integrated (`built`); records committed (`qa`) | BE (Kujangga), FE (Kujangga); after T21: SA (Kujangga); after T23: QA (Kujangga) |
| BE | Kujangga | T9–T15, T29 | `be` tasks in the ledger, affected tests and API type check green, security checklist self-review, track CODE review `APPROVED` | ARC (Kujangga) for integration |
| FE | Kujangga | T16–T20 | `fe` tasks in the ledger, affected tests and web type check green, security checklist self-review, track CODE review `APPROVED` | ARC (Kujangga) for integration |
| QA | Kujangga | T24–T28 | Full gate green, CODE branch review `APPROVED`, QA report PASS, QA final review `APPROVED`, no open high or medium finding, sign-off | User (end stop) |

One holder holds every position and runs every task in this session. The tracks still run on their own branches
(`docs/team.md` → Rules that change from `solo`, Worktrees). The holder built every track, so the agent reviewer `codex`
is the CODE reviewer alone (`docs/team.md` → Review rules 2 and 4).

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Rules | Verification | Depends |
|---|---|---|---|---|---|---|---|---|
| T1 | docs | SA | discovery | `docs/modules/qc/receive-quantity-difference/README.md`, `docs/modules/qc/receive-quantity-difference/ui.md` | `feature-discovery`, `module-documentation` | – | Ready stop recorded (`5d059499d`, done before this plan) | – |
| T2 | docs | SA | self-review | – | `feature-discovery` | – | Ledger row `self-review SA`, copied from the SA hand-off note in the README `## Ready` | T1 |
| T3 | docs | SA | hand-off | – | none (hand-off) | – | Hand-off note in the README `## Ready`, commit `e58675195`, next ARC (Kujangga). SA stops | T2 |
| T4 | docs | ARC | self-review | – | `feature-plan` | – | Ledger row `self-review ARC` before the start bundle: plan checklist, plan checks re-run, every BR, AC, and AB mapped to a task | T3 |
| T5 | docs | ARC | docs | `docs/plans/2026-12-21-qc-receive-quantity-difference.md`, `docs/prd/README.md`, `docs/modules/qc/receive-quantity-difference/` | `feature-plan` | – | Approval commit `docs(plan): qc receive quantity difference approved` (feature-plan step 9): execution mode and track PR mode recorded, PRD row `planned` with `Next: ARC`, plan path in the module docs | T4 |
| T6 | contract | ARC | migration, shared contract | `apps/api/prisma/schema.prisma`, `apps/api/prisma/migrations/<ts>_qc_receive_notification_type/migration.sql`, `apps/api/prisma/migrations/<ts>_qc_receive_notification/migration.sql`, `packages/shared/src/enums.ts`, `packages/shared/src/me/notification/notification.schema.ts`, `packages/shared/src/me/notification/notification.schema.test.ts`, `packages/shared/src/qc/incoming/incoming.schema.ts`, `packages/shared/src/qc/incoming/incoming.schema.test.ts`, `docs/prd/README.md` (status `contract-locked`) | `backend-database`, `backend-endpoint` | D01, D11, D13, H01, H06, H07 | see N1 and N8. One contract-lock commit (L111). Schema edit → `bunx prisma migrate dev --create-only` twice (enum value first) → SQL read (no unintended `DROP`). From `apps/api`: `env DATABASE_URL=<dev url> bunx prisma migrate deploy`, then `migrate status` with the same env; `env DATABASE_URL=<test url> bunx prisma migrate deploy`, then `migrate status`; `bunx prisma generate`; `bun run test:migration` (existing suites; no `test:setup`, L091). Then `bun test packages/shared/src/me/notification packages/shared/src/qc/incoming` (new cases fail first); `bun run --cwd packages/shared gate`; `bun scripts/check-parity.ts --strict`; `bunx turbo run typecheck --filter=@erp/api --filter=@erp/web` (L247). The T6 commit is the contract SHA and the hand-off SHA; it sets the PRD row to `contract-locked` with `Next: BE, FE` (feature-plan step 10) | T5 |
| T7 | contract | ARC | tests | `apps/api/src/test/setup.ts` | `backend-testing` | D11 | see N1 and N9. Own commit on `feature/qc-receiving-quantity` after T6: the lock writes nothing under `apps/api/src/` (flow §6.2 step 2). `bun run --cwd apps/api typecheck`. The reset proof is the T29 test of `BE` | T6 |
| T8 | contract | ARC | hand-off | – | none (hand-off) | – | Hand-off message: hand-off SHA = T6 commit (the contract SHA), next BE (Kujangga) and FE (Kujangga); the T7 SHA that `BE` merges in T29 (N9); expected type errors listed (none expected, N1). No new commit: the PRD row changed in T6 | T7 |
| T29 | be | BE | tests | `apps/api/src/test/setup.reset.test.ts` | `backend-testing` | D11 | see N9. In the `-be` worktree at the T6 base, a reset case with a receipt and a notification with `receipt_id` fails on the Restrict FK: `bun run --cwd apps/api test src/test/setup.reset.test.ts`, output in the ledger. Merge the T7 SHA; the same command passes; `bun run --cwd apps/api typecheck` | T7, T8 |
| T9 | be | BE | service | `apps/api/src/lib/notification.ts`, `apps/api/src/modules/application/qc/incoming/internal/quantity-difference-notification.shared.ts` (new), `apps/api/src/modules/application/qc/incoming/internal/incoming-count-posting.shared.ts`, `apps/api/src/test/lib/notification.test.ts` (new), `apps/api/src/test/qc/incoming/incoming.count-notification.test.ts`, `apps/api/src/test/purchase/po/payment/payment.notification.test.ts` | `backend-endpoint`, `backend-auth`, `backend-testing` | A08, S05, D03, D09 | see N3. `bun run --cwd apps/api test src/test/lib/notification.test.ts src/test/qc/incoming/incoming.count-notification.test.ts src/test/purchase/po/payment/payment.notification.test.ts` (receipt source rows; AC10 without tracking write; AC22 Cek ulang and Hold; correction with the same Selisih; AC11 payment unchanged; fail first); `bun run --cwd apps/api typecheck` | T29 |
| T10 | be | BE | endpoint | `apps/api/src/modules/application/purchase/internal/purchase.coverage.utils.ts`, `apps/api/src/modules/application/qc/incoming/incoming.receive.service.ts`, `apps/api/src/modules/application/qc/incoming/internal/incoming-receive.shared.ts`, `apps/api/src/test/qc/incoming/incoming.receive.test.ts`, `apps/api/src/test/qc/incoming/incoming.direct-receive.test.ts`, `apps/api/src/test/qc/incoming/incoming.routes.test.ts` | `backend-endpoint`, `backend-testing` | S10, S11, T02, T08, A04, D03 | see N2. `bun run --cwd apps/api test src/test/qc/incoming/incoming.receive.test.ts src/test/qc/incoming/incoming.direct-receive.test.ts src/test/qc/incoming/incoming.routes.test.ts` (fail first: AC1–AC5, AC17, AC18, AC24, AC27 API part, AB2 with and without the flag, `receive_reference_qty` written, the old-hash replays of N2 without the field and with `confirm_over_tolerance: false`, 401 and 403 kept); `bun run --cwd apps/api typecheck` | T9 |
| T11 | be | BE | service | `apps/api/src/modules/application/qc/incoming/incoming.receive.service.ts`, `apps/api/src/test/qc/incoming/incoming.receive-notification.test.ts` (new), `apps/api/src/test/qc/incoming/incoming.count-notification.test.ts`, `apps/api/src/test/qc/incoming/incoming.routes.test.ts`, `apps/api/src/test/qc/qc.fixture.ts` | `backend-endpoint`, `backend-auth`, `backend-testing` | S05, S09, S11, D03, D09, T07 | see N3. `bun run --cwd apps/api test src/test/qc/incoming/incoming.receive-notification.test.ts src/test/qc/incoming/incoming.count-notification.test.ts src/test/qc/incoming/incoming.routes.test.ts` (fail first, rows only: one row per recipient with `receipt_id` for AC6, AC7, AC15, AC20, AC25; none for AC8; AC9 actor, suspended, no category key, category key without `purchase:tracking:read`; act-as excludes both accounts; a refused receive writes none; AC13: receive 125 kg against 100 kg, then a count of 125 kg gives one receive row and zero `QC_COUNT_DIFFERENCE` rows. Route tests (N10): AC12 serial replay answers 201 then 200 with the same receipt slug and `replayed`; AB1 two parallel identical requests give one 201 and one 200; both check one receipt, one stock posting, one row per recipient); `bun run --cwd apps/api typecheck` | T10 |
| T12 | be | BE | endpoint | `apps/api/src/modules/application/me/notification/notification.service.ts`, `apps/api/src/test/me/notification/notification.routes.test.ts` | `backend-endpoint`, `backend-testing` | S05, S09, D09 | see N4. `bun run --cwd apps/api test src/test/me/notification/ src/test/qc/incoming/incoming.receive-notification.test.ts` (fail first: DTO values of AC6 with `shipment_slug`, AC7, AC15, AC20, AC25 with SJ and allocation different, item order; AC23 mark read twice; AB4: a valid row, the category key revoked, then list empty, unread count 0, mark read 404, row unchanged); `bun run --cwd apps/api typecheck` | T11 |
| T13 | be | BE | tests | `apps/api/src/test/migration/notifications.migration.test.ts` | `backend-database`, `backend-testing` | D01, D11, D13 | see N5. `bun run --cwd apps/api test:migration` (fail first: source matrix, AB5 cross-PO FK, Restrict, unique, index, `receive_reference_qty` CHECK with null, 0, and −1, upgrade with old payment and count rows); `bun run --cwd apps/api typecheck` | T8 |
| T14 | be | BE | self-review | – | `backend-security-review` | – | Affected tests and `bun run --cwd apps/api typecheck` green; `backend-security-review` checklist on the `be` diff; security evidence file; ledger row `self-review BE`; track CODE review by `codex` `APPROVED` (`.agents/prompt-review.md`, stage CODE, diff `<T6 SHA>..<be head>`, which also holds the merged T7 commit). No full gate here | T9, T10, T11, T12, T13, T29 |
| T15 | be | BE | hand-off | – | none (hand-off) | – | Track hand-off per the `Track PR mode` of Execution Context; next ARC (Kujangga) for integration. BE stops | T14 |
| T16 | fe | FE | api-client, form | `apps/web/src/features/qc/incoming/incoming.service.ts`, `apps/web/src/features/qc/incoming/incoming-forms.ts`, `apps/web/src/features/qc/incoming/use.incoming.ts`, `apps/web/src/test/qc/incoming/incoming.service.test.ts`, `apps/web/src/test/qc/incoming/incoming-forms.test.ts`, `apps/web/src/test/qc/incoming/use.incoming.test.tsx` | `frontend-api-client`, `frontend-forms`, `frontend-testing` | FF05, FA02, FT02 | see N6. `bun run --cwd apps/web test:logic src/test/qc/incoming/incoming.service.test.ts src/test/qc/incoming/incoming-forms.test.ts src/test/qc/incoming/use.incoming.test.tsx` (fail first: multipart `payload` JSON with the flag on every confirmed batch row and without it elsewhere; no 110% field error (`incoming-forms.test.ts:120` changes); items above 110% with AB3 1000 against 100 and AC27 two items; reference "dialokasikan" without a shipment; AC19 resend answered 422 unlocks and asks); `bun run --cwd apps/web typecheck` | T8 |
| T17 | fe | FE | ui | `apps/web/src/features/qc/incoming/components/incoming-receive-dialog.tsx`, `apps/web/src/features/qc/incoming/components/receive-item.tsx`, `apps/web/src/features/qc/incoming/components/receive-confirm-dialog.tsx` (new), `apps/web/src/test/qc/incoming/incoming-receive-dialog.test.tsx` | `frontend-design`, `frontend-ui`, `frontend-forms`, `frontend-testing` | DS-M03, DS-C08, DS-B01, DS-W01, DS-N01 | `bun run --cwd apps/web test:ui src/test/qc/incoming/incoming-receive-dialog.test.tsx` (fail first: `:513` changes; AC16 no request before "Simpan", "Simpan" sends the flags, "Batal" keeps the entries; AC27 two items; AC28 "dari 100 kg" and "dialokasikan"; shortage text; busy state; a refusal other than confirmation closes the dialog; a server 422 opens it); `bun run --cwd apps/web typecheck` | T16 |
| T18 | fe | FE | ui | `apps/web/src/features/me/notification/components/notification-list.tsx`, `apps/web/src/features/me/notification/components/notification-bell.tsx`, `apps/web/src/test/me/notification/notification-bell.test.tsx`, `apps/web/src/test/me/notification/notification-bell.badge.test.tsx`, `apps/web/src/test/layout/topbar.test.tsx` | `frontend-ui`, `frontend-auth`, `frontend-testing` | DS-W01, FA02 | see N7. `bun run --cwd apps/web test:ui src/test/me/notification/notification-bell.test.tsx src/test/me/notification/notification-bell.badge.test.tsx src/test/layout/topbar.test.tsx` (fail first: a key-aware `has` mock; read-only, write-only, and no key; count 0 and 1 (AC21); row lines of AC6, AC7, AC15, AC25, AC26; no unit; no shipment; AC14 navigation); `bun run --cwd apps/web typecheck` | T8 |
| T19 | fe | FE | self-review | – | `frontend-security-review` | – | Affected tests and `bun run --cwd apps/web typecheck` green; each `ui.md` `Elements` row and permission matrix line checked against the component (L230); `frontend-security-review` checklist; ledger row `self-review FE`; track CODE review by `codex` `APPROVED` (stage CODE, diff `<T6 SHA>..<fe head>`). No full gate here | T17, T18 |
| T20 | fe | FE | hand-off | – | none (hand-off) | – | Track hand-off per the `Track PR mode` of Execution Context; next ARC (Kujangga) for integration. FE stops | T19 |
| T21 | docs | ARC | docs | `docs/plans/2026-12-21-qc-receive-quantity-difference.md` (ledger), `docs/prd/README.md` | none (hand-off) | – | Both tracks merged into `feature/qc-receiving-quantity` per the `Track PR mode`; ledger rows `hand-off be` and `hand-off fe`; PRD row `built` in the merge commit of the last track; `bun scripts/check-parity.ts --strict` | T15, T20 |
| T30 | docs | SA | docs | `docs/modules/notification/README.md`, `docs/modules/notification/ui.md`, `docs/modules/qc/lot-inspection/ui.md`, `docs/modules/qc/final-decision/README.md` (BR29 only) | `module-documentation` | – | see N11. BR29 of final-decision: Jumlah Box comes from the reference of receive-quantity-difference BR1, not from the sent quantity (CODE fe r2 F7). Each "planned" or "replaced by" marker that names receive-quantity-difference in these files is replaced by the built text (bell with `purchase:tracking:read`, BR9; the third notification type; the 110% row; the bell rows); `grep -n -e "receive-quantity-difference" <files>` shows no open marker; links resolve. No PRD edit: the row stays `built` with `Next: ARC`, because `ARC` runs the records step | T21 |
| T31 | docs | SA | self-review | – | `feature-design` | – | Ledger row `self-review SA (records)`: feature-design step 6 part A on the T30 diff; each changed line matches its rule (BR1 and BR3 for the 110% row, BR4 for the third notification type, BR5 for the recipients, BR9 for the bell) and the built components | T30 |
| T32 | docs | SA | hand-off | – | none (hand-off) | – | Hand-off message: T30 commit, next ARC (Kujangga) for T22. SA stops | T31 |
| T22 | docs | ARC | docs | `docs/modules/qc/receive-quantity-difference/` (`api.md`, `data.md`, `flow.md`; status cells of `README.md` and `ui.md`), `docs/modules/qc/lot-inspection/api.md`, status cells of `docs/modules/qc/lot-inspection/README.md`, `docs/modules/notification/api.md`, `docs/modules/notification/data.md`, `docs/prd/README.md`, `apps/api/docs/postman/erp-flamboyan.postman_collection.json` | `module-documentation` | – | Links resolve; status `implemented`; lot-inspection api.md 400 row for "above 110%" replaced; notification api.md and data.md carry the third type and `receipt_id`; README and `ui.md` edits are status cells only (`docs/team.md` → Path ownership); PRD row `qa` with `Next: QA`; `bun run --cwd apps/api postman:validate` | T32 |
| T23 | docs | ARC | hand-off | – | none (hand-off) | – | Hand-off message: records commit, next QA (Kujangga). ARC stops | T22 |
| T24 | qa | QA | gate | `docs/plans/2026-12-21-qc-receive-quantity-difference.md` (ledger), `docs/reviews/` | `backend-verify`, `frontend-verify`, `backend-code-review`, `frontend-code-review` | – | Full gate once on the records commit (AGENTS.md → Definition of done, both lists), ledger row with each exit code; then the CODE branch review by `codex` (diff `<base>..HEAD`) `APPROVED` and recorded | T23 |
| T25 | qa | QA | black box | `docs/qa/2026-12-21-qc-receive-quantity-difference.md` → Black box | `frontend-testing`, `backend-testing` | – | Per `docs/qa/README.md` → Black box testing: one BB case per AC1–AC28, with negative, boundary (110% exactly), and permission cases; every row PASS | T24 |
| T26 | qa | QA | white box | `docs/qa/2026-12-21-qc-receive-quantity-difference.md` → White box, Security review | `backend-security-review`, `frontend-security-review` | – | Per `docs/qa/README.md` → White box testing: one WB row per BR1–BR9 with `path:line` and its test; AB1–AB5 each named with its test; security evidence files PASS | T24 |
| T27 | qa | QA | self-review | `docs/reviews/2026-12-21-qc-receive-quantity-difference-qa-final-r<round>.md` | none (QA checklist: docs/qa/README.md) | – | Ledger row `self-review QA`: every AC has a BB case, every BR has a WB row, every finding has a status. Then the QA final review by `codex` on the committed QA report (`.agents/prompt-review.md` → Team mode: diff `<base>..HEAD`, the QA report, every review record, a `self-review <code>` row per position). The holder built both tracks, so the agent reviewer reviews alone (`docs/team.md` → Review rules 4). `APPROVED` recorded before T28 | T25, T26 |
| T28 | qa | QA | hand-off | `docs/qa/2026-12-21-qc-receive-quantity-difference.md` → Sign-off | none (hand-off) | – | QA sign-off, then `branch-finish` (finish: stop before push). It reuses the T24 gate only when every later commit is a metadata commit: the QA report in `docs/qa/`, review records in `docs/reviews/`, or new ledger rows (flow §1 principle 8, `POLICY.md` → Manual merge rule item 3). Any other change runs the gate and a CODE review round on its delta again. Needs the T27 QA final review `APPROVED`. End stop to the user. QA stops | T27 |

T6 is the contract lock: one task and one commit for the two migrations, the enum value, and the shared schemas (L111).
The T6 commit is the contract SHA and the hand-off SHA; both track worktrees start there (`docs/team.md` → Worktrees).
T7 is a separate `ARC` commit, because the lock writes nothing under `apps/api/src/` (flow §6.2 step 2) and
`apps/api/src/test/setup.ts` is an `ARC` path (`docs/team.md` → Path ownership). `setup.reset.test.ts` matches
`apps/api/**`, so its test belongs to `BE` (T29).

Notes (only decisions a skill template cannot show):

- N1 (T6, T7): `NotificationType` gets `QC_RECEIVE_DIFFERENCE` in its own migration (precedent
  `apps/api/prisma/migrations/20261216074707_qc_count_notification_type/migration.sql`). The second migration adds
  `qc_incoming_items.receive_reference_qty` with its CHECK, and `notifications.receipt_id` (TEXT, as
  `purchase_receipts.id`) with the composite FK `(receipt_id, po_id)` → `purchase_receipts(id, po_id)` `Restrict`, the
  unique `(account_id, receipt_id)`, and the index. It drops and adds `notifications_source_check` with three branches
  (data.md → Constraints). The name stays, so `apps/api/src/test/migration/qc-lot-count.migration.test.ts:187` keeps
  passing. `ResponseNotificationSchema` gets `receive_difference` as `.nullable().optional()` (L212: `apps/api` keeps
  type-checking before T12). Its `superRefine` requires it non-null for `QC_RECEIVE_DIFFERENCE` only, and keeps
  `count_difference` non-null for `QC_COUNT_DIFFERENCE` only; today it ties `count_difference` to "not a payment"
  (`packages/shared/src/me/notification/notification.schema.ts:52-56`). No caller breaks: the new fields are optional and
  `NotificationSource` (`apps/api/src/lib/notification.ts:8`) changes in T9. T7: `setup.ts` deletes the notification rows
  with `receipt_id` not null before `purchaseReceipt.deleteMany()` (`apps/api/src/test/setup.ts:57-65`).
- N2 (T10): `classifyOverReceipt` (`purchase.coverage.utils.ts:56-63`) returns `OVER_TOLERANCE` before it reads
  `hasReason` (`:61-62`). The new order is: reference ≤ 0 → `NO_REMAINING`; total above the reference and a row without
  a reason → `REASON_REQUIRED`; above 110% → `OVER_TOLERANCE` (needs the flag); else `OVER_WITH_REASON` or `WITHIN`. The
  receive loop (`incoming.receive.service.ts:226-235`) collects the PO items above 110% with a row without the flag and
  throws one 422 before the receipt number (`:238`). `ReceiveIncomingInput` (`:59-74`) and `ReceiveItemSchema`
  (`internal/incoming-receive.shared.ts:6-8`) take the field. `receiveItemsHash` (`:89-99`) adds it only when `true`; a
  test builds the hash of a request without the field as the code before T10 did and replays it. The Incoming item update
  (`:309-318`) also writes `receive_reference_qty`. Old assertions that change from 400 to 422 or to a save:
  `incoming.receive.test.ts:155-165`, `incoming.direct-receive.test.ts:350-358`; `:280-291` keeps the 400 for the missing
  reason and gets a new comment.
- N3 (T9, T11): `NotificationSource` (`apps/api/src/lib/notification.ts:8`) gets `{ receipt_id: string }`; its doc comment
  names the new unique key. One helper in `quantity-difference-notification.shared.ts` returns the required keys
  (`purchase:tracking:read`, the PO category read key) and the excluded accounts (actor, act-as person). Callers of
  `notifyCountDifference`: `incoming.count.service.ts:84` and `incoming-count-posting.shared.ts:372` (correction). T11
  computes the differences from the Incoming items and the request rows after the lots exist; absent items are the
  Incoming items without a request row and with reference > 0. T11 proves the rows; T12 proves their content.
- N4 (T12): `notificationSelect` (`notification.service.ts:35-53`) adds `receipt` with its receipt items (`po_item_id`,
  `qty`) and its single `qc_incomings` row: `tracking_shipment` (`slug`, `transport_method`, `reference`) and its items
  ordered as `internal/incoming-read.shared.ts:63-64` (`created_at`, `id`) with `receive_reference_qty`, `po_item_id`,
  names, and units. The difference uses `receive_reference_qty` only, never `sj_qty` or `allocated_qty`.
  `markNotificationRead` (`:102-109`) uses the same select.
- N5 (T13): the source matrix inserts each type with zero, one, and two sources; each invalid row is refused by
  `notifications_source_check`. The upgrade case migrates a disposable `_test` database to the migration before T6,
  inserts one payment and one count notification, applies the T6 migrations, and reads both rows back.
- N6 (T16): the web `receive` body type (`apps/web/src/features/qc/incoming/incoming.service.ts:51-57`) picks
  `confirm_over_tolerance`. `receiveProblems` (`incoming-forms.ts:110-128`) drops the 110% problem and keeps the reason
  problem. A new pure function lists the PO items above 110% of `receiveReferences` (`:84-85`) with `isAboveTolerance`.
  `buildReceiveItems` sets the flag on every row of a listed item after "Simpan". `RECEIVE_POST_REPLAY_CODES`
  (`use.incoming.ts:93-104`) adds `QC_RECEIVE_CONFIRMATION_REQUIRED`; the hook maps it to the dialog state, as
  `use.incoming-count.ts` does for the count. The item total text (`receive-item.tsx:113`, `:159-160`, T17) uses the
  reference with the label "dialokasikan" without a shipment.
- N7 (T18): `NotificationBell` (`notification-bell.tsx:18-22`) checks `purchase:tracking:read`. `detailOf`
  (`notification-list.tsx:17-26`) adds the shipment part, and the row lists every receive item on its own line
  ("dialokasikan" when `shipment_slug` is null). The mock `has` of `notification-bell.test.tsx:17-18` and
  `topbar.test.tsx:23-25`, `:44-51` checks the key it gets.
- N8 (environment): this worktree has no `apps/api/.env` or `.env.test`. Before T6, run
  `.agents/skills/orchestrator/references/worktree-env.md` in this worktree only: own development and `_test` databases,
  own `REDIS_DB`, and `env DATABASE_URL=… bunx prisma migrate deploy` for both. T6 then applies its own migrations. Create
  each track worktree from the T6 SHA after T8, then run the same steps there before its first test: env files,
  `migrate deploy` on both databases (the T6 migrations included), and `bunx prisma generate`. Never `test:setup`
  (L091). `feature-execute` §2 records the values in `Environment per track`.
- N9 (T7, T29): the reset order. `ARC` commits T7 on `feature/qc-receiving-quantity` and sends the T8 hand-off. `BE`
  creates its worktree at the T6 SHA and writes the reset case there. It runs red: the Restrict FK refuses
  `purchaseReceipt.deleteMany()` (`apps/api/src/test/setup.ts:57-65`). `BE` then merges the T7 SHA into
  `feature/qc-receiving-quantity-be`, reruns the case green, and commits T29. Every `be` test that writes a receipt notification (T9, T11, T12) runs after T29.
- N10 (T11): the route tests extend `incoming.routes.test.ts:124-132`, which checks the retry status and the receipt count
  only. AC12 adds the response `replayed` flag and the receipt slug of both answers. AB1 sends two identical requests
  with `Promise.all`. Both cases count the receipts, the stock postings, and the receive notifications per recipient.
- N11 (T30, T22): `docs/team.md` → Path ownership lets `ARC` change only the status cells of a module `README.md` or
  `ui.md`. The requirement text in `docs/modules/notification/README.md:16`, `docs/modules/notification/ui.md:15`,
  `:21`, `:37`, `:69`, and the lot-inspection `ui.md` rows of the design delta is `SA` content (T30).

## Ownership

| Track | Owner | Worktree / branch | May write | Must not write |
|---|---|---|---|---|
| contract | ARC (Kujangga), this session | `feature/qc-receiving-quantity` (this worktree) | `apps/api/prisma/schema.prisma`, `apps/api/prisma/migrations/`, `packages/shared/src/me/notification/`, `packages/shared/src/qc/incoming/incoming.schema*.ts`, `packages/shared/src/enums.ts`; T7: `apps/api/src/test/setup.ts`. `ARC` keeps these after the lock | `apps/web/`, `apps/api/src/modules/`, `apps/api/src/lib/` |
| be | BE (Kujangga), this session | `feature/qc-receiving-quantity-be` (own worktree from the T6 SHA; merges the T7 SHA in T29) | `apps/api/src/test/setup.reset.test.ts`, `apps/api/src/lib/notification.ts`, `apps/api/src/modules/application/qc/incoming/`, `apps/api/src/modules/application/purchase/internal/purchase.coverage.utils.ts`, `apps/api/src/modules/application/me/notification/`, `apps/api/src/test/lib/notification.test.ts`, `apps/api/src/test/qc/`, `apps/api/src/test/me/notification/`, `apps/api/src/test/purchase/po/payment/payment.notification.test.ts`, `apps/api/src/test/migration/notifications.migration.test.ts`, `docs/reviews/` (its records) | `apps/web/`, `packages/`, `apps/api/prisma/`, `apps/api/src/test/setup.ts`, `docs/prd/README.md` |
| fe | FE (Kujangga), this session | `feature/qc-receiving-quantity-fe` (own worktree from the T6 SHA) | `apps/web/src/features/qc/incoming/`, `apps/web/src/features/me/notification/`, `apps/web/src/test/qc/incoming/`, `apps/web/src/test/me/notification/`, `apps/web/src/test/layout/topbar.test.tsx`, `docs/reviews/` (its records); CODE fe r1 (F6, F8): `apps/web/src/components/ui/dialog/dialog.confirm.tsx` (additive `success` variant), `apps/web/src/lib/utils/index.ts` (`formatQuantityWithUnit`), `apps/web/src/features/qc/qc-format.ts`; lessons in `docs/lessons/` | `apps/api/`, `packages/`, `docs/prd/README.md` |
| docs (SA) | SA (Kujangga), this session | `feature/qc-receiving-quantity`, after T21 | T30: `docs/modules/notification/README.md`, `docs/modules/notification/ui.md`, `docs/modules/qc/lot-inspection/ui.md`, BR29 of `docs/modules/qc/final-decision/README.md` (CODE fe r2 F7: the box count comes from the reference), the plan's ledger | `apps/`, `packages/`, `docs/modules/**/api.md`, `docs/modules/**/data.md`, `docs/modules/**/flow.md` |
| docs (ARC) | ARC (Kujangga), this session | `feature/qc-receiving-quantity`, after the tracks and T32 | `docs/modules/qc/receive-quantity-difference/` (README and `ui.md`: status cells only), `docs/modules/qc/lot-inspection/api.md`, status cells of `docs/modules/qc/lot-inspection/README.md`, `docs/modules/notification/api.md`, `docs/modules/notification/data.md`, `docs/prd/README.md`, Postman collection, the plan's ledger | `apps/*/src/`, `packages/`, requirement text in a module README or `ui.md` |
| qa | QA (Kujangga), this session | `feature/qc-receiving-quantity`, after the records commit | `docs/qa/2026-12-21-qc-receive-quantity-difference.md`, its review records in `docs/reviews/`, the plan's ledger | `apps/`, `packages/`, `docs/modules/` |

## Execution Context

- Execution mode: `1` (Full execution; user 2026-12-21, start bundle)
- Transport: `inline`
- Orchestrator: `none`
- Doc author: `claude:claude-opus-5-5`
- Doc reviewer: `codex:gpt-6.3-astra` (effort `high`), DESIGN review (closed `APPROVED`), then PLAN review (Full)
- Main executor (contract, or the only track; solo: may also run `be`): `claude:claude-opus-5-5` (this session; user 2026-12-21)
- Parallel executors (one per other track; team mode: `be` apart from the `ARC` contract executor): `be = claude:claude-opus-5-5 (this session); fe = claude:claude-opus-5-5 (this session)` (user 2026-12-21)
- Code reviewer: `codex:gpt-6.3-astra` (effort `high`), per track (T14, T19), then the CODE branch review (T24)
- Review cap: `3` per stage (user 2026-12-21; flow §7 allows at most 5 on Full)
- Finish: `stop before push`
- Track PR mode: `local merges` (user 2026-12-21: "buat satu pr aja"). `ARC` merges `-be` and `-fe` locally into `feature/qc-receiving-quantity` (T21); no track push. The only PR is `feature/qc-receiving-quantity` → `main`, at finish on the go-ahead. The codex track CODE reviews (T14, T19) replace the peer track PR review: one holder holds every position
- GitHub tracking: `no`
- Team mode: `team`
- Positions: `SA=Kujangga; ARC=Kujangga; BE=Kujangga; FE=Kujangga; QA=Kujangga`
- QA report: `docs/qa/2026-12-21-qc-receive-quantity-difference.md` (black box AC1–AC28, white box BR1–BR9)
- Contract SHA: `8e0293eb9` (T6; = the hand-off SHA). Contract revision: `644fd45f5` (ARC, additive `QCReceiveConfirmationDetailsSchema` and its DTO for CODE fe r1 F3), merged into the fe branch at `efe068527`; no be change
- Fork SHA (track worktrees start here): `8e0293eb9` (the T6 SHA, = the contract SHA)
- Base commit: `daf82e39c` (approval commit; branch fork from `main` at `ed062d6ff`)
- Environment per track (development database, test database, `REDIS_DB` index, API port, Vite port): contract and docs (this worktree): `flamboyan_qcrd`, `flamboyan_qcrd_test`, `REDIS_DB` 5 (dev) and 6 (test), API 3040, Vite 3001; be and fe: `PENDING` until their worktrees exist (N8)

## Ledger

Format and writer: `docs/ai-development-flow.md` §7.

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| self-review SA | – | claude:claude-opus-5-5 | `5d059499d` → `e58675195` | – | 0 | Copied from the SA hand-off note: every BR has an AC; BR2, BR3, BR4, BR5 have negative cases (AC2, AC4, AC8, AC9); AC5 is the 110% boundary; every `ui.md` element names its source; one ASSUMPTION |
| review DESIGN r1–r4 | – | codex:gpt-6.3-astra | `7193b071f` → `4da7687f7` | `codex exec -s read-only` | 0 | `APPROVED` at `4da7687f7`; records `docs/reviews/2026-12-21-qc-receive-quantity-difference-design-r1.md` to `-r4.md`; lessons L598, L599, L600 |
| review PLAN r1 | – | codex:gpt-6.3-astra | `7b588aba7` | `codex exec -s read-only` | 0 | `REVISE`, 16 findings, all accepted; record `docs/reviews/2026-12-21-qc-receive-quantity-difference-plan-r1.md` |
| review PLAN r2 | – | codex:gpt-6.3-astra | `24d524a4a` | `codex exec -s read-only` | 0 | `REVISE`, 8 findings, all accepted; record `docs/reviews/2026-12-21-qc-receive-quantity-difference-plan-r2.md`; lesson L601 |
| self-review SA | – | claude:claude-opus-5-5 | `24d524a4a` → PLAN r2 fix commit | – | 0 | PLAN r2 F6: `docs/modules/notification/ui.md:21` gets the BR9 planned marker, as lines 15, 37, and 69 have it (L485); no rule changes |
| review PLAN r3 | – | codex:gpt-6.3-astra | `04feb7853` | `codex exec -s read-only` | 0 | `REVISE`, 3 findings (1 medium, 2 low), all accepted; record `docs/reviews/2026-12-21-qc-receive-quantity-difference-plan-r3.md` |
| review PLAN r4 (fix-only) | – | codex:gpt-6.3-astra | `8468c6ef6` | `codex exec -s read-only` | 0 | `APPROVED`, 0 findings; record `docs/reviews/2026-12-21-qc-receive-quantity-difference-plan-r4.md` |
| self-review ARC | – | claude:claude-opus-5-5 | `7b588aba7` → plan commit | `bun run check:workflow`; plan-checks greps (L115, L148, L167, L174, L120) | 0 | Every task has Owner, skill, rules, Verification; groups end with self-review and hand-off; BR1–BR9, AC1–AC28, AB1–AB5 map to T9–T13, T29, and T16–T18, then T25–T26 (AC13 and the AC12 and AB1 route tests in T11 since PLAN r2); L148: `notifications_source_check` keeps its name, `notifications-index-plans.test.ts` uses `toContain`; L174: old 110% assertions in T10 (`incoming.receive.test.ts:155-165`, `incoming.direct-receive.test.ts:350-358`), T16 (`incoming-forms.test.ts:120`), T17 (`incoming-receive-dialog.test.tsx:513`); L115: web narrowings in T18; L167: the QC receive is the only caller of `classifyOverReceipt`; count callers `incoming.count.service.ts:84`, `incoming-count-posting.shared.ts:372` |
| approval | T5 | claude:claude-opus-5-5 | `634b84eaf` → approval commit | – | 0 | User approved design and plan in the start bundle 2026-12-21: mode 1, every executor this session, Track PR mode `local merges`, the BR1, BR3, BR4, BR7, BR9, AC16–AC28 refinements and the ASSUMPTION |
| baseline | contract | claude:claude-opus-5-5 | `daf82e39c` | `packages/shared gate`; `apps/api build`; `NODE_OPTIONS=--max-old-space-size=8192 apps/api gate`; `apps/web typecheck`; `check:parity` | 0 | All green. The first web typecheck aborted on the default heap (SIGABRT); rerun with `NODE_OPTIONS=--max-old-space-size=8192` passed (L067, no new lesson) |
| task | T6 | claude:claude-opus-5-5 | `daf82e39c` → `8e0293eb9` | migrations via `migrate diff` (L085; 4 unrelated raw-index DROPs removed, L014); `migrate deploy` + `migrate status` dev and test; `prisma generate`; `bun test packages/shared/src/me/notification packages/shared/src/qc/incoming` (RED 4 fail → GREEN 240 pass); `packages/shared gate`; `check-parity --strict`; `turbo typecheck api+web`; `test:migration` | 0 (test:migration 1) | All green except `test:migration` 675 pass / 1 fail: `shipment-arrival.migration.test.ts:264` expects 23001 and local PostgreSQL 14.19 reports 23503 on an untouched constraint. Pre-existing, environment only (L358; CI runs postgres 16). No lesson |
| task | T7 | claude:claude-opus-5-5 | `8e0293eb9` → T7 commit | `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api typecheck` | 0 | `setup.ts` deletes the receipt notifications before `purchaseReceipt.deleteMany()`. The reset proof is T29 (N9). The first typecheck aborted on the default heap (L067) |
