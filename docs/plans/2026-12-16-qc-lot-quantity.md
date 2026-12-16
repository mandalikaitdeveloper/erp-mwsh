# Plan: qc-lot-quantity

Date: 2026-12-16 · Branch: `feature/qc-lot-inspection` (flow §2.0) · Tier: Full
Modules: [qc/lot-inspection](../modules/qc/lot-inspection/README.md) (quantity slice; changes `qc/incoming`, `purchase/tracking`, `notification`)
Sister plan: [qc-lot-quality-release](2026-12-16-qc-lot-quality-release.md) (quality slice and S3, second device)

## Change brief

- QC counts each lot from its boxes: baris isi, opened boxes, findings, or weights for `KG` (BR1–BR21, [ui.md](../modules/qc/lot-inspection/ui.md) → Hitung Kuantitas dialog).
- A surplus is always recorded; above the PO remainder it needs a typed reason (BR22–BR25). `Terima Fisik` compares with its own shipment (BR26).
- Purchasing sees a surplus, a shortage, and the result per shipment, and gets a bell row (BR27–BR34, [data.md](../modules/qc/lot-inspection/data.md) → Purchasing quantities).
- After the last count, "Keputusan Kualitas" opens (BR35). In this slice it is the dialog of today.
- This slice goes to `main` alone and first (README A9). The stock target of a count stays the destination warehouse, until the sister plan changes it.
- This plan also prepares the split over two devices: T9, T10, T21, and T22 change no behavior of a screen or an endpoint. They give each device its own files.
- Non-goals: BR36–BR42, BR44–BR57, Gudang QC, and `Penyerahan` (sister plan).

## Two devices

| Phase | First device, this plan | Second device, sister plan |
|---|---|---|
| 1 | T39, T4, T5, T7, T8, T40, T9, T10, T20–T22. The commit after T10 and T22 is the Fork SHA | waits |
| 2 | Creates `feature/qc-lot-quality` after the Fork SHA and pushes both branches (approved by the user, 2026-12-16) | waits |
| 3 | T11–T19, T23–T38, then the PR into `main` | clones or fetches, runs the contract tasks of its plan first, then the tasks before the merge point |
| 4 | after the merge: back-merge PR from `main` into `staging` | merges `origin/main`, then the rest of its plan, then its PR |

After the Fork SHA, no file has a writer on both devices. `## Ownership` names the files of this device, and N8 names the files that nobody changes until the merge.

## Per position

Hand-off order: SA → ARC → BE / FE → ARC (records) → QA (`docs/team.md` → Hand-offs). One holder holds every position (Kujangga). All
tracks run inline on one branch, so a track hand-off is a commit and not a PR.

| Position | Holder | Tasks | Done when | Hand-off to |
|---|---|---|---|---|
| SA | Kujangga | T1–T3 | Ready stop 2026-12-16; SA self-review in the ledger | ARC (Kujangga) |
| ARC | Kujangga | T4–T7, T39, T32–T34 | Start bundle approved, `self-review ARC` row, contract SHA with the `packages/shared` gate green and type errors only in the N2 callers. Records: module docs, PRD row `qa`, Postman; contract cleanup T32 | BE, FE (Kujangga); after T34: QA (Kujangga) |
| BE | Kujangga | T8–T19, T40 | `be` tasks in the ledger, affected tests and API type check green, security self-review | ARC (Kujangga) for records |
| FE | Kujangga | T20–T31 | `fe` tasks in the ledger, affected tests and web type check green, security self-review | ARC (Kujangga) for records |
| QA | Kujangga | T35–T38 | CODE branch review `APPROVED`, QA report PASS, no open high or medium finding, sign-off | User (end stop) |

The full gate (`backend-verify`, `frontend-verify`) runs once on the final commit in `branch-finish` §2 (flow §1 principle 8). It is not a task.

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Rules | Verification | Depends |
|---|---|---|---|---|---|---|---|---|
| T1 | docs | SA | discovery | `docs/modules/qc/lot-inspection/README.md`, `ui.md` (Screen flow, Elements, Permission matrix) | `feature-discovery`, `module-documentation` | – | Ready stop recorded 2026-12-16; DESIGN review APPROVED in round 6 (5fcbc24dc) | – |
| T2 | docs | SA | self-review | – | `feature-discovery` | – | Ledger row `self-review SA` | T1 |
| T3 | docs | SA | hand-off | – | none (hand-off) | – | README `## Ready`; next ARC (Kujangga). SA stops | T2 |
| T4 | contract | ARC | migration, shared contract | `apps/api/prisma/schema.prisma`, `apps/api/prisma/migrations/<ts>_qc_count_notification_type/migration.sql`, `apps/api/prisma/migrations/<ts>_qc_lot_count/migration.sql`, `apps/api/src/test/migration/qc-lot-count.migration.test.ts`, `apps/api/src/test/migration/{notifications.migration,qc-counts-reason-check.migration,qc-incoming.migration,purchase-database-contract}.test.ts` (constraint lists), `apps/api/src/test/setup.ts` (N11), `packages/shared/src/enums.ts`, `packages/shared/src/qc/incoming/{incoming-count.schema,incoming-count.schema.test}.ts`, `packages/shared/src/qc/incoming/{incoming.schema,incoming.schema.test}.ts`, `packages/shared/src/purchase/tracking/{tracking.schema,tracking.schema.test}.ts`, `packages/shared/src/me/notification/{notification.schema,notification.schema.test}.ts` | `backend-database`, `backend-endpoint` | D01, D07, D11, D13, H01, H06, H07, S10, S13 | One contract-lock commit (L111), see N1 and N2. `bunx prisma migrate dev --create-only` twice, then the CHECKs and the trigger by hand, then the SQL review (no unintended `DROP`). From `apps/api`: `env DATABASE_URL=<dev db> bunx prisma migrate deploy`; the same with `migrate status`; `bunx prisma generate`; `env DATABASE_URL=<test db> bunx prisma migrate deploy`; `bun run test:migration` (new file fails first: I1–I4, I10, I11, and the old rows of data.md); `bun run test src/test/setup.reset.test.ts src/test/qc/reset-database.test.ts` green. `cd packages/shared && bun test src/qc/incoming src/purchase/tracking src/me/notification` (fails first: AC3, AC5, typed or computed values refused, two lots refused, 21 baris isi refused); `bun run --cwd packages/shared gate`; `bun run check:parity`; `bunx turbo run typecheck --filter=@erp/api --filter=@erp/web` (errors only in the N2 callers, L247) | T6 |
| T5 | contract | ARC | shared calculation | `packages/shared/src/qc/incoming/{count-calculation,count-calculation.test}.ts` | `backend-module`, `backend-testing` | A09, D07, S10, S12, T13 | Pure functions of data.md → Calculation rules for the count, with `packages/shared/src/lib/decimal.ts` and no float. `cd packages/shared && bun test src/qc/incoming/count-calculation.test.ts` (fails first): AC1, AC2, AC4, AC6, AC7, AC8, AC10, AC18–AC22, AC57, the nine steps of T under BR17 in the README with both rounding rules, the automatic note with one and with two baris isi (AC13), 110% (AC26), and the PO remainder (AC58). `bun run --cwd packages/shared gate` | T4 |
| T39 | contract | ARC | docs | `docs/DESIGN.md`, `docs/design.rules.json`, `.agents/skills/frontend-design/references/object-and-form.md` (the same sentence, `DESIGN.md` → Change Process 4) | `frontend-design` | DS-F04, DS-O05 | Rule DS-O05 gets the exception of `ui.md` → D5 in both files: a QC dialog with line items warns before it drops unsaved entries. Its row in Known Deviations names the QC dialogs. `bun run --cwd apps/web check:arch`; `bun run check:workflow` | T6 |
| T6 | contract | ARC | self-review | – | `feature-plan` | – | Ledger row `self-review ARC` before the start bundle: plan checklist, every endpoint in api.md has a consumer | T3 |
| T7 | contract | ARC | hand-off | – | none (hand-off) | – | Contract SHA in `Execution Context`, the N2 errors in the ledger; next BE and FE (Kujangga) | T4, T5, T39 |
| T8 | be | BE | service | `apps/api/src/modules/application/me/notification/notification.service.ts`, `apps/api/src/test/me/notification/notification.routes.test.ts`, `apps/api/src/test/setup.reset.test.ts`, `apps/api/src/test/qc/qc.fixture.ts`, `apps/api/src/test/purchase/tracking/tracking.fixture.ts` (N11) | `backend-endpoint`, `backend-testing` | H04, H06, D09, S05 | First fix of the N2 caller. A row of a count answers `payment: null` and its count difference (transport, shipment, item, unit, difference) with one query per page (AC39, AB7). The global reset and `cleanupQcRows` each empty a stored count with baris isi, a baris temuan, and a notification (N11). `bun run --cwd apps/api test src/test/me/notification/ src/test/setup.reset.test.ts src/test/qc/sampling-standard/sampling-standard.reset.test.ts` (new cases fail first); `bun run --cwd apps/api typecheck` green | T7 |
| T40 | be | BE | tests | new `apps/api/src/test/golden/{lot-count.json,lot-count.golden.test.ts}`, `apps/api/src/test/arch/golden-fixtures.arch.test.ts` (the exact file list at `:262`) | `backend-testing` | T01, T13 | The table C1–C26 under `## Golden cases`, typed as literals. `rules_doc` is the README of lot-inspection, and each case holds the approver, the date, and the reason. `bun run --cwd apps/api test src/test/golden src/test/arch/golden-fixtures.arch.test.ts` (the list fails first); after the commit `bun run check:golden`; `bun run --cwd apps/api typecheck` | T8 |
| T9 | be | BE | service | `apps/api/src/modules/application/qc/incoming/incoming.service.ts`, new `incoming.receive.service.ts`, `incoming.count.service.ts`, `incoming.decision.service.ts`, `incoming.decision.route.ts`, `incoming.decision.controller.ts`, `incoming.{route,controller}.ts`, `internal/{incoming-read,incoming-lock,incoming-count-view,incoming-decision-view,incoming-count-posting,incoming-receive-correction,incoming-decision-correction}.shared.ts`, `apps/api/src/modules/application/qc/internal/qc.shared.ts` (type `QCActor` only, N7) | `backend-module` | A01, A03, A04, A05, G10, G11 | No behavior change, see N3. Same tests, no test edited in this commit: `bun run --cwd apps/api test src/test/qc/ src/test/purchase/ src/test/forecast/rm/`; `bun run --cwd apps/api check`; `bun run --cwd apps/api typecheck`; `bun run --cwd apps/web typecheck` | T8 |
| T10 | be | BE | tests | new `apps/api/src/test/qc/incoming/{incoming.count-body.fixture,incoming.decision-body.fixture}.ts`, new `incoming.count.routes.test.ts`, `incoming.decision.routes.test.ts`, the N4 files | `backend-testing` | T01, T05, T06 | No behavior change, see N4. The number of passing tests before and after is equal, or higher where one case was split. Same test command as T9; `bun run --cwd apps/api typecheck`; `rg -n -e "matches_sj" -e "good_qty:" apps/api/src/test/qc apps/api/src/test/purchase` shows request bodies only in the two helpers and in the count or decision test files | T9, T40 |
| T11 | be | BE | service | `apps/api/src/modules/application/purchase/internal/{purchase.coverage.shared,purchase.coverage.utils}.ts`, `apps/api/src/modules/application/purchase/tracking/{tracking.service,tracking.shared}.ts` (shippable quantity only), `apps/api/src/modules/application/qc/incoming/internal/incoming-arrival.shared.ts` (`assertArrivalRoom`), `apps/api/src/test/purchase/tracking/{tracking.shippable,tracking.quantities,tracking.write}.test.ts`, `apps/api/src/test/qc/incoming/incoming.shipment-sync.test.ts` | `backend-database`, `backend-testing` | D04, D09, D14, S12 | `count_surplus_qty` and the shipment room (BR27, N5). AC30: 7.200 saved, 7.201 refused with the limit in the message; Open 0 gives 0 (A4); the edit of a shipment; the batch limit; the remainder cancel keeps its limit. `bun run --cwd apps/api test src/test/purchase/ src/test/qc/incoming/incoming.shipment-sync.test.ts` (new cases fail first); `bun run --cwd apps/api typecheck` | T10 |
| T12 | be | BE | endpoint | `apps/api/src/modules/application/qc/incoming/{incoming.count.service,incoming.route,incoming.controller,incoming.schema}.ts`, `internal/incoming-count-posting.shared.ts`, `apps/api/src/test/qc/incoming/{incoming.count-body.fixture,incoming.count,incoming.count.routes,incoming.count-over-receipt-rows,incoming.coverage}.test.ts`, `incoming.coverage.fixture.ts`, new `incoming.count-lines.test.ts` | `backend-endpoint`, `backend-database`, `backend-testing` | A01, D03, D12, D13, D14, S10, S11, S12, T07, T08, T11 | The count save with lines (N5, N6). AC1, AC2, AC4, AC6, AC9, AC11, AC12, AC13, AC20, AC23, AC24, AC25, AC27, AC57, AC58; AB1 (422 per computed field), AB2, AB3 (replay and parallel), AB4 (parallel Udara and Laut with a held lock), AB6; a weight in a `PCS` lot and a finding in a `KG` lot (BR16); an FG destination with a fraction; 401, 403, 413, stale version. `bun run --cwd apps/api test src/test/qc/incoming/` (new cases fail first); `bun run --cwd apps/api typecheck` | T11 |
| T13 | be | BE | endpoint | `apps/api/src/modules/application/qc/incoming/{incoming.count.service,incoming.route}.ts`, `internal/incoming-count-posting.shared.ts`, `apps/api/src/test/qc/incoming/{incoming.count-correction,incoming.count-correction.coverage}.test.ts` | `backend-endpoint`, `backend-testing` | D03, D14, S11, S13, T07 | Koreksi Hitung with the box entry: AC15, AB8 (stock opname message, stock 0 or above), the reversal of a lower count without a PO remainder (BR22), replay, a refused replacement rolls the reversal back. `bun run --cwd apps/api test src/test/qc/incoming/incoming.count-correction.test.ts src/test/qc/incoming/incoming.count-correction.coverage.test.ts` (new cases fail first); `bun run --cwd apps/api typecheck` | T12 |
| T14 | be | BE | endpoint | `apps/api/src/modules/application/qc/incoming/internal/incoming-count-view.shared.ts`, `apps/api/src/test/qc/incoming/incoming.count-lines.test.ts`, `incoming.service.test.ts` | `backend-endpoint`, `backend-testing` | D09, H04, H05 | The Incoming detail: lines with T, opened boxes, minimum, note, both reasons, and the PO remainder per lot (AC13, AC14, AC25). A count from before the release answers its quantity and no lines (AC48, BR43). `ResponseQCIncomingSchema.safeParse` on a real answer. `bun run --cwd apps/api test src/test/qc/incoming/` (new cases fail first); `bun run --cwd apps/api typecheck` | T13 |
| T15 | be | BE | service | `apps/api/src/lib/notification.ts`, `apps/api/src/modules/application/purchase/po/payment-term/payment-term.service.ts` (caller), `apps/api/src/modules/application/qc/incoming/incoming.count.service.ts`, `internal/incoming-count-posting.shared.ts`, `apps/api/src/test/purchase/po/payment/payment.notification.test.ts`, new `apps/api/src/test/qc/incoming/incoming.count-notification.test.ts` | `backend-module`, `backend-database`, `backend-testing` | A08, D03, D09, D13, S05, S11 | One row per recipient in the count transaction (N7). AC39 and its replay, AC40 (Selisih 0; an account without the category key; the actor; a suspended account). In an act-as session neither the account nor the person behind it gets a row (N7), AB3, a correction with the same and with another Selisih (A3), a rollback leaves no row. `bun run --cwd apps/api test src/test/qc/incoming/incoming.count-notification.test.ts src/test/purchase/po/payment/ src/test/me/notification/` (fails first); `bun run --cwd apps/api typecheck` | T13 |
| T16 | be | BE | endpoint | `apps/api/src/modules/application/qc/incoming/{incoming.receive.service,incoming.controller}.ts`, `internal/incoming-receive.shared.ts`, `apps/api/src/test/qc/incoming/{incoming.receive,incoming.direct-receive}.test.ts` | `backend-endpoint`, `backend-testing` | D12, D14, S11, S12, H06 | `Terima Fisik` against its own shipment: AC28, AC29 (7.300, 7.920, 7.921), AC55 (PO status `RECEIVED`), an incoming without a shipment uses its allocated quantity, a cancelled PO stays refused. `bun run --cwd apps/api test src/test/qc/incoming/` (new cases fail first); `bun run --cwd apps/api typecheck` | T12 |
| T17 | be | BE | endpoint | `apps/api/src/modules/application/purchase/tracking/{tracking.service,tracking.shared,tracking.controller}.ts`, new `internal/tracking-quantity-flag.shared.ts`, `apps/api/src/test/purchase/tracking/{tracking.read,tracking.read.snapshot,tracking.deliveries}.test.ts`, new `tracking.quantity-flag.test.ts` | `backend-endpoint`, `backend-database`, `backend-testing` | D04, D09, H04, S05 | The flags and the shipment result (BR28–BR33): AC31, AC32, AC33, AC34, AC35, AC36, AC37, AC38, AC55 (flag), AB7; a list page uses a fixed number of queries (T09 by hand, in the ledger). `bun run --cwd apps/api test src/test/purchase/tracking/` (new cases fail first); `bun run --cwd apps/api typecheck`; `bun run --cwd apps/web typecheck` | T14, T16 |
| T18 | be | BE | self-review | – | `backend-security-review` | – | Affected tests and `bun run --cwd apps/api typecheck` green; every BR of this plan has its test; `docs/reviews/<date>-qc-lot-quantity-be-security.md`; ledger row `self-review BE`. No full gate here | T15, T17 |
| T19 | be | BE | hand-off | – | none (hand-off) | – | CODE track review `APPROVED`; next ARC (Kujangga) for records. BE stops | T18 |
| T20 | fe | FE | ui | `apps/web/src/features/me/notification/components/notification-list.tsx`, `notification-bell.tsx` (only when the row needs it), `apps/web/src/test/me/notification/{notification-bell.test,notification-bell.badge.test}.tsx` | `frontend-ui`, `frontend-testing` | FT03, FU05, FU08, FD05, DS-W01 | First fix of the N2 caller. A count row shows "Selisih hitung QC", the PO, the transport, the item with +60 or −30, and no amount. A click marks it read and opens `/purchase/delivery/$poSlug` (AC39). A payment row stays as today. `bun run --cwd apps/web test:ui src/test/me/notification` (new cases fail first); `bun run --cwd apps/web typecheck` green | T7 |
| T21 | fe | FE | ui | `apps/web/src/features/qc/incoming/{incoming-forms,incoming.service,use.incoming}.ts`, new `incoming-count-forms.ts`, `incoming-decision-forms.ts`, `incoming-count.service.ts`, `incoming-decision.service.ts`, `use.incoming-count.ts`, `use.incoming-decide.ts`, `components/{incoming-detail,incoming-lots}.tsx`, new `components/{incoming-lot-quantities,incoming-lot-status,incoming-count-history,incoming-decision-history,incoming-count-actions,incoming-decision-actions}.tsx`, the matching tests in `apps/web/src/test/qc/incoming/` (imports only, split by count and decision), `apps/web/src/test/qc/qc.fixtures.ts` | `frontend-api-client`, `frontend-ui`, `frontend-testing` | FA02, FA04, FA08, FA09, FQ05 | No behavior change, see N3. The assertions stay as they are: `bun run --cwd apps/web test:logic src/test/qc`; `bun run --cwd apps/web test:ui src/test/qc`; `bun run --cwd apps/web check:conventions`; `bun run --cwd apps/web typecheck` | T20 |
| T22 | fe | FE | form, ui | new `apps/web/src/features/qc/incoming/{use.lot-dialog-guard,use.lot-command-recovery,qc-number}.ts`, new `components/{lot-dialog-frame,lot-discard-dialog}.tsx`, `apps/web/src/test/qc/incoming/{qc-number.test.ts,use.lot-dialog-guard.test.tsx,use.lot-command-recovery.test.tsx,lot-dialog-frame.test.tsx}` | `frontend-forms`, `frontend-design`, `frontend-ui`, `frontend-testing` | FS10, FS12, FQ08, FU05, DS-B01, DS-F04, DS-M07, DS-O04, DS-O05, DS-W04 | The parts that the count and the decision share (N9): lot select, fixed footer, "Buang perubahan?", the attempt that the page owns (L472), and the number format of `ui.md` → Forms (`1.2` refused, `1.200`, `24,75`). `bun run --cwd apps/web test:logic src/test/qc/incoming`; `bun run --cwd apps/web test:ui src/test/qc/incoming/lot-dialog-frame.test.tsx` (fail first); `bun run --cwd apps/web typecheck` | T21, T39 |
| T23 | fe | FE | api-client | `apps/web/src/features/qc/incoming/{incoming-count.service,use.incoming-count,incoming-count-forms}.ts`, new `incoming-count-form.schema.ts`, `apps/web/src/test/qc/incoming/{incoming-count.service.test.ts,incoming-count-forms.test.ts,use.incoming-count.test.tsx}` | `frontend-api-client`, `frontend-forms`, `frontend-testing` | FA02, FD01, FF02, FF04, FF06, FQ07, FQ08, FS09, FS10, FS12, FT09 | The count and the correction send the box entry, one lot, one key per attempt. The confirmation of BR25 repeats the same key only when the body is unchanged (N6). `details` map to the line. `bun run --cwd apps/web test:logic src/test/qc/incoming` (fails first); `bun run --cwd apps/web typecheck` | T22 |
| T24 | fe | FE | form | `apps/web/src/features/qc/incoming/components/incoming-count-dialog.tsx`, new `components/{count-box-lines,count-findings,count-weights,count-breakdown,count-confirm-dialog}.tsx`, `apps/web/src/test/qc/incoming/incoming-count-dialog.test.tsx`, new `incoming-count-weights.test.tsx` | `frontend-forms`, `frontend-ui`, `frontend-testing` | FA08, FA10, FD09, FF01, FF06, FU05, DS-F04, DS-M01, DS-M07, DS-O01, DS-O04, DS-W01 | `ui.md` → Hitung Kuantitas dialog, States, and Uncertain save. Rendered values: AC1, AC2 (3.998 and −2), AC3, AC4 with AC8 (8.999), AC5 (the error at the baris temuan), AC6, AC7, AC10, AC11, AC16, AC17, AC19–AC22, AC23 (saved with the typed reason), AC24–AC26, AC57 (counted 10), AC58 (the reason field), the missing SJ quantity (BR11), and the select "Jenis box" (A11). `bun run --cwd apps/web test:ui src/test/qc/incoming/incoming-count-dialog.test.tsx src/test/qc/incoming/incoming-count-weights.test.tsx` (fail first); `bun run --cwd apps/web typecheck` | T23 |
| T25 | fe | FE | form | `apps/web/src/features/qc/incoming/components/incoming-count-correction-dialog.tsx`, new `apps/web/src/test/qc/incoming/incoming-count-correction-dialog.test.tsx` | `frontend-forms`, `frontend-testing` | FF01, FF06, FS12, DS-M07, DS-O05 | Koreksi Hitung: start values of the last count, an empty start for a count without lines, the required "Alasan Koreksi", the stock opname message (AC15, AB8). `bun run --cwd apps/web test:ui src/test/qc/incoming/incoming-count-correction-dialog.test.tsx` (fails first); `bun run --cwd apps/web typecheck` | T24 |
| T26 | fe | FE | ui | `apps/web/src/features/qc/incoming/components/{incoming-detail,incoming-lots,incoming-lot-quantities,incoming-count-history,incoming-count-actions}.tsx`, `apps/web/src/test/qc/incoming/{incoming-detail,incoming-lots}.test.tsx`, new `incoming-count-history.test.tsx` | `frontend-ui`, `frontend-auth`, `frontend-testing` | FQ04, FS01, FU03, DS-B01, DS-C08, DS-G03 | Lot table and Riwayat: AC1, AC6, AC11, AC13, AC14, AC21, AC22, AC48 (count without lines). AC41 in its three cases: the decision dialog opens for the counted lots, not without the decide key, and a refused decision keeps the count. `bun run --cwd apps/web test:ui src/test/qc/incoming` (new cases fail first); `bun run --cwd apps/web typecheck` | T25 |
| T27 | fe | FE | form | `apps/web/src/features/qc/incoming/components/incoming-receive-dialog.tsx`, `apps/web/src/features/qc/incoming/incoming-forms.ts`, `apps/web/src/test/qc/incoming/{incoming-receive-dialog.test.tsx,incoming-forms.test.ts}` | `frontend-forms`, `frontend-testing` | FF01, FF06, DS-O04 | The reason shows above the own shipment only; above 110% the field error "Paling banyak 7.920 Pcs (110% dari jumlah kiriman)" (AC28, AC29). `bun run --cwd apps/web test:logic src/test/qc/incoming/incoming-forms.test.ts`; `bun run --cwd apps/web test:ui src/test/qc/incoming/incoming-receive-dialog.test.tsx` (new cases fail first); `bun run --cwd apps/web typecheck` | T22 |
| T28 | fe | FE | ui | `apps/web/src/features/purchase/tracking/tracking.labels.ts`, `components/{tracking-item-card,tracking-delivery-list,tracking-history-list,tracking-shipment-card,tracking-shipment-items,tracking-shipment-sheet,tracking-shipment-form-body}.tsx`, new `components/tracking-quantity-flag.tsx`, `apps/web/src/test/purchase/tracking/{fixtures.ts,tracking-item-list.test.tsx,tracking-delivery-list.test.tsx,tracking-list.test.tsx,tracking-shipments-section.test.tsx,tracking-shipment-sheet.test.tsx,tracking-detail.test.tsx}` | `frontend-ui`, `frontend-testing` | FD08, FU03, FU07, FU09, DS-C08, DS-G02, DS-G03, DS-T02 | Flags as pills with text on the item card, in the column "Hasil QC", and under "Status PO", each also in its narrow card view (L533): AC31, AC32 (both texts), AC33 with and without its flag, AC34 (no flag, and −40 in the detail), AC35, AC36, AC55. The shipment table: AC37, AC38. The hint and the error of the shipment sheet: AC30. No reader of `EXCESS_SHIPPED` stays (`rg -n EXCESS_SHIPPED apps/web/src` prints nothing). `bun run --cwd apps/web test:ui src/test/purchase/tracking` (new cases fail first); `bun run --cwd apps/web test:logic src/test/purchase/tracking`; `bun run --cwd apps/web typecheck` | T22 |
| T29 | fe | FE | ui | the components of T20 and T24–T28 | `frontend-design`, `frontend-ui` | FU03, FU05, DS-L01, DS-L02 | visual: Incoming detail, count dialog (`PCS`, `KG`), Koreksi Hitung, Terima Fisik, PO Delivery detail and list, PO Tracking Riwayat, bell, each at 1440 px and 390 px, in the development app. The user says yes before a browser run (FQ06). Findings are fixed in this task | T26, T27, T28 |
| T30 | fe | FE | self-review | – | `frontend-security-review` | – | Affected tests and `bun run --cwd apps/web typecheck` green; each `Elements` row and permission matrix line of `ui.md` that belongs to this slice checked against its component (L230); `bun run check:parity --strict`; `docs/reviews/<date>-qc-lot-quantity-fe-security.md`; ledger row `self-review FE` | T29 |
| T31 | fe | FE | hand-off | – | none (hand-off) | – | CODE track review `APPROVED`; next ARC (Kujangga) for records. FE stops | T30 |
| T32 | contract | ARC | shared contract | `packages/shared/src/qc/incoming/{incoming.schema,incoming.schema.test}.ts` (count part only), `packages/shared/src/purchase/tracking/{tracking.schema,tracking.schema.test}.ts`, `packages/shared/src/me/notification/notification.schema.ts` | `backend-endpoint` | H01, H06 | After both tracks (L246): remove the old count item, its fields in the shared base request, and `EXCESS_SHIPPED`; make the response fields of this slice required. `bun run --cwd packages/shared gate`; `bunx turbo run typecheck --filter=@erp/api --filter=@erp/web` green | T19, T31 |
| T33 | docs | ARC | docs | `docs/modules/qc/lot-inspection/` (status of BR1–BR35 and BR43, their AC, api, data, flow, ui), `docs/modules/qc/{count-decision-ux,arrival-document}/README.md`, `docs/modules/purchase/tracking/README.md`, `docs/modules/notification/README.md` (replaced rules point here), `docs/modules/README.md`, `docs/prd/README.md` (quantity row), `docs/product-context.md` (terms of the count), `apps/api/docs/postman/erp-flamboyan.postman_collection.json` | `module-documentation` | – | Status `implemented` for this slice only; PRD row `qa`, `Next: QA`; `bun run --cwd apps/api postman:validate`; `bun run check:workflow`; committed before the CODE branch review | T32 |
| T34 | docs | ARC | hand-off | – | none (hand-off) | – | Records commit; next QA (Kujangga). ARC stops | T33 |
| T35 | qa | QA | black box | `docs/qa/<date>-qc-lot-inspection.md` → Black box | `frontend-testing`, `backend-testing` | – | One BB case per AC of the QA scope, with negative, boundary, and permission cases; evidence in `.design-board/qa/qc-lot-quantity/`; every row PASS | T34 |
| T36 | qa | QA | white box | same → White box, Security review | `backend-security-review`, `frontend-security-review`, `backend-code-review`, `frontend-code-review` | – | One WB row per BR of the QA scope with `path:line` and its test; both security files PASS; CODE branch review `APPROVED` | T34 |
| T37 | qa | QA | self-review | – | none (QA checklist: docs/qa/README.md) | – | Ledger row `self-review QA`; QA final review round `APPROVED` | T35, T36 |
| T38 | qa | QA | hand-off | same → Sign-off | none (hand-off) | – | QA sign-off, then `branch-finish` and the end stop. QA stops | T37 |

Notes:

- N1 (T4, lock 1). Present: `QCCount` has one quantity and one reason (`apps/api/prisma/schema.prisma:3396`), and `Notification.payment_id` is required
  (`schema.prisma:4097`). The first migration only adds `QC_COUNT_DIFFERENCE`, because the CHECK of I11 names it. The second one adds the three columns
  of `qc_counts`, the tables `qc_count_box_lines` and `qc_count_box_findings`, and the CHECKs I1–I4. It also adds the count link and the CHECK I11 of `notifications`. One trigger function
  refuses UPDATE and DELETE on the two tables (I10). Lock 2 of the sister plan adds its two tables to the same function. Both migrations only add or relax, so
  the old API can run while they are applied. No stop is needed in this slice.
- N2 (T4, additive contract). New file `incoming-count.schema.ts`: the box entry, the count request with exactly one lot, and the `COUNT` correction. The old count item stays until
  T32. New response fields are optional until T32. `payment` of a notification becomes nullable: a count row has none. This is the one exception to the
  additive rule (L212), because `payment_id` must be empty for a count row. Allowed type errors after the lock (flow §6.2 step 4):
  `apps/api/src/modules/application/me/notification/notification.service.ts:44` and its test (T8 fixes them),
  `apps/web/src/features/me/notification/components/notification-list.tsx:91` and its test (T20 fixes them). Any other error fails T4.
- N3 (T9, T21, the seam). Two tracks never share a file (flow §6.3), but today one file holds both parts:
  - `incoming.service.ts` (1966 lines) holds `receive` (943), `recordCounts` (1236), `postCounts` (1285), `correctCount` (1543), `correct` (1661), `correctDecision` (1703),
    and `recordDecisions` (1820). T9 moves them by part. `incoming.service.ts` keeps `list`, `detail`, `create`, `update`, `cancel`, and `correct`, and passes the moved functions on
    by name. About 35 test files import them from there, so no test changes in T9.
  - The corrections write in the transaction of `correct`. R003 refuses such a function in a `*.service.ts` file, so they stand in `internal/`, like the other helpers that take a `tx`:
    `incoming-receive-correction` (`correctReceive`), `incoming-count-posting` (`postCounts`, `correctCount`), and `incoming-decision-correction` (`correctDecision`).
  - The include (222–258) and `mapIncoming` (348–461) map counts and decisions in one function. T9 builds the lot from two include parts and two functions: one per part.
  - `/:slug/decisions` gets its own route and controller file, mounted by `incoming.route.ts`. The path, the guards, and the RPC type stay the same.
  - Web: `incoming-forms.ts` (281), `incoming.service.ts` (117), `use.incoming.ts` (229), `incoming-lots.tsx` (216), and `incoming-detail.tsx` (360) split the same way. The page keeps two mount
    points: `incoming-count-actions.tsx` and `incoming-decision-actions.tsx` hold the dialogs and the recovery of their part.
- N4 (T10). Files that send a count or decision body today:
  - Both: `apps/api/src/test/qc/qc-flow.fixture.ts`, `qc/incoming/incoming.{routes,body-limit,decision,direct-qc,direct-sampling,fg}.test.ts`.
  - Count: `qc/incoming/incoming.{count,count-correction,count-correction.coverage,count-over-receipt-rows,coverage}.test.ts`, `incoming.coverage.fixture.ts`.
  - Decision: `qc/incoming/incoming.{sampling-decision,sampling-decision.race}.test.ts`, `incoming.sampling-plan.fixture.ts`, `qc/issue/issue.service.test.ts`, `qc/qc.session-time-zone.test.ts`, `purchase/po/reject-followup.fixture.ts`.
  - After T10 each of them builds its body with a helper. `incoming.routes.test.ts` and `incoming.body-limit.test.ts` give their count and decision cases to the two new route test files. Each count
    assertion of a decision test file moves to a count test file. So T12 changes only `incoming.count-body.fixture.ts` for the other device, and the sister plan only
    `incoming.decision-body.fixture.ts` for this one.
- N5 (T11, T12). The lock order stays PO → Incoming → lot → warehouse → stock ([flow.md](../modules/qc/lot-inspection/flow.md) → Locks and replays). The coverage is read after the locks, and the own Selisih of the lot is taken
  out (BR24). Present: `loadSupplierCoverageForItems` is read at `incoming.service.ts:1342`, and `assertShippable` at `tracking.service.ts:1099`. Receipt missing of the old flow
  stays in the remainder (AC58).
- N6 (T12, T23). The check for 110% runs after all field checks and before the first write. The refused request stores no idempotency row, so "Simpan" can send a new body with the confirmation and a new key. "Kirim Ulang" after a
  lost answer keeps the old body and the old key.
- N7 (T15). Present: `notifyAccounts` (`apps/api/src/lib/notification.ts:26`) takes a required `payment_id`. Its only caller is
  `payment-term.service.ts`. The input gets one source: a payment or a count. The helper still knows no purchase or QC rule. Recipients need `purchase:tracking:write`,
  `purchase:tracking:read`, and the PO category `read` key. The actor never receives. In an act-as session the payment also leaves out the person behind it (`payment-term.service.ts:177`,
  `actor.act.id`), but `QCActor` has no `act` (`qc/internal/qc.shared.ts:15`). T9 adds `act` to that type, because the file belongs to the second device after the fork. T15 leaves out both. Before T15, count the active accounts with these keys in the development data (L531).
- N8 (frozen between the Fork SHA and the merge of this branch). Neither device changes: `incoming-errors.ts`, `incoming-request.ts`, `qc-form.ts`, `qc-mutation.ts`, `qc-response.ts`, `components/incoming-history-row.tsx`,
  and the five shared files of T22 (`use.lot-dialog-guard.ts`, `use.lot-command-recovery.ts`, `qc-number.ts`, and the two `lot-*` components) of the web feature;
  `internal/{incoming-read,incoming-lock}.shared.ts`; `apps/api/src/test/qc/qc-flow.fixture.ts`; `apps/web/src/test/qc/qc.fixtures.ts`; `apps/web/src/test/qc/incoming/render-incoming-hook.tsx`. A test that needs new data adds a fixture file of its own part. When one of these files
  must change, the first device changes it and pushes, and the second one merges that commit.
- N9 (T22). Reuse before writing: `use-command-outcome` hooks (`apps/web/src/hooks/`), `features/qc/use.qc-dialog-session.ts`, and the recovery of the decision (`use.incoming-decision-recovery.ts`). The PO form has an unsaved guard
  (`apps/web/src/test/purchase/po/use.po-unsaved-guard.test.tsx` tests it); move its generic part only when both can use it without a change of behavior.
- N10 (deploy, owner: user). Run `migrate deploy`, start the API, then the web app. An open old tab gets 422 for a count and must reload. No production data changes.
  The PR needs the label `golden-fixture-approved` (T40).
- N11 (T4, T8, fixture reset). The trigger of I10 refuses a row delete, and the new tables restrict their count. Present: the two QC-wide resets `TRUNCATE` such tables before they delete decisions and counts
  (`apps/api/src/test/setup.ts:46-52`, `apps/api/src/test/qc/qc.fixture.ts:50-57`). T4 and T8 add the two new tables there, and delete the notifications of counts first. `cleanupTracking` never truncates
  (`tracking.fixture.ts:75-77`): T8 only adds the delete of the notifications of its own counts. A test that stores baris isi under a tracking PO runs `cleanupQcRows` first, as `cleanupCoverage` does
  (`incoming.coverage.fixture.ts:46-57`). `setup.ts` belongs to ARC (`docs/team.md` → Path ownership), so it is in the lock.

## Golden cases

T13 and ADR 0019. The user approves this table in the start bundle. Each value comes from the rules by hand, not from code. `PCS` unless the row says `KG`.

| Case | AC | Rules | Tag | Input | Expected |
|---|---|---|---|---|---|
| C1 | AC1 | BR1, BR6, BR9 | `normal` | received 9.000; 300 box @ 30 | counted 9.000; Selisih 0; minimum 19 |
| C2 | AC2 | BR1, BR6 | `normal` | received 4.000; 100 box @ 30; 20 box @ 50 with 1 box @ 48 | counted 3.998; Selisih −2 |
| C3 | AC4, AC8 | BR3, BR4, BR7 | `normal` | received 9.000; 300 box @ 30 with 1 box @ 28 and 1 box @ 31 | normal boxes 298; counted 8.999; Selisih −1 |
| C4 | AC6 | BR5 | `boundary` | received 1.000; 34 box @ 30 with the box sisa | box sisa 10; normal boxes 33; counted 1.000; Selisih 0 |
| C5 | AC7 | BR5 | `boundary` | received 1.000; 33 box @ 30 without a box sisa | counted 990; Selisih −10 |
| C6 | AC7 | BR5 | `boundary` | received 1.000; 33 box @ 30 with the box sisa | normal boxes 32; counted 970; Selisih −30 |
| C7 | AC10 | BR9 | `boundary` | N = 1 and 2 | minimum 1 and 2 |
| C8 | AC10 | BR9 | `normal` | N = 20, 60, 240, 300 | minimum 6, 9, 17, 19 |
| C9 | AC10 | BR9 | `large_value` | N = 1.000.000 and 1.000.001 | minimum 1.001 and 1.002 |
| C10 | AC18 | BR17 | `normal` | Isi per box 5, 12, 25 `KG` | T 75 g, 150 g, 250 g |
| C11 | AC18 | BR17 | `boundary` | Isi per box 0,05, 1, 10, 15 `KG` | T 4,5 g, 15 g, 150 g, 150 g |
| C12 | AC18 | BR17 | `rounding` | Isi per box 0,17, 1,23, 15,05 `KG` | T 7,7 g (from 7,65), 19 g (from 18,45), 151 g (from 150,5) |
| C13 | AC19 | BR18 | `boundary` | `KG`, received 500; 20 box @ 25; weights 24,75 and five of 25 | counted 500; Selisih 0 |
| C14 | AC20 | BR19 | `normal` | as C13 with 24,70 | counted 499,70; Selisih −0,30 |
| C15 | AC20 | BR19 | `normal` | as C13 with 25,40 | counted 500,40; Selisih +0,40; no average warning |
| C16 | AC21 | BR20 | `normal` | as C13 with 24,40 | counted 499,40; strong warning |
| C17 | AC21 | BR20 | `boundary` | as C13 with 24,50 | counted 499,50; no strong warning |
| C18 | AC22 | BR21 | `rounding` | as C13 with 24,80, 24,80, 24,90, 25,00, 25,00, 24,80 | average 24,88; average warning; counted 500 |
| C19 | AC57 | BR5, BR16, BR18 | `boundary` | `KG`, received 10; 1 box @ 25; the box sisa weighs 9,9 | T 0,15; counted 10; Selisih 0 |
| C20 | AC11 | BR10, BR21 | `missing_data` | `KG`, received 500; 20 box @ 25; 0 opened boxes | counted 500; no average and no warning; minimum 6 |
| C21 | AC26 | BR25 | `large_value` | received 7.200; 2.400 box @ 30 | counted 72.000; Selisih +64.800; confirmation |
| C22 | AC26 | BR25 | `boundary` | received 7.200; 264 and 265 box @ 30 | 7.920 without, and 7.950 with a confirmation |
| C23 | AC24 | BR24 | `normal` | ordered 9.000; received 1.800; waiting 7.200; surplus 60 | remainder 0; typed reason |
| C24 | AC25 | BR23 | `normal` | ordered 9.000; received 1.800; waiting 0; surplus 60 | remainder 7.200; no typed reason |
| C25 | AC58 | BR24 | `boundary` | ordered 1.000; received 800; closed as missing 200; surplus 10 | remainder 0; typed reason |
| C26 | AC25 | BR23, BR24 | `boundary` | a correction: ordered 9.000; received 1.860 with the own Selisih 60; waiting 7.140; surplus 60 and 61 | remainder 60; no typed reason for 60, typed reason for 61 |

## Rules to tasks

| Rules | Tasks |
|---|---|
| BR1–BR8 | T4, T5, T12, T24, T40 |
| BR9, BR10 | T5, T12, T24, T26, T40 |
| BR11, BR12, BR13 | T4, T5, T12, T14, T24, T26 |
| BR14 | T13, T25 |
| BR15 | T24 |
| BR16–BR19 | T5, T12, T24, T40 |
| BR20, BR21 | T5, T24, T26, T40 |
| BR22–BR25 | T5, T12, T13, T23, T24, T40 |
| BR26 | T16, T27 |
| BR27 | T11, T28 |
| BR28–BR31 | T17, T28 |
| BR32, BR33 | T17, T28 |
| BR34 | T8, T15, T20 |
| BR35 | T26 |
| BR43 | T14, T25, T26 |
| AB1–AB4, AB6 | T12 (AB3 also T15) |
| AB7 | T8, T17 |
| AB8 | T13, T25 |

## Ownership

After the Fork SHA. Paths start at the repo root; `incoming/` is `apps/api/src/modules/application/qc/incoming/`, and `web-incoming/` is `apps/web/src/features/qc/incoming/`.

| Track | Owner | Worktree / branch | May write | Must not write |
|---|---|---|---|---|
| contract | ARC holder (`claude:opus-5-5`) | first device, `feature/qc-lot-inspection` | `apps/api/prisma/` (T4), `apps/api/src/test/migration/` (T4), `apps/api/src/test/setup.ts` (T4), `docs/DESIGN.md` and `docs/design.rules.json` (T39), `packages/shared/src/qc/incoming/` (after the fork: the count files, and only the count part of `incoming.schema.ts`), `packages/shared/src/purchase/tracking/`, `packages/shared/src/me/notification/`, `packages/shared/src/enums.ts` (T4) | `apps/web/`, `apps/api/src/modules/` |
| be | BE holder (`claude:opus-5-5`) | same | `incoming/incoming.{route,controller,schema,service,receive.service,count.service}.ts`, `incoming/internal/` without `incoming-decision-view.shared.ts`, `incoming-decision-correction.shared.ts`, `incoming-multipart.shared.ts`, and the N8 files, `apps/api/src/modules/application/purchase/tracking/`, `purchase/internal/purchase.coverage.{shared,utils}.ts`, `purchase/po/payment-term/payment-term.service.ts`, `apps/api/src/modules/application/me/notification/`, `apps/api/src/lib/notification.ts`, `apps/api/src/test/purchase/tracking/`, `apps/api/src/test/purchase/po/payment/payment.notification.test.ts`, `apps/api/src/test/me/notification/`, and in `apps/api/src/test/qc/incoming/` the files `incoming.{arrival,body-limit,count*,coverage*,direct-receive,destination-warehouses,direct-destination,receive,routes,service,shipment-guard,shipment-sync,security-review}*` and `incoming.fixture.ts` | `packages/`, `apps/api/prisma/`, the files of the sister plan |
| fe | FE holder (`claude:opus-5-5`) | same | `web-incoming/` files with `count` or `receive` in the name, `web-incoming/{incoming-forms,incoming.service,use.incoming}.ts`, `web-incoming/components/{incoming-detail,incoming-lots,incoming-lot-quantities}.tsx`, the T22 files, `apps/web/src/features/purchase/tracking/`, `apps/web/src/features/me/notification/`, `apps/web/src/test/purchase/tracking/`, `apps/web/src/test/me/notification/`, the matching files in `apps/web/src/test/qc/` | `apps/api/`, `packages/`, the files of the sister plan |
| docs | ARC holder | same, after T31 | `docs/modules/`, `docs/prd/README.md` (quantity row), `docs/product-context.md`, the Postman collection, this ledger | `apps/*/src/`, `packages/` |
| qa | QA holder | same, after T34 | `docs/qa/<date>-qc-lot-inspection.md`, its review records, this ledger | `apps/`, `packages/`, `docs/modules/` |

Before the Fork SHA only this device works, so T8–T10, T20–T22, and T40 can touch every file that they name. These belong to the second device after it: `apps/api/src/test/{setup,setup.reset.test}.ts`,
`apps/api/src/test/qc/qc.fixture.ts`, `apps/api/src/test/golden/`, `apps/api/src/test/arch/golden-fixtures.arch.test.ts`, `apps/api/src/modules/application/qc/internal/`, `docs/DESIGN.md`, and `docs/design.rules.json`.

## Execution Context

- Plan approved: 2026-12-16, the user (Kujangga): "oke setuju kabarin aku lagi kalo sudah bisa dikerjakan di device lain". The approval covers both module folders, both plans, and both golden tables
- Execution mode: `1` (full execution). The question named both modes, and the user asked to be told only when the second device can start
- Transport: `inline`
- Orchestrator: `none`
- Doc author: `claude:opus-5-5`
- Doc reviewer: `codex:gpt-6.1-sol`, effort `high`; fallback `agy:gemini-4-neon-high`
- Main executor (contract): `claude:opus-5-5` (this session, ARC)
- Parallel executors: `be = claude:opus-5-5 (this session, BE); fe = claude:opus-5-5 (this session, FE)`
- Code reviewer: `codex:gpt-6.1-sol`, effort `high`; fallback `agy:gemini-4-neon-high`
- Review cap: 5 per stage, then one round that only checks fixes
- Finish: stop before push
- GitHub tracking: `no`
- Team mode: `team` (from `docs/team.md` at `origin/main`)
- Positions: `SA=Kujangga; ARC=Kujangga; BE=Kujangga; FE=Kujangga; QA=Kujangga`
- QA report: `docs/qa/2026-12-16-qc-lot-inspection.md` (black box AC1–AC41, AC48 count part, AC55, AC57, AC58; white box BR1–BR35, BR43, AB1–AB4, AB6–AB8). The date becomes the date of the QA run
- Golden fixture approval: the user (Kujangga), 2026-12-16, the table C1–C26 of commit `f971562bb`
- Contract SHA: `1da38a0f6` (T4, T5, and T39)
- Deferred checks: on 2026-12-16 the user asked to run the tests after all work is done ("testnya nanti aja ketika semua sudah dikerjakan"). A ledger row with Exit `not closed` names the checks that did not run. All of them run, and must be green, before the CODE review and before a PR. Until then no task with such a row counts as verified
- Fork SHA (the sister branch starts here): `6a8d35ac6` (after T10 and T22). The checks of T9, T10, and T20–T22 are still open (`Deferred checks`)
- Base commit: `c0171822c`
- Environment per track: one for all tracks, because this session runs them one after another. Development database `flamboyan_qc_lot` with `REDIS_DB=14`, test database `flamboyan_qc_lot_test` with `REDIS_DB=13`, and the test Redis on port 6380 for the parallel suite (L534)

## Ledger

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| self-review SA | T2 | claude:opus-5-5 | 4b42345f7 | discovery checklist (`coverage.md` §4) | 0 | S2 57 BR and 67 AC, each BR with an AC; Ready recorded 2026-12-16 |
| review DESIGN r1–r5 | – | codex:gpt-6.1-sol high | 179b912d6 → 81ee0b9e8 | `codex exec -s read-only` | 0 | REVISE in each round, F1–F26 closed; `docs/reviews/2026-12-16-qc-lot-inspection-design-r1.md` to `-r5.md` |
| review DESIGN r6 | – | codex:gpt-6.1-sol high | 81ee0b9e8 → 5fcbc24dc | `codex exec -s read-only` | 0 | APPROVED; `docs/reviews/2026-12-16-qc-lot-inspection-design-r6.md` |
| self-review ARC | T6 | claude:opus-5-5 | after 5fcbc24dc | plan checklist and the searches of `plan-checks.md` | 0 | Each BR, AC, and AB of the quantity slice maps to a task; rule IDs, skills, and dependencies exist; no cycle; no file has a writer on both devices after the Fork SHA |
| review PLAN r1 | – | codex:gpt-6.1-sol high | 5fcbc24dc → 9e5341d7d | `codex exec -s read-only` | 0 | REVISE, P1–P9 accepted and fixed in both plans; `docs/reviews/2026-12-16-qc-lot-inspection-plan-r1.md` |
| review PLAN r2 | – | codex:gpt-6.1-sol high | 9e5341d7d → 4d2c4c003 | `codex exec -s read-only` | 0 | APPROVED, P10 (low) fixed after it: the track label of one task; `docs/reviews/2026-12-16-qc-lot-inspection-plan-r2.md` |
| start-bundle | – | user | f971562bb | design, both plans, mode, golden tables | 0 | approved, mode 1; all executors of this plan are named |
| baseline | – | claude:opus-5-5 | c0171822c | `packages/shared gate`; `apps/api check`, `build`, `typecheck:heap`; `apps/web typecheck` | 0 | shared 2462 pass, arch 74 pass, no type error. The backend and web suites did not run here |
| contract | T39 | claude:opus-5-5 | c0171822c → 2b3bb3b2d | `apps/web check:arch`; `check:workflow` | 0 | arch 11 pass, workflow 0 error. No lesson: the first note named one guard, `git grep useBlocker` showed more before the commit |
| contract | T4 | claude:opus-5-5 | 2b3bb3b2d → the T4 commit | `migrate deploy` and `status` (dev, test); `test:migration`; the two reset tests; `packages/shared gate`; `check:parity`; `typecheck` (API, then web) | 1 | RED seen: 9 migration cases, 7 shared cases. Shared 2495 pass, reset 9 pass, parity 0 error. `test:migration` 637 pass, 1 fail: `shipment-arrival.migration.test.ts:264` (not in this plan) expects `23001` for a RESTRICT delete, and PostgreSQL 14.19 here answers `23503` (L358). Type errors only in the N2 callers: `notification.service.ts:47`, `notification.routes.test.ts:100` (T8), `notification-list.tsx:91` (T20). A second `migrate dev --create-only` applied the first file with four unintended `DROP INDEX` lines to the dev database of this worktree: file cleaned, database rebuilt; L072 and L085 now also stand in `backend-database` |
| contract | T5 | claude:opus-5-5 | 43e77c226 → the T5 commit | `bun test src/qc/incoming/count-calculation.test.ts`; `packages/shared gate`; `apps/api check:conventions` | 0 | RED: module not found. 60 pass; shared 2555 pass; R013 0 error. Quantities are scaled integers (hundredths; T in steps of 0.1 g). `lib/decimal.ts` only tests a number of decimals, so it did not fit. `findCountBoxIssues` also holds the reason rule of BR10. No lesson |
| hand-off contract | T7 | claude:opus-5-5 | 1da38a0f6 | – | 0 | ARC → BE and FE (Kujangga holds all). Open N2 errors: `notification.service.ts:47` and `notification.routes.test.ts:100` (T8), `notification-list.tsx:91` (T20) |
| be | T8 | claude:opus-5-5 | 660c6efbc → the T8 commit | `bun run test src/test/me/notification/ src/test/setup.reset.test.ts src/test/qc/sampling-standard/sampling-standard.reset.test.ts`; `apps/api typecheck:heap` | 0 | RED: the two QC cleanups and the count rows fail. GREEN: 44 pass, type check clean, so the N2 errors of the API are closed. No lesson |
| be | T40 | claude:opus-5-5 | 875fd785b → the T40 commit | `bun run test src/test/golden src/test/arch/golden-fixtures.arch.test.ts`; `apps/api typecheck:heap` | 0 | RED: the exact file list fails. GREEN: 129 pass, type check clean. 40 cases for C1–C26; the user approved the values on 2026-12-16 (start bundle). `check:golden` runs after the commit. No lesson |
| be | T9 | claude:opus-5-5 | 0c1ec1a37 → the T9 commit | the T9 test command; `apps/api typecheck:heap`; `check-conventions.ts --rule R003 --rule R007 --rule R011` | not closed | The split passed the same 3,514 tests as before it (189 files). One earlier run had 1 timeout in `candidates.service.test.ts` under load; that file passed 3 of 3 runs alone. Then `check:conventions` found three R003 errors, and the corrections moved to `internal/` (N3). After that move: the three rules 0 error, each moved code line is equal, and one type error is fixed. Deferred (see `Deferred checks`): the test command, the type check, `check`, and `build` on the final code. `samplingPlans` and `listDestinationWarehouses` went to the decision and the receive part. The helpers of `incoming-lock` take the client (A04). The decision route has its own body limit of 2 MiB. Lesson L536 |
| be | T10 | claude:opus-5-5 | f38a0ebe9 → the T10 commit | – | not closed | No test and no type check ran on these files. By count, the changed files hold 187 cases, 184 before: one case is split. The case "AC5: a count with matches_sj on a fractional SJ" moved from the FG file to `incoming.count.test.ts`. New and not in the Files list: `incoming.routes.fixture.ts`, the shared setup of the three route test files; it belongs to this device after the fork. Deferred: the T9 test command with at least 3,514 passing tests, `typecheck:heap` |
| fe | T20 | claude:opus-5-5 | the T10 commit → the T20 commit | `apps/web test:ui src/test/me/notification` | not closed | RED: 4 fail, then 1 for the tab. GREEN: 19 pass. Deferred: `apps/web typecheck` (it closes the N2 error of `notification-list.tsx`) |
| fe | T21 | claude:opus-5-5 | the T20 commit → the T21 commit | `apps/web test:logic src/test/qc` | not closed | 485 pass, the same number as before the split. Baseline of `test:ui src/test/qc` before the split: 611 tests, 8 fail with timeouts while another type check ran; the rerun on a quiet machine is open. New shared files: `incoming-request.ts`, `qc-form.ts` (`round2`), `components/incoming-history-row.tsx`, `render-incoming-hook.tsx` (N8). `incoming.queries.ts` and the dialog files changed imports only. Deferred: `test:ui src/test/qc`, `check:conventions`, `apps/web typecheck` |
| fe | T22 | claude:opus-5-5 | the T21 commit → the T22 commit | `apps/web test` on the four new test files | not closed | RED: no module found. GREEN: 64 pass; without the release of a queued save its test fails, so the test proves it. The guard and the recovery stand on `usePanelGuard` and `useCommandOutcome`. A new number parser, because each existing one reads `1.2` as 1,2. Deferred: `apps/web typecheck`, a look in the browser (T23, T24) |
| fork | – | claude:opus-5-5 | 6a8d35ac6 | – | – | The user approved the push of this branch and of `feature/qc-lot-quality`. The lock of the sister plan moved to the second device |
