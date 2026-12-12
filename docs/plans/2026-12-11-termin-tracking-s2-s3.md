# Plan: termin-tracking S2 + S3 — production start, Open PO estimate, PO Tracking per item, PO Delivery

Date: 2026-12-11 · Branches: `feature/purchase-termin-tracking-s2` (S2 PR, contract lock) and
`feature/purchase-termin-tracking-s3` (S3 PR, forks from the contract SHA) (flow §2.0) · Tier: Full
Modules: [purchase/termin-tracking](../modules/purchase/termin-tracking/README.md),
[purchase/tracking](../modules/purchase/tracking/README.md)

## Change brief

S2: the first active payment of an active PO starts production for each waiting PO item, with the production days
from the average actual lead time of the same supplier × RM (README BR15, BR16, BR20). Purchasing enters production as
a start date plus days; the ETA is computed (BR17–BR19). Started rows carry the badge `Cek Produksi` until Purchasing
saves them (BR30). The PO detail shows a banner after a payment save (BR29). The PO list tab `Terbuka` shows
`Estimasi Selesai` = PO date + the smallest RM lead time of the PO supplier (BR14).
Design: [ui.md → Slice S2](../modules/purchase/termin-tracking/ui.md), [api.md → Slice S2](../modules/purchase/termin-tracking/api.md),
[data.md → Slices S2 and S3](../modules/purchase/termin-tracking/data.md), [flow.md → Slice S2](../modules/purchase/termin-tracking/flow.md).

S3: `/purchase/tracking` gets the tab `Produksi` (one row per outstanding PO item with timeline status, days left, and four
totals) and keeps the per-PO `Riwayat` tab; a new `/purchase/delivery` lists shipments (tabs `Dalam Perjalanan`, `Semua`);
the shipment sheet takes transit days instead of an ETA date; all three lists load on scroll (BR21–BR28).
Design: the S3 sections of the same files.

One contract lock serves both slices (user 2026-12-11): one migration (production days, check flag, transit days,
operation CHECK, backfills) and the shared schemas. S2 and S3 then build in parallel worktrees. One PR per slice to
`main`; merge order S2 → S3 (S3 merges `main` after S2 lands; see N8).

Non-goals: S4 notification bell (own plan `2026-12-11-termin-tracking-s4.md`), workbook import, transit day defaults (A7),
tracking export.

## Per position

Hand-off order: SA → ARC → BE / FE → ARC (records) → QA (`docs/team.md` → Hand-offs). One holder (Mikael) holds every
position; executors are workers (Execution Context).

| Position | Holder | Tasks | Done when | Hand-off to |
|---|---|---|---|---|
| SA | Mikael | T1–T3 | `ui.md` S2 and S3 requirements written (`1bc58bd0c`); SA self-review copied to the ledger | ARC (Mikael) |
| ARC | Mikael | T4–T6, T26–T29, T40–T43 | Start bundle approved; contract SHA with the shared gate green; after the tracks: old request fields removed (T26, T40), records (T27, T41) | BE, FE (Mikael); after T28 / T42: QA (Mikael) |
| BE | Mikael | T7–T11 (S2), T16–T20 (S3) | Track tasks in the ledger, affected tests and API type check green, security evidence, CODE track review `APPROVED`, merged into its slice branch | ARC (Mikael) |
| FE | Mikael | T12–T15 (S2), T21–T25 (S3) | Same for the web app | ARC (Mikael) |
| QA | Mikael | T30–T33 (S2), T44–T47 (S3) | CODE branch review `APPROVED`, QA report PASS per slice, no open high or medium finding, sign-off | User (end stop per PR) |

The full gate (`backend-verify`, `frontend-verify`) runs once per slice on its final commit in `branch-finish` §2.

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Rules | Verification | Depends |
|---|---|---|---|---|---|---|---|---|
| T1 | docs | SA | discovery | `docs/modules/purchase/termin-tracking/README.md`, `docs/modules/purchase/termin-tracking/ui.md` | `feature-design`, `module-documentation` | – | `ui.md` sections S2 and S3: Screen flow, Elements, Permission matrix, list modes (`1bc58bd0c`) | – |
| T2 | docs | SA | self-review | – | `feature-design` | – | Ledger row `self-review SA`: every BR14–BR30 has an AC (AC16–AC36, AC42–AC44); negative ACs AC17, AC22, AC27, AC28, AC31, AC43; every element names its source | T1 |
| T3 | docs | SA | hand-off | – | none (hand-off) | – | Hand-off note in README `## Ready` (`1bc58bd0c`), next ARC (Mikael). SA stops | T2 |
| T4 | contract | ARC | migration, shared contract | `apps/api/prisma/schema.prisma`, `apps/api/prisma/migrations/<ts>_tracking_days/migration.sql`, `apps/api/src/test/migration/tracking-days.migration.test.ts`, `apps/api/src/test/migration/purchase-tracking.test.ts`, `packages/shared/src/purchase/tracking/tracking.schema.ts`, `packages/shared/src/purchase/tracking/tracking.schema.test.ts`, `packages/shared/src/purchase/tracking/tracking-timeline.ts`, `packages/shared/src/purchase/tracking/tracking-timeline.test.ts`, `packages/shared/src/purchase/po/po.schema.ts`, `packages/shared/src/purchase/po/po.schema.test.ts` | `backend-database`, `backend-endpoint`, `backend-testing` | D01, D11, D13, H06, H07, R013, L525, L527 | One contract-lock commit (L111). Two phases (O4): schema edit → `migrate diff --script` by the main session → SQL reviewed (no unintended `DROP`; steps 1–4 of data.md → Slices S2 and S3). From `apps/api`: `env DATABASE_URL=<contract dev db> bunx prisma migrate deploy`; same with `migrate status`; `bunx prisma generate`; `env DATABASE_URL=<contract test db> bunx prisma migrate deploy`; `bun run test:migration` (fails first): AC23 (planned 2027-01-01 to 2027-01-31 → 30 days, dates unchanged), AC32 (ship 2027-01-01, ETA 2027-01-11 → 10), one case per row of the backfill policy table (data.md), gap above 999 and above 365 included, each row still passing every CHECK; CHECKs refuse days 0 and 1000, transit −1 and 366, days that disagree with the dates; operation `AUTO_START` accepted. Shared (N1): `cd packages/shared && bun test src/purchase/tracking src/purchase/po` (timeline AC25 cases fail first); `bun run --cwd packages/shared gate`; `bun run check:parity`; `bunx turbo run typecheck --filter=@erp/api --filter=@erp/web` with errors only in the callers of N2 (L247) | T5 |
| T5 | contract | ARC | self-review | – | `feature-plan` | – | Ledger row `self-review ARC` before the start bundle: plan checklist, every endpoint has a consumer, `references/plan-checks.md` run | T3 |
| T6 | contract | ARC | hand-off | – | none (hand-off) | – | Hand-off: contract SHA, the N2 caller list with its type errors, next BE and FE (Mikael) on both slices. ARC stops until T11, T15, T20, T25 | T4, T5 |
| T7 | be-s2 | BE | service | `apps/api/src/modules/application/purchase/tracking/tracking.service.ts` (`runSetProduction`), `apps/api/src/modules/application/purchase/tracking/tracking.shared.ts`, `apps/api/src/test/purchase/tracking/tracking.write.test.ts`, `apps/api/src/test/purchase/tracking/tracking.fixture.ts`, `apps/api/src/test/purchase/tracking/tracking.routes.test.ts`, `apps/api/src/test/purchase/tracking/tracking.read.snapshot.test.ts` | `backend-endpoint`, `backend-testing` | D12, D13, H06, S10 | First `be-s2` task (N2): API type check green. Normalization, request hash, and equality check of `runSetProduction` cover `production_days` and the computed finish (`flow.md` → Production save with days). `bun run --cwd apps/api test src/test/purchase/tracking/` (fails first): same key with other days → 409 `IDEMPOTENCY_CONFLICT`, AC21 (start 2027-03-05 + 30 → finish 2027-04-04), AC22 (0 and 1000 → 422 at `production_days`), days without start → 422, BR19 legacy row keeps its finish when the request leaves its dates, a save clears `check_required`, a no-change save with the flag true writes one `SET` row and raises the revision (AC36 service part), detail returns `production_days` and `check_required`, `AUTO_START` in `OPERATIONS_OF_TARGET`. `bun run --cwd apps/api typecheck` | T6 |
| T8 | be-s2 | BE | service | `apps/api/src/modules/application/purchase/internal/tracking-auto-start.shared.ts`, `apps/api/src/modules/application/purchase/po/payment-term/payment-term.service.ts`, `apps/api/src/test/purchase/po/payment/payment.auto-start.test.ts` | `backend-database`, `backend-testing` | D09, D12, D13, D14, A08, S11 | `bun run --cwd apps/api test src/test/purchase/po/payment/` (fails first): AC18 (A from 28 and 33 days → 31; B → null days; both start 2027-03-05), AC19, AC20, AC24 (cancel keeps rows), AC42 (`RECEIVED` PO starts nothing), A18 (net 0 item skipped), replay writes no second change row, one `AUTO_START` row per started item with the payment actor, no query per item (D09, N3). `bun run --cwd apps/api test src/test/arch/` (slices rule); `bun run --cwd apps/api typecheck` | T7 |
| T9 | be-s2 | BE | service | `apps/api/src/modules/application/purchase/po/po.service.ts` (`list`), `apps/api/src/modules/application/purchase/internal/purchase-order.mapper.shared.ts`, `apps/api/src/test/purchase/po/po.list-estimate.test.ts` | `backend-endpoint`, `backend-testing` | D09, H06 | `bun run --cwd apps/api test src/test/purchase/po/po.list-estimate.test.ts` (fails first): AC16 (2027-03-01 + min(30, 45) → 2027-03-31), AC17 (empty and 0 → null), lead time of another supplier ignored, one grouped query per page (N4), every scope returns the field. `bun run --cwd apps/api typecheck` | T8 |
| T10 | be-s2 | BE | self-review | – | `backend-security-review` | – | Affected tests and API type check green; evidence `docs/reviews/2026-12-11-termin-tracking-s2-be-security.md`; ledger row `self-review BE` | T9 |
| T11 | be-s2 | BE | hand-off | – | none (hand-off) | – | CODE track review `APPROVED`; `be-s2` merged into `-s2`; next ARC. BE stops | T10 |
| T12 | fe-s2 | FE | api-client, ui | `apps/web/src/features/purchase/tracking/tracking-change.ts`, `apps/web/src/features/purchase/tracking/tracking-form.schema.ts` (production part), `apps/web/src/test/purchase/tracking/tracking-change.test.ts`, `apps/web/src/test/purchase/tracking/tracking-form.test.ts`, `apps/web/src/test/purchase/tracking/fixtures.ts` | `frontend-api-client`, `frontend-forms`, `frontend-testing` | FA01, FS10, FT02 | First `fe-s2` task (N2): web type check green; `AUTO_START` label "Produksi dimulai otomatis dari pembayaran". `bun run --cwd apps/web test:logic src/test/purchase/tracking` (fails first): production form schema 1–999, empty allowed, days need a start; converter sends `production_days`, never `planned_finish_date`. `bun run --cwd apps/web typecheck` | T6 |
| T13 | fe-s2 | FE | form, ui | `apps/web/src/features/purchase/tracking/components/tracking-production-dialog.tsx`, `apps/web/src/features/purchase/tracking/components/tracking-items-table.tsx`, `apps/web/src/test/purchase/tracking/tracking-production-dialog.test.tsx`, `apps/web/src/test/purchase/tracking/tracking-detail.test.tsx`, `apps/web/src/test/purchase/tracking/tracking-real-date-picker.test.tsx` | `frontend-forms`, `frontend-design`, `frontend-ui`, `frontend-testing` | FS10, DS-F04, DS-O01, DS-O04, DS-M01 | `bun run --cwd apps/web test:ui src/test/purchase/tracking` (fails first): AC21 (estimate text 04/04/2027, no date input for it), AC22 field errors, auto-start note while `check_required`, badge `Cek Produksi` in the item table and gone after save (AC36 UI). `bun run --cwd apps/web typecheck` | T12 |
| T14 | fe-s2 | FE | ui | `apps/web/src/features/purchase/po/components/po-list-table.tsx`, `apps/web/src/features/purchase/po/components/index.tsx`, `apps/web/src/features/purchase/po/components/po-detail.tsx`, `apps/web/src/features/purchase/po/components/payment/record-payment-dialog.tsx`, `apps/web/src/features/purchase/po/components/payment/payment-saved-banner.tsx`, `apps/web/src/test/purchase/po/components/po-list-table.test.tsx`, `apps/web/src/test/purchase/po/components/payment-saved-banner.test.tsx` | `frontend-ui`, `frontend-design`, `frontend-auth`, `frontend-testing` | FU04, DS-M01, DS-W02, DS-G03 | `bun run --cwd apps/web test:ui src/test/purchase/po/components` (fails first): `Estimasi Selesai` column only on tab `Terbuka`, date and "LT belum diisi" (AC16, AC17 UI); banner after a confirmed save for a holder of the three keys with link `/purchase/tracking/$poSlug`, none without tracking write (AC35), none for a `RECEIVED` PO (A20), `Tutup` hides it. Each S2 `ui.md` Elements row and permission matrix line checked against the components (L230). `bun run check:parity`; `bun run --cwd apps/web typecheck` | T13 |
| T15 | fe-s2 | FE | self-review, hand-off | – | `frontend-security-review` | – | Affected tests and web type check green; evidence `docs/reviews/2026-12-11-termin-tracking-s2-fe-security.md`; ledger row `self-review FE`; CODE track review `APPROVED`; merged into `-s2`; next ARC. FE stops | T14 |
| T16 | be-s3 | BE | service | `apps/api/src/modules/application/purchase/tracking/tracking.service.ts` (`runCreateShipment`, `runUpdateShipment`), `apps/api/src/test/purchase/tracking/tracking.shipment-days.test.ts`, `apps/api/src/test/purchase/tracking/tracking.fixture.ts`, `apps/api/src/test/qc/incoming/incoming.direct.fixture.ts`, `apps/api/src/test/qc/incoming/incoming.arrival.test.ts` | `backend-endpoint`, `backend-testing` | D12, D13, H06, S10 | First `be-s3` task (N2): API type check green. `bun run --cwd apps/api test src/test/purchase/tracking/ src/test/qc/incoming/` (fails first): AC30 (2027-03-01 + 35 → 2027-04-05); route tests through `app.request` in `tracking.shipment-days.test.ts`: AC31 (−1 and 366 → 422 at `transit_days`, no shipment row added), AC43 (35 days without ship date → 422 at `transit_days`, no shipment row added); PATCH without `transit_days` keeps it, ship date change recomputes ETA, clearing ship date with stored days → 422 unless days cleared, legacy row keeps its ETA (BR27). `bun run --cwd apps/api typecheck` | T6 |
| T17 | be-s3 | BE | endpoint | `apps/api/src/modules/application/purchase/tracking/tracking.route.ts`, `tracking.controller.ts`, `tracking.service.ts` (`listProductionItems`), `apps/api/src/modules/application/purchase/tracking/internal/production-items.sql.ts`, `apps/api/src/test/purchase/tracking/tracking.production-items.test.ts` | `backend-endpoint`, `backend-auth`, `backend-testing` | A01, A04, S01, S05, D09, D10, H06 | `bun run --cwd apps/api test src/test/purchase/tracking/tracking.production-items.test.ts` (fails first): 401, 403 (no tracking read; no category read), AC25 per date via the shared function with a fixed today, AC26 (900 / 600 / −300), AC27, AC28, AC29 (2 PO, 3 items, 350 pcs and 2 L as −350 and −2, 2 suppliers), AB4 (local-only reader sees no import rows and totals exclude them), search by RM code, order `po_date` ASC, page 2 of 120 rows with take 50, static path before `/:poSlug` (N5). `bun run --cwd apps/api typecheck` | T16 |
| T18 | be-s3 | BE | endpoint | `apps/api/src/modules/application/purchase/tracking/tracking.route.ts`, `tracking.controller.ts`, `tracking.service.ts` (`listDeliveries`), `apps/api/src/test/purchase/tracking/tracking.deliveries.test.ts` | `backend-endpoint`, `backend-auth`, `backend-testing` | A01, A04, S01, S05, D09, H06 | `bun run --cwd apps/api test src/test/purchase/tracking/tracking.deliveries.test.ts` (fails first): 401, 403, AC33 (two rows with ETA, ATA, late days), AC44 (tab filter), status `LATE` and `late_days` with a fixed today, order per tab, search by reference, AB4. `bun run --cwd apps/api typecheck` | T17 |
| T19 | be-s3 | BE | self-review | – | `backend-security-review` | – | Affected tests and API type check green; evidence `docs/reviews/2026-12-11-termin-tracking-s3-be-security.md`; ledger row `self-review BE` | T18 |
| T20 | be-s3 | BE | hand-off | – | none (hand-off) | – | CODE track review `APPROVED`; `be-s3` merged into `-s3`; next ARC. BE stops | T19 |
| T21 | fe-s3 | FE | form | `apps/web/src/features/purchase/tracking/tracking-form.schema.ts` (shipment part), `apps/web/src/features/purchase/tracking/components/tracking-shipment-form-body.tsx`, `apps/web/src/features/purchase/tracking/components/tracking-shipment-card.tsx`, `apps/web/src/features/purchase/tracking/components/tracking-shipment-summary.tsx`, `apps/web/src/test/purchase/tracking/tracking-shipment-sheet.test.tsx`, `apps/web/src/test/purchase/tracking/tracking-form.test.ts` | `frontend-forms`, `frontend-ui`, `frontend-testing` | FS10, FS12, DS-O01, DS-O04 | First `fe-s3` task (N2): web type check green. `bun run --cwd apps/web test:logic src/test/purchase/tracking` (fails first): `tracking-form.test.ts` refuses −1, 366, and days without a ship date with the field messages of `ui.md`; the converter sends `transit_days`, never `eta_date`. `bun run --cwd apps/web test:ui src/test/purchase/tracking` (fails first): `tracking-shipment-sheet.test.tsx` shows AC30 (ETA text 05/04/2027, no ETA date input), renders the `transit_days` field message after an invalid save and after a server 422 at `transit_days` (AC31, AC43 screen part), legacy ETA with "(data lama)"; shipment card shows `transit_days`. `bun run --cwd apps/web typecheck` | T6 |
| T22 | fe-s3 | FE | api-client | `apps/web/src/features/purchase/tracking/tracking.service.ts`, `tracking.queries.ts`, `use.tracking.ts`, `tracking-search.ts`, `apps/web/src/test/purchase/tracking/tracking.service.test.ts`, `apps/web/src/test/purchase/tracking/use.tracking.test.tsx` | `frontend-api-client`, `frontend-testing` | FA02, FQ01, FQ03, FT02 | `bun run --cwd apps/web test:logic src/test/purchase/tracking` (fails first): exact calls of the two list services (take 50), infinite query options with `nextListPage`, history list becomes infinite, search schemas for both routes, invalidation of the production list after a production save. `bun run --cwd apps/web typecheck` | T21 |
| T23 | fe-s3 | FE | route, ui | `apps/web/src/app/(application)/purchase/tracking/index.tsx`, `apps/web/src/features/purchase/tracking/components/tracking-list.tsx`, `apps/web/src/features/purchase/tracking/components/tracking-production-list.tsx`, `apps/web/src/features/purchase/tracking/components/tracking-production-totals.tsx`, `apps/web/src/features/purchase/tracking/components/tracking-pager.tsx` (removed if unused), `apps/web/src/test/purchase/tracking/tracking-list.test.tsx`, `apps/web/src/test/purchase/tracking/tracking-production-list.test.tsx` | `frontend-route`, `frontend-design`, `frontend-ui`, `frontend-testing` | FD04, FD05, DS-F02, DS-G01, DS-G02, DS-G03, DS-G06, L501 | `bun run --cwd apps/web test:ui src/test/purchase/tracking` (fails first): tabs `Produksi` / `Riwayat`, KPI tiles of AC29, row values of AC26, timeline labels and tones of AC25, badge of AC36, `Ubah Progres` opens the production dialog only with tracking write, empty and error texts, AC34 (sentinel loads page 2 without a click, mock). Loader never awaits (L501). `bun run --cwd apps/web typecheck` | T22 |
| T24 | fe-s3 | FE | route, ui | `apps/web/src/app/(application)/purchase/delivery/index.tsx`, `apps/web/src/features/purchase/tracking/components/tracking-delivery-list.tsx`, `apps/web/src/components/layout/sidebar.config.ts`, `apps/web/src/routeTree.gen.ts`, `apps/web/src/test/purchase/tracking/tracking-delivery-list.test.tsx` | `frontend-route`, `frontend-design`, `frontend-ui`, `frontend-auth`, `frontend-testing` | FD04, FD05, FN01, DS-F02, DS-G06, L501 | `bun run --cwd apps/web test:ui src/test/purchase/tracking` (fails first): AC33 and AC44 rows and tabs, status tones, late days, empty and error texts, menu entries `PO Tracking` and `PO Delivery` with the same gate (BR28). Each S3 `ui.md` Elements row and permission matrix line checked (L230). `bun run check:parity`; `bun run --cwd apps/web typecheck`; `bun run --cwd apps/web build` (new route) | T23 |
| T25 | fe-s3 | FE | self-review, hand-off | – | `frontend-security-review` | – | Affected tests and web type check green; evidence `docs/reviews/2026-12-11-termin-tracking-s3-fe-security.md`; ledger row `self-review FE`; CODE track review `APPROVED`; merged into `-s3`; next ARC. FE stops | T24 |
| T26 | contract | ARC | shared contract | `packages/shared/src/purchase/tracking/tracking.schema.ts`, `tracking.schema.test.ts` | `backend-endpoint` | H06, L246 | On `-s2` after T11 and T15 merged: removes `planned_finish_date` from the production request (strict: 422). `bun run --cwd packages/shared gate`; `bunx turbo run typecheck --filter=@erp/api --filter=@erp/web` green | T11, T15 |
| T27 | docs | ARC | docs | `docs/modules/purchase/termin-tracking/`, `docs/modules/purchase/tracking/`, `docs/modules/README.md`, `docs/prd/README.md`, `docs/product-context.md`, `apps/api/docs/postman/erp-flamboyan.postman_collection.json` | `module-documentation` | L528 | On `-s2`: S2 rows `implemented`; PRD row `qa`, `Next: QA`; vocabulary `Estimasi Selesai`, `Cek Produksi` in product-context (after approval, L528); Postman production body; `bun run --cwd apps/api postman:validate`; committed before the CODE branch review | T26 |
| T28 | docs | ARC | hand-off | – | none (hand-off) | – | Records commit of S2; next QA. ARC stops | T27 |
| T29 | docs | ARC | self-review | – | `module-documentation` | – | Ledger row `self-review ARC (records S2)`: every S2 doc status matches the code | T27 |
| T30 | qa | QA | black box | `docs/qa/2026-12-11-termin-tracking-s2.md` → Black box | `frontend-testing`, `backend-testing` | – | One BB case per clause of AC16–AC24, AC35, AC36, AC42 (L268); live browser QA on a Haiku runner after the user says yes; every row PASS | T28 |
| T31 | qa | QA | white box | `docs/qa/2026-12-11-termin-tracking-s2.md` → White box, Security review | `backend-security-review`, `frontend-security-review`, `backend-code-review`, `frontend-code-review` | – | One WB row per BR14–BR20, BR29, BR30 with `path:line` and its test; evidence files PASS; CODE branch review `APPROVED` | T28 |
| T32 | qa | QA | self-review | – | none (QA checklist: docs/qa/README.md) | – | Ledger row `self-review QA (S2)`; QA final review round `APPROVED` | T30, T31 |
| T33 | qa | QA | hand-off | `docs/qa/2026-12-11-termin-tracking-s2.md` → Sign-off | none (hand-off) | – | Sign-off, `branch-finish`, PR S2 to `main`, end stop | T32 |
| T40 | contract | ARC | shared contract | `packages/shared/src/purchase/tracking/tracking.schema.ts`, `tracking.schema.test.ts` | `backend-endpoint` | H06, L246 | On `-s3` after T20 and T25 merged: removes `eta_date` from the shipment create and update requests (strict: 422). Shared gate; turbo typecheck api+web green | T20, T25 |
| T41 | docs | ARC | docs | `docs/modules/purchase/termin-tracking/`, `docs/modules/purchase/tracking/`, `docs/modules/README.md`, `docs/prd/README.md`, `docs/product-context.md`, Postman collection | `module-documentation` | L528 | On `-s3`: S3 rows `implemented`; PRD; vocabulary `PO Delivery`; Postman shipment bodies and two list items; `postman:validate` | T40 |
| T42 | docs | ARC | hand-off | – | none (hand-off) | – | Records commit of S3; next QA. ARC stops | T41 |
| T43 | docs | ARC | self-review | – | `module-documentation` | – | Ledger row `self-review ARC (records S3)` | T41 |
| T44 | qa | QA | black box | `docs/qa/2026-12-11-termin-tracking-s3.md` → Black box | `frontend-testing`, `backend-testing` | – | One BB case per clause of AC25–AC34, AC43, AC44; AB4 by a reader with one category; live Haiku QA; every row PASS | T42 |
| T45 | qa | QA | white box | `docs/qa/2026-12-11-termin-tracking-s3.md` → White box, Security review | `backend-security-review`, `frontend-security-review`, `backend-code-review`, `frontend-code-review` | – | One WB row per BR21–BR28 and AB4 (tracking part); evidence PASS; CODE branch review `APPROVED` | T42 |
| T46 | qa | QA | self-review | – | none (QA checklist: docs/qa/README.md) | – | Ledger row `self-review QA (S3)`; QA final review round `APPROVED` | T44, T45 |
| T47 | qa | QA | hand-off | `docs/qa/2026-12-11-termin-tracking-s3.md` → Sign-off | none (hand-off) | – | Sign-off, `branch-finish`, PR S3 to `main` after S2 merged (N8), end stop | T46 |

Notes (only decisions a skill template cannot show):

- N1 The contract lock is additive for `apps/api` and `apps/web` (L212): it adds `production_days` and `transit_days`
  to the requests as optional fields and keeps `planned_finish_date` and `eta_date` until T26 and T40 remove them
  (L246). New response fields (`production_days`, `check_required`, `transit_days`, `estimated_completion_date`) are
  optional in the lock; the `be` tasks fill them. New schemas: the two list queries and responses, the timeline function
  (`tracking-timeline.ts`, `flow.md` → Timeline status), enums `PURCHASE_TRACKING_TIMELINE_STATUS`,
  `PURCHASE_TRACKING_DELIVERY_TAB`, `PURCHASE_TRACKING_DELIVERY_STATUS`. `PURCHASE_TRACKING_CHANGE_OPERATION` gains
  `AUTO_START` (`tracking.schema.ts:30`).
- N2 Callers that the lock breaks (L115): `apps/web/src/features/purchase/tracking/tracking-change.ts:9` (`TITLES` is a
  `Record` over every operation) → T12 on `fe-s2`; on `fe-s3` the same error is fixed by T21 with the same label, and
  the S2 merge keeps one copy (N8). `apps/api/src/modules/application/purchase/tracking/tracking.shared.ts:478`
  (`OPERATIONS_OF_TARGET`, no type error) → T7. The lock lists any other error in its hand-off.
- N3 Auto-start reads (T8): one query for the PO items with their production rows, one grouped query for the BR16 averages
  over the RM ids of the PO (`data.md` → Historical production days), then one write per changed row and one
  `createMany` for the change rows. Lock order: the payment's PO row lock (`payment-term.service.ts:103`) is the only lock.
- N4 Estimate (T9): after the page query of `list` (`po.service.ts:444`), one grouped query MIN(`lead_time`) by PO over
  the page PO ids, joined on the PO supplier and the item `rm_id`, `lead_time >= 1` (`flow.md` → Estimated completion).
- N5 Static list routes `GET /production-items` and `GET /deliveries` register before `GET /:poSlug`, as
  `/destination-warehouses` (`tracking.route.ts:53`).
- N6 Production list SQL (T17): one CTE, two tagged-template statements in `readSnapshot` (`flow.md` → PO Tracking list
  query). Category scope comes from `readableCategories` (`tracking.service.ts:166-170`) before paging and totals.
- N7 The shipped quantity is the existing confirmed-shipment sum (`loadFacts`, `tracking.service.ts:248-252`); the list
  SQL computes the same value, and T17 tests both against one fixture.
- N8 Branches: `-s3` forks from the contract SHA, not from `-s2`. Both slices change `tracking.service.ts`,
  `tracking-form.schema.ts`, `tracking-change.ts`, and their tests in different functions. After the S2 PR merges, the
  orchestrator merges `main` into `-s3` with `git merge --no-ff origin/main` (no custom subject) and dispatches any
  conflict to the owning track; then the S3 CODE branch review and QA run on the merged head. Live QA of S3 runs on that head.
- N9 Removed or replaced tests (L234): `tracking-production-dialog.test.tsx` cases for the `Estimasi Selesai` date input
  (planned finish) move to the days cases in T13; `tracking-shipment-sheet.test.tsx` ETA date cases move to T21;
  `tracking-list.test.tsx` paged cases (pager, page in URL) move to the infinite cases of T23. The rules they proved
  (finish not before start, ETA visible, list paging) are covered by the coherence CHECK (T4), the computed estimate
  text (T13, T21), and the sentinel case (T23).

## Amendment S3-A (2026-12-12, user: late or early after the ATA, "Semua", "Ke S3 sekarang", discovery from the workbook)

Adds BR33, BR34, AC46–AC48 (README → Clarifications "S3 amendment"). S3 is stacked on S2 (merge 8d6b84824). Same roster and positions.
The CODE review runs on the delta of these tasks; QA reruns the affected cases with the Haiku live runner.

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Rules | Verification | Depends |
|---|---|---|---|---|---|---|---|---|
| T48 | contract | ARC | shared contract | `packages/shared/src/purchase/tracking/tracking-arrival.ts`, `tracking-arrival.test.ts`, `packages/shared/src/purchase/tracking/tracking.schema.ts`, `tracking.schema.test.ts` | `backend-endpoint`, `backend-testing` | R013, H06, L212 | `cd packages/shared && bun test src/purchase/tracking` (fails first): AC46 dates (2027-04-04 vs 04-07, 04-01, 04-04 → LATE 3, EARLY −3, ON_TIME 0), AC47 (04-05 vs 04-03, 04-08, 04-05), null without either date; enum `PURCHASE_TRACKING_ARRIVAL_STATUS`; optional row fields `finish_deviation_days`, `finish_status` (production items) and `arrival_deviation_days`, `arrival_status` (deliveries). `bun run --cwd packages/shared gate`; `bunx turbo run typecheck --filter=@erp/api --filter=@erp/web` green | T47 |
| T49 | be-s3 | BE | service | `apps/api/src/modules/application/purchase/tracking/tracking.service.ts` (`listProductionItems`, `listDeliveries`), `apps/api/src/test/purchase/tracking/tracking.production-items.test.ts`, `tracking.deliveries.test.ts` | `backend-endpoint`, `backend-testing` | D09, H06 | `bun run --cwd apps/api test src/test/purchase/tracking/` (fails first): AC46 on the production list (three ATAs and no ETA), AC47 on the delivery list (three ATAs), AC48 (legacy ETA without days, ATA one day earlier → EARLY −1); no extra query. `bun run --cwd apps/api typecheck` | T48 |
| T50 | fe-s3 | FE | ui | `apps/web/src/features/purchase/tracking/` (labels, production list cell, delivery column `Ketepatan`, item table cell, shipment card), `apps/web/src/test/purchase/tracking/` | `frontend-ui`, `frontend-design`, `frontend-testing` | DS-W02, DS-G03, FU04, L217 | `bun run --cwd apps/web test:ui src/test/purchase/tracking` (fails first), one case per outcome (L268): AC46 in the production list and the item table — "Selesai · Terlambat 3 hari" (warning), "Selesai · Lebih cepat 3 hari" (success), "Selesai · Tepat waktu" (success), and no finish status without ETA or ATA; AC47 in PO Delivery tab Semua and the shipment card — "Terlambat 3 hari", "Lebih cepat 2 hari", "Tepat waktu", and "-" without ATA; AC48 — a legacy row (ETA, no transit days, ATA one day earlier) shows "Lebih cepat 1 hari"; column header `Ketepatan`; in transit past the ETA "Terlambat N hari". `bun run --cwd apps/web typecheck` | T48 |
| T51 | docs | ARC | docs | `docs/modules/purchase/termin-tracking/`, Postman list descriptions | `module-documentation` | - | BR33, BR34 rows `implemented (S3)`; `postman:validate` | T49, T50 |
| T52 | qa | QA | black box, white box | `docs/qa/2026-12-12-termin-tracking-s3.md` | `frontend-testing`, `backend-testing` | - | BB rows per clause of AC46–AC48; WB rows BR33, BR34; live Haiku rerun of the production finish and a shipment arrival; QA final review round | T51 |

## Amendment S3-B (2026-12-12, user: no calendar; actual = one click; ship date = save day)

Adds BR35, AC49–AC53, A21–A24. Same roster. Contract first (the request removals break the listed callers on purpose; BE and FE fix
them in their first task, as S1 T4).

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Rules | Verification | Depends |
|---|---|---|---|---|---|---|---|---|
| T53 | contract | ARC | shared contract | `packages/shared/src/purchase/tracking/tracking.schema.ts`, `tracking.schema.test.ts` | `backend-endpoint`, `backend-testing` | H06, S10 | `cd packages/shared && bun test src/purchase/tracking` (fails first): production request has `finished` and refuses start and actual dates; shipment requests refuse `shipped_on` (AC52). Shared gate; turbo typecheck lists the caller errors for BE and FE | T52 |
| T54 | be-s3 | BE | service | `apps/api/src/modules/application/purchase/tracking/tracking.service.ts`, `apps/api/src/test/purchase/tracking/`, `apps/api/src/test/qc/incoming/` fixtures, `apps/api/src/test/purchase/po/payment/payment.auto-start.test.ts` | `backend-endpoint`, `backend-testing` | D12, D13, S11 | `bun run --cwd apps/api test src/test/purchase/tracking/ src/test/qc/incoming/ src/test/purchase/po/payment/` (fails first): AC50, AC51 (finish, undo, stage), AC52 (422 for each removed field), AC53 (ship date = today, kept on edit), replay with `finished`, `Batalkan Selesai` sets IN_PRODUCTION, a create WITH documents (server ship date before the document checks) and its QC incoming sync, a frozen instant where the UTC and the Jakarta day differ (ship date and ETA by the Jakarta day); api typecheck | T53 |
| T55 | fe-s3 | FE | form, ui | `apps/web/src/features/purchase/tracking/` (production dialog, shipment sheet, form schemas), `apps/web/src/test/purchase/tracking/` | `frontend-forms`, `frontend-ui`, `frontend-testing` | FS10, DS-O03, DS-W01, L217, L268 | `bun run --cwd apps/web test:ui src/test/purchase/tracking`, `test:logic` (fail first): AC49 (start text, no date input), AC51 (`Tandai Selesai`, `Batalkan Selesai`, status), AC53 (ship date text, no date input), requests never send the removed fields; web typecheck | T53 |
| T56 | docs | ARC | docs | `docs/modules/purchase/termin-tracking/`, Postman bodies | `module-documentation` | - | BR35 implemented; Postman production and shipment bodies; `postman:validate` | T54, T55 |
| T57 | qa | QA | black box | `docs/qa/2026-12-12-termin-tracking-s3.md` | `frontend-testing`, `backend-testing` | - | BB rows AC49–AC53; live rerun at desktop width; QA final round | T56 |

## Amendment S3-C (2026-12-12, user: documents required, ship after production, per-item action)

Adds BR36–BR38, AC54–AC58, A25, A26. No contract change (422 details only). BE and FE run in parallel from the docs commit.

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Rules | Verification | Depends |
|---|---|---|---|---|---|---|---|---|
| T58 | be-s3 | BE | service | `apps/api/src/modules/application/purchase/tracking/tracking.service.ts`, `apps/api/src/test/purchase/tracking/`, `apps/api/src/test/qc/incoming/` fixtures | `backend-endpoint`, `backend-testing` | D12, D13, S11 | `bun run --cwd apps/api test src/test/purchase/tracking/ src/test/qc/incoming/` (fails first): AC54 (422 without document, nothing stored; with document the incoming exists), AC55 (legacy edit refused without a document, then stored with one and the incoming created; a received legacy shipment saves a note), AC56 (unfinished item 422; finished only stored; an item without a production row 422, A25), a refused save uploads no file (A27), one local and one import PO case, destination 422 at `destination_warehouse_slug`, AC57 (stored quantity passes, raise refused), destination required; existing shipment tests updated to finish production and attach a document (list each removed or changed test and the rule it proved, L234); api typecheck | – |
| T59 | fe-s3 | FE | ui, form | `apps/web/src/features/purchase/tracking/` (detail header, item table, shipment sheet, form schema), `apps/web/src/test/purchase/tracking/` | `frontend-forms`, `frontend-ui`, `frontend-testing` | FS10, DS-O03, DS-W01, L217, L268 | `bun run --cwd apps/web test:ui src/test/purchase/tracking`, `test:logic` (fail first): AC58 (Kirim only on finished items with shippable qty, no header action, sheet filled), AC54 field error before submit and from the 422, unfinished items not listed in the sheet (AC56); web typecheck | – |
| T60 | docs | ARC | docs | `docs/modules/purchase/termin-tracking/`, `docs/modules/purchase/shipment-arrival/README.md` (BR2, BR3 superseded note), `docs/modules/purchase/tracking/ui.md` (header action note), Postman descriptions | `module-documentation` | - | BR36–BR38 implemented; `postman:validate` | T58, T59 |
| T61 | qa | QA | black box | `docs/qa/2026-12-12-termin-tracking-s3.md` | `frontend-testing`, `backend-testing` | - | BB rows AC54–AC58; live full flow WO → QC Terima Fisik at desktop width; QA final round | T60 |

## Ownership

| Track | Owner | Worktree / branch | May write | Must not write |
|---|---|---|---|---|
| contract | ARC — Mikael (claude:sonnet) | `Purchase-Flow` / `feature/purchase-termin-tracking-s2` | `apps/api/prisma/schema.prisma`, `apps/api/prisma/migrations/`, `apps/api/src/test/migration/tracking-days.migration.test.ts`, `apps/api/src/test/migration/purchase-tracking.test.ts`, `packages/shared/src/purchase/tracking/`, `packages/shared/src/purchase/po/`. Team mode: ARC keeps these after the lock | `apps/web/`, `apps/api/src/modules/`, other `apps/api/src/test/` paths |
| be-s2 | BE — Mikael (claude:sonnet) | `Purchase-Flow-s2-be` / `feature/purchase-termin-tracking-s2-be` | `apps/api/src/modules/application/purchase/`, `apps/api/src/test/purchase/` | `apps/web/`, `packages/`, `apps/api/prisma/`, `apps/api/src/test/migration/` |
| fe-s2 | FE — Mikael (claude:sonnet) | `Purchase-Flow-s2-fe` / `feature/purchase-termin-tracking-s2-fe` | `apps/web/src/features/purchase/po/`, `apps/web/src/features/purchase/tracking/`, `apps/web/src/test/purchase/po/`, `apps/web/src/test/purchase/tracking/` | `apps/api/`, `packages/` |
| be-s3 | BE — Mikael (claude:sonnet) | `Purchase-Flow-s3-be` / `feature/purchase-termin-tracking-s3-be` | `apps/api/src/modules/application/purchase/tracking/`, `apps/api/src/test/purchase/tracking/`, `apps/api/src/test/qc/incoming/incoming.direct.fixture.ts`, `apps/api/src/test/qc/incoming/incoming.arrival.test.ts` | `apps/web/`, `packages/`, `apps/api/prisma/` |
| fe-s3 | FE — Mikael (claude:sonnet) | `Purchase-Flow-s3-fe` / `feature/purchase-termin-tracking-s3-fe` | `apps/web/src/features/purchase/tracking/`, `apps/web/src/app/(application)/purchase/tracking/`, `apps/web/src/app/(application)/purchase/delivery/`, `apps/web/src/components/layout/sidebar.config.ts`, `apps/web/src/routeTree.gen.ts`, `apps/web/src/test/purchase/tracking/` | `apps/api/`, `packages/` |
| docs | ARC — Mikael (orchestrator session) | `-s2` (T26–T29), `-s3` (T40–T43), after the tracks merge | `docs/modules/purchase/termin-tracking/`, `docs/modules/purchase/tracking/`, `docs/modules/README.md`, `docs/prd/README.md`, `docs/product-context.md`, Postman collection, the plan's ledger | `apps/*/src/`, `packages/` (except T26 and T40) |
| qa | QA — Mikael | `-s2` and `-s3`, after their records commit | `docs/qa/2026-12-11-termin-tracking-s2.md`, `docs/qa/2026-12-11-termin-tracking-s3.md`, their review records, the plan's ledger | `apps/`, `packages/`, `docs/modules/` |

Within one slice no two tracks share a file. Across slices, `be-s2` and `be-s3` both write `tracking.service.ts` and
tracking tests, and `fe-s2` and `fe-s3` both write `tracking-form.schema.ts` and `tracking-change.ts`; N8 merges them. No
permission key is added (`permission-scopes.ts` unchanged). §6.3 wiring: `sidebar.config.ts` and `routeTree.gen.ts`
belong to `fe-s3` only.

## Execution Context

- Execution mode: `1` (Full execution; user, start bundle 2026-12-11: "jangan lupa paralel kerjanya ya")
- Transport: `orca`
- Orchestrator: this session (claude:opus-5-5)
- Doc author: claude:opus-5-5 (this session; SA and ARC = Mikael)
- Doc reviewer: codex:gpt-6-luna, effort high (parallel slices)
- Main executor (contract): ARC = Mikael (claude:sonnet)
- Parallel executors: be-s2 = BE Mikael (claude:sonnet); fe-s2 = FE Mikael (claude:sonnet); be-s3 = BE Mikael (claude:sonnet); fe-s3 = FE Mikael (claude:sonnet)
- Code reviewer: codex:gpt-6-luna, effort medium; parallel slices of at most 5 related files. Fallback: agy:gemini-4-neon-high
- Review cap: 5 per stage
- Finish: push + draft PR + CI check (one PR per slice)
- GitHub tracking: yes
- Team mode: team (`docs/team.md` at `origin/main`)
- Positions: SA=Mikael; ARC=Mikael; BE=Mikael; FE=Mikael; QA=Mikael
- QA report: `docs/qa/2026-12-11-termin-tracking-s2.md` (black box AC16–AC24, AC35, AC36, AC42; white box BR14–BR20, BR29, BR30) and `docs/qa/2026-12-11-termin-tracking-s3.md` (black box AC25–AC34, AC43, AC44; white box BR21–BR28; AB4 tracking part)
- Contract SHA: `a511567f5` (40fe7e077 + CHECK fix)
- Fork SHA (track worktrees start here): `a511567f5`; branch `feature/purchase-termin-tracking-s3` created at it
- Base commit: `861dfa368`
- Environment per track (development database, test database, `REDIS_DB` index, API port, Vite port): Redis `redis-server --port 6384` (no persistence). contract (`Purchase-Flow`): dev `flamboyan_ptt2_contract` (clone of `flamboyan`), test `flamboyan_ptt2_contract_test`, Redis 6384 index 0 / 1, API 3120. be-s2 (`Purchase-Flow-s2-be`): `flamboyan_ptt2_s2be` (clone), `_test`, index 2 / 3, API 3121. be-s3 (`Purchase-Flow-s3-be`): `flamboyan_ptt2_s3be` (clone), `_test`, index 4 / 5, API 3122. fe-s2 (`Purchase-Flow-s2-fe`), fe-s3 (`Purchase-Flow-s3-fe`): Vitest only, Vite 3130 / 3131. Parallel suite (`bun run --cwd apps/api test`): test Redis 6380 with its run lock, one runner at a time, at integration only

## GitHub

Filled by `github-tracking` after the approval.

- Milestone: #79
- Issues: contract #906, be-s2 #907, fe-s2 #908, be-s3 #909, fe-s3 #910, docs #911, qa #912
- Branch cleanup: ask after merge (repo setting off, `POLICY.md`); a `keep` choice is a ledger `cleanup` row

## Ledger

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| self-review SA | – | Mikael (claude:opus-5-5) | – → 1bc58bd0c | README `## Ready` S2–S4 hand-off | pass | every BR14–BR30 has an AC; negative ACs present; elements name sources |
| review-DESIGN | r1 | codex:gpt-6-luna high (slices A, B, C) | 1bc58bd0c | Orca worker-start, review worktree | REVISE (A: no usable finding; B: 1 high, 2 medium accepted; C: 1 medium accepted) | `docs/reviews/2026-12-11-termin-tracking-s2s4-design-r1-{A,B,C}.md` |
| review-DESIGN | r2 | codex:gpt-6-luna high (A full, B and C delta) | a498f51a3 | same | A REVISE (2 high, 1 medium accepted); B APPROVED; C APPROVED | `docs/reviews/2026-12-11-termin-tracking-s2s4-design-r2-{A,B,C}.md` |
| review-DESIGN | r3 | codex:gpt-6-luna high (A delta) | d84aa520e | same | APPROVED (1 low, fixed in df2c66d62) | `docs/reviews/2026-12-11-termin-tracking-s2s4-design-r3-A.md` |
| review-PLAN | r1 | codex:gpt-6-luna high (P1) | d84aa520e | same | REVISE (2 medium accepted) | `docs/reviews/2026-12-11-termin-tracking-s2s4-plan-r1-P1.md` |
| review-PLAN | r2 | codex:gpt-6-luna high (P1 delta) | df2c66d62 | same | APPROVED, 0 open | `docs/reviews/2026-12-11-termin-tracking-s2s4-plan-r2-P1.md` |
| self-review ARC | – | Mikael (claude:opus-5-5) | df2c66d62 | plan checklist; `references/plan-checks.md` (L115 operation enum callers N2, L212 additive lock N1, L246 removals T26/T40, L230 last fe tasks, L290 n/a) | pass | this plan |
| start bundle | – | user (Mikael) | bd9dfd568 | docs + plans + A14–A20 approved; mode 1; executors as the S1 roster | approved | user answer 2026-12-11 |
| contract | T4 phase A | Mikael (claude:sonnet), Orca ctx_e003f2112fe5 | 861dfa368 → (uncommitted) | schema edit; `prisma validate` | checkpoint | migration name `tracking_days` |
| contract | T4 phase B | Mikael (claude:sonnet), Orca ctx_677ed17fade0 | 861dfa368 → 40fe7e077 | `migrate diff` by the orchestrator (4 unintended DROPs removed by the worker); migrate deploy dev + test; test:migration 600 pass; shared bun test 439 pass; shared gate 2439 pass; check:parity 0 error; turbo typecheck api pass, web 3 expected TS2741 (N2) | succeeded | deviation: shared schema edited before its tests (no RED run recorded) |
| contract | T4 fix | Mikael (claude:sonnet), Orca ctx_e0294f6b245a | 40fe7e077 → a511567f5 | coherence CHECKs refuse days without the computed date (worker note b, accepted); RED 2 fail then test:migration 602 pass | succeeded | deviation: the worker used psql on `flamboyan_ptt2_contract_test` (forbidden); the orchestrator dropped and recreated that database and redeployed |
| fan-out | O5 | orchestrator | a511567f5 | worktrees s2-be, s2-fe, s3-be, s3-fe; env per track; migrate deploy; API build | launched | Orca ctx_ec5faf65fe43 (be-s2), ctx_62c33bf678b6 (fe-s2), ctx_980c0b0144c9 (be-s3), ctx_dab47ace9690 (fe-s3) |
| be-s2 | T7–T10 | Mikael (claude:sonnet), Orca ctx_ec5faf65fe43 | a511567f5 → b1802a0ea | tracking 290, payment 115, list-estimate 6 (RED then GREEN each); api gate | checkpoint | 5 low; BE-SEC-01 fixed 52c8d91d1 |
| be-s2 | security continuation | same chain | → 3fdbb5b74 | BE-SEC-05 fixed e288e515a; -02, -03, -04 accepted with reasons; check:security PASS | succeeded | `docs/reviews/2026-12-11-termin-tracking-s2-be-security.md` |
| fe-s2 | T12–T15 | Mikael (claude:sonnet), Orca ctx_62c33bf678b6 | a511567f5 → 523eef515 | logic 345, ui 365/652, web gate, parity, check:security PASS | checkpoint | F1 low rejected for the frontend (flow.md) |
| review-CODE fe-s2 | r1, r2 | codex:gpt-6-luna medium (cli) | 523eef515, 0d6aa49b4 | t2 retried once (wrong path typed by the reviewer) | r1 REVISE (1 medium, 2 low accepted; 1 low rejected) → r2 APPROVED | `docs/reviews/2026-12-12-termin-tracking-s2-code-fe-r1-t{1,2,3}.md`, `…-r2.md` |
| review-CODE be-s2 | r1, r2 | codex:gpt-6-luna medium (cli) | 3fdbb5b74, d92b184d7 | p2, p3 retried (diff read in 150-line chunks, L002) | r1 REVISE (2 medium, 1 low) → r2 APPROVED | `docs/reviews/2026-12-12-termin-tracking-s2-code-be-r1-p{1,2,3}.md`, `…-r2.md` |
| contract | T26 | Mikael (claude:sonnet) | → 258503cc3 | after BE pre-clean b3f32fc1e; post-T26 callers 2ae41f8f3 (BE), 14c67d6a5 (FE) | succeeded | first try stopped on callers (L246 order) |
| docs | T27 | orchestrator (ARC) | → eb1c5b08c | module docs S2 implemented; flow.md candidate rule (no actual finish); product-context vocabulary; PRD; Postman production body; `postman:validate` | pass | L528 (vocabulary after approval) |
| verify | O7 baseline | orchestrator | 230199830 | full verify: all green except test:ui 1 timeout in `qc/sampling-standard-edit.test.tsx` (file alone 70/70, L201 host load) | pass with flake note | `/tmp/purchase-termin-tracking-s2s4/verify-s2-1/` |
| review-CODE branch S2 | r1–r4 | codex:gpt-6-luna medium (cli) | 230199830 → cc438ae35 | k2, k3, k5 accepted (tests 94c5a4385, 1b38bd63a); r3 Q3/Q4 test gap (po-infinite-lists.card.test.tsx); r4 first try BLOCKED unread (L004), narrow delta spec | r4 APPROVED | `docs/reviews/2026-12-12-termin-tracking-s2-code-branch-r{1,2,3,4}*.md` |
| qa | live | Haiku runner + orchestrator | 230199830 → 9e39bf38e | L1–L6; Q3 banner out of view (medium) fixed 588f16260; Q4 card estimate (low) fixed a69bfeb3e | PASS after fixes | `docs/qa/2026-12-12-termin-tracking-s2.md`; lessons L532, L533 |
| self-review BE | T10 | Mikael (claude:sonnet) | 94c5a4385 | backend-security-review checklist; evidence Status PASS; payment + tracking 411 pass | pass | hand-off at the merges into `-s2` |
| self-review FE | T15 | Mikael (claude:sonnet) | cc438ae35 | frontend-security-review checklist; evidence Status PASS; po/components 659 pass | pass | hand-off at the merges into `-s2` |
| self-review ARC | T29 | orchestrator (ARC) | eb1c5b08c | every S2 doc status matches the merged code | pass | - |
| verify | final S2 (branch-finish §2) | orchestrator | cc438ae35 | check:bun, shared gate, api build, api gate, api test (parallel), test:migration 602 pass, parity --strict, web gate, test:ui 4063 pass, web build, check:security PASS (104 files, 2 scopes) | pass | `/tmp/purchase-termin-tracking-s2s4/verify-s2-final/` |
| self-review QA | T32 | Mikael (QA) | a94b7c057 | `docs/qa/README.md` checklist: a BB row per AC clause (AC16–AC24, AC35, AC36, AC42), a WB row per BR (BR14–BR20, BR29, BR30), evidence check, no credential | pass | QA final review next |
| review-QA final S2 | r1–r3 | codex:gpt-6-luna medium (cli) | a94b7c057 → 03f868537 | saved diffs; r1 F1 BR18 WB row; r2 F1 BR18 ATA tests (05ab272c1, FE test); affected suites after the tests: api tracking 293, web tracking ui 367, typecheck api+web exit 0 | r3 APPROVED | `docs/reviews/2026-12-12-termin-tracking-s2-qa-final-r{1,2,3}.md` |
| lessons | close-out S2 | orchestrator | d3f142c77 | `lessons.ts check` | pass | L532 (message after a save in view), L533 (column also on the card); repeats L002/L004/L006 (BLOCKED delta reviews fixed by narrow specs), L201 (test:ui timeout under host load), L074; L530 and L531 are on the S4 branch |
| be-s3 | T16–T19 | Mikael (claude:sonnet), Orca ctx_980c0b0144c9 | a511567f5 → bcbb1bbe0 | shipment-days 16, production-items 25, deliveries 13 (RED then GREEN); tracking + qc 685 pass; conventions, arch, typecheck:heap | checkpoint | 4 low; BE-SEC-04 fixed 157808795, others accepted; deviation: python/sed edits |
| fe-s3 | T21–T25 | Mikael (claude:sonnet), Orca ctx_dab47ace9690 | a511567f5 → 41cab6d9a | logic 385, ui 411, web gate 4842, build, check:security PASS | checkpoint | F1–F3 low fixed (9a1883bcb, 47ae6bfa1, 828926a28); parity allowlist `(application)/purchase/delivery` (b2d25136b, precedent purchase/draft); deviation: python/sed/heredoc edits |
| review-CODE be-s3 | r1 | codex:gpt-6-luna medium (cli) | b3f26828c | q1/q3 retried twice (truncated diffs, whole large files), q2 F1 rejected (tests in q4) | APPROVED | `docs/reviews/2026-12-12-termin-tracking-s3-code-be-r1-q{1,2,3,4}.md` |
| review-CODE fe-s3 | r1, r2 | codex:gpt-6-luna medium (cli) | 10f39d5cb, 55077c7a9 | u2b F1 low, u5 F1 medium accepted | r2 APPROVED | `docs/reviews/2026-12-12-termin-tracking-s3-code-fe-r1-u*.md`, `…-r2.md` |
| contract | T40 | Mikael (claude:sonnet), Orca ctx_3bffb53ca5a6 | → b495e8ff5 | shared gate; callers reported (api 15 TS2353, web 2) | succeeded | post-T40 fixes facf9fa5b (BE), FE omit fix |
| docs | T41 | orchestrator (ARC) | → ce4da87eb | S3 docs implemented; product-context `PO Delivery`; PRD; Postman shipment bodies + two list items; `postman:validate` | pass | L528 |
| review-CODE branch S3 | r1, r2, r2b | codex:gpt-6-luna medium (cli) | ea7e8cac3 → e12d0b886 | m3 F1/F3/F4 + m5 F1 accepted (151988929, 0bfa5fc1b), m3 F2 rejected (flow.md scope); r2 BLOCKED twice unread (L004), narrow delta spec | r2b APPROVED | `docs/reviews/2026-12-12-termin-tracking-s3-code-branch-r*.md` |
| qa | live S3 | Haiku runner + orchestrator | e12d0b886 | L1–L7; L2 rechecked by the orchestrator (table container scroll loads 100, 150 of 277); breadcrumb "ERP ERP" on denial pre-existing | PASS | `docs/qa/2026-12-12-termin-tracking-s3.md` |
| merge | S2 into S3 (N8, user screenshot of the old dialog) | orchestrator + worker ctx_4e41ae35a7b7 | → 8d6b84824 | docs conflicts by ARC; 4 code conflicts by the worker; typecheck api+web, api 465, web logic 410, ui 1091 | clean | S3 stacked on S2; PR base `feature/purchase-termin-tracking-s2` |
| amendment S3-A | discovery + design + plan | orchestrator (SA, ARC) | 2d63bc0de, 415bad129 | workbook formulas and counts (Clarifications); DESIGN+PLAN r1 REVISE (2 medium, 1 low fixed), r2 APPROVED | approved | `docs/reviews/2026-12-12-termin-tracking-s3-amend-design-plan-r{1,2}.md` |
| contract | T48 | Mikael (claude:sonnet) | → 962c04db3 | RED 4 fail → 99 pass; shared gate 2449; parity; typecheck api+web | succeeded | - |
| be-s3 | T49 | Mikael (claude:sonnet) | → ff3220c3f | RED 6 fail → tracking 352 pass; typecheck; conventions | succeeded | - |
| fe-s3 | T50 | Mikael (claude:sonnet) | → 7c422125b | RED 19 fail → ui 452, logic 410; typecheck; verify-greps | succeeded | deviation: one sed -i, one heredoc |
| docs | T51 | orchestrator (ARC) | 6ea592ed4 | BR33, BR34 implemented; Postman list descriptions; `postman:validate` | pass | - |
| review-CODE branch S3 | r3 | codex:gpt-6-luna medium (cli, slices a1–a3) | 309dbbf3b | S2 merge resolutions, T48+T49, T50 | APPROVED, 0 open | `docs/reviews/2026-12-12-termin-tracking-s3-code-branch-r3-{a1,a2,a3}.md` |
| verify | final S3 (branch-finish §2) | orchestrator | 309dbbf3b | check:bun, shared gate, api build, api gate, parity --strict, web gate, test:ui, web build, check:security PASS; api test first 8 fail (benchmark guard: worktree `.env` REDIS_DB 4 = a worker index) → `.env` index 14, api test 10091 pass; test:migration 602 pass | pass after the environment fix | `/tmp/purchase-termin-tracking-s2s4/verify-s3-final2/`, `/tmp/purchase-termin-tracking-s2s4/s3-apitest3.log`; lesson L534 |
| qa | live S3 rerun | Haiku runner + orchestrator | 309dbbf3b | R1–R4 (days form, finish and arrival status, Ketepatan) | PASS | `docs/qa/2026-12-12-termin-tracking-s3.md` |
| self-review BE | T19, T49 | Mikael (claude:sonnet) | ff3220c3f | backend-security-review checklist; evidence Status PASS; tracking 352 pass | pass | hand-off at the merges into `-s3` |
| self-review FE | T25, T50 | Mikael (claude:sonnet) | 7c422125b | frontend-security-review checklist; evidence Status PASS; tracking ui 452, logic 410 | pass | hand-off at the merges into `-s3` |
| self-review ARC | T43 | orchestrator (ARC) | 6ea592ed4 | every S3 doc status matches the merged code (BR21–BR28, BR33, BR34) | pass | - |
| self-review QA | T46 | Mikael (QA) | d7992b292 | `docs/qa/README.md` checklist: BB per AC clause (AC25–AC34, AC43, AC44, AC46–AC48), WB per BR (BR21–BR28, BR33, BR34), no credential | pass | QA final review next |
| lessons | close-out S3 | orchestrator | 17eee5d87 | `lessons.ts check` | pass | L534 (development REDIS_DB outside the worker indexes); repeats L002/L004/L006, L246 (T40 caller order) |

| review-QA final S3 | r1 | codex:gpt-6-luna medium (cli) | f34373a95 | saved diffs | APPROVED, 0 open | `docs/reviews/2026-12-12-termin-tracking-s3-qa-final-r1.md` |
| user | S3-B request | user | - | screenshots 2026-12-12 | - | "kenapa masih menggunakan Calendar? … tanpa user input calendar"; answers: start = payment day, actual = one click, ship date = save day |
| review-DESIGN+PLAN S3-B | r1–r3 | codex:gpt-6-luna high (cli) | a0177fdc7, 9bff10bbb, e6200cd35 | saved diffs | r1 REVISE (F1–F4 medium), r2 REVISE (F2, F3 plan text), r3 APPROVED | `/tmp/purchase-termin-tracking-s2s4/code/s3b-dp-r{1,2,3}` |
| contract | T53 | claude:sonnet (orca) | 5e418b18c | `bun test src/purchase/tracking`, shared gate | RED 4 fail → GREEN 102; caller errors listed for BE/FE | succeeded |
| be-s3 | T54 | claude:sonnet (orca) | 8ccebc59d | tracking, qc incoming, payment tests | 838 pass; no separate RED for the new test file (caller breakage was the red signal) | succeeded; deviation recorded, no lesson (L028 repeat) |
| fe-s3 | T55 | claude:sonnet (orca) | 80333bc33 | test:ui 461, test:logic 413, typecheck | RED 25 ui / 39 logic → GREEN | succeeded |
| review-CODE branch S3 | r4 | codex:gpt-6-luna medium (cli) | 7fef9ba97 | saved diffs b, f | b APPROVED (removed client-date tests obsolete under BR35, L234 check); f REVISE F1 medium | `docs/reviews/2026-12-12-termin-tracking-s3-code-branch-r4-{b,f}.md` |
| verify | S3-B baseline | orchestrator | 7fef9ba97 | api test, web test:ui purchase, turbo typecheck | api 10107/0, web 1320, tsc 0 | pass |
| fe-s3 | S3-B fix F1 | claude:sonnet (orca) | 2142fbd11 | test:ui 463, test:logic 414, typecheck | RED 1+1 → GREEN | succeeded |
| review-CODE branch S3 | r5 (delta f) | codex:gpt-6-luna medium (cli) | 7bd0c59b4 | saved diff | APPROVED | `docs/reviews/2026-12-12-termin-tracking-s3-code-branch-r5-f.md` |
| verify | S3-B final | orchestrator | 7bd0c59b4 | web gate, web test:ui (full) | gate 4873 + 11, ui 4161, exit 0; api unchanged since 7fef9ba97 | pass |
| docs | T56 | orchestrator | 6f342246e | `postman:validate` | BR35 implemented; Postman bodies without client dates | pass |
| qa | T57 | orchestrator (QA) | this commit | live desktop R5–R8 | BB31–BB38, WB10 PASS | `docs/qa/2026-12-12-termin-tracking-s3.md` |
| review-QA final S3 | r3 (S3-B) | codex:gpt-6-luna medium (cli) | ab70cde87 | saved diff | APPROVED, 0 open | `docs/reviews/2026-12-12-termin-tracking-s3-qa-final-r3.md` |
| user | S3-C request | user | - | full-flow dry run 2026-12-12 | - | "kalau memang harus ada Dokumen ya kena validate dong"; Kirim beside the production edit; ship only after Siap kirim |
| review-DESIGN+PLAN S3-C | r1–r2 | codex:gpt-6-luna high (cli) | 0d9bb681b, 507668a4d | saved diffs | r1 REVISE (F1, F2 medium, F3 low), r2 APPROVED | `/tmp/purchase-termin-tracking-s2s4/code/s3c-dp-r{1,2}` |
| be-s3 | T58 | claude:sonnet (orca) | 7f3b64d18 | tracking, qc incoming, payment tests | RED 90 fail (old tests on the new guards) → GREEN 850; new BR36/BR37 tests no separate RED | succeeded; L028 repeat, no lesson |
| fe-s3 | T59 | claude:sonnet (orca) | a1ba3250f | test:ui 474, test:logic 420, gate 4879 | RED 37 ui / 7 logic → GREEN | succeeded; one sed -i on a test file disclosed (reviewed r6) |
| review-CODE branch S3 | r6 | codex:gpt-6-luna medium (cli) | f7e4ff35a | saved diffs b, f | b APPROVED; f REVISE F1 medium (Kirim without document keys) | `docs/reviews/2026-12-12-termin-tracking-s3-code-branch-r6-{b,f}.md` |
| verify | S3-C baseline | orchestrator | f7e4ff35a | api test, web test:ui, turbo typecheck | api 10119/0, web 4172, tsc 0 | pass |
| fe-s3 | S3-C fix F1 | claude:sonnet (orca) | 34f86b704 | test:ui 479, test:logic 420, typecheck | RED 3 → GREEN | succeeded |
| review-CODE branch S3 | r7 (delta f) | codex:gpt-6-luna medium (cli) | 67e970c31 | saved diff | APPROVED | `docs/reviews/2026-12-12-termin-tracking-s3-code-branch-r7-f.md` |
| verify | S3-C final | orchestrator | 67e970c31 | web gate, web test:ui (full) | gate 4879 + 11, ui 4177, exit 0; api unchanged since f7e4ff35a | pass |
| docs | T60 | orchestrator | a5c6a67a9 | `postman:validate` | BR36–BR38 implemented; shipment-arrival BR2/BR3 superseded note; tracking ui note | pass |
| qa | T61 | orchestrator (QA) | this commit | live full flow R9–R11 (WO → QC Terima Fisik) | BB39–BB44, WB11 PASS; Q5–Q7 | `docs/qa/2026-12-12-termin-tracking-s3.md` |
| review-QA final S3 | r4–r5 (S3-C) | codex:gpt-6-luna medium (cli) | 1aecc786b, 30a511c62 | saved diffs | r4 REVISE (F1–F3 medium, L268 rows per clause), r5 APPROVED | `docs/reviews/2026-12-12-termin-tracking-s3-qa-final-r{4,5}.md` |
| merge | #919, #920 without ci-ok | user | - | - | - | User 2026-12-12: "Merge tanpa CI (keputusan Anda)"; CI never ran (draft PRs, billing). Local evidence: api 10119/0, web gate 4879 + test:ui 4177, CODE r7 + QA final r5 APPROVED. Order #919 → retarget #920 → #920 |
| verify | after merge of main (S2 #919) | orchestrator | 3394dd06c | api test, api gate, web gate, web test:ui | api 10120/0, api gate 0, web gate 4879 + 11, ui 4179; BR18 S2 tests moved to BR35 (2f7664feb, 428e91f62) | pass |
| gate | check:plan-gate | orchestrator | e46b3becf | `bun run check:plan-gate` | exit 1 on b495e8f, ce4da87, e6d579e: false positive — the approval commit 861dfa368 is their ancestor and reached main with #919, outside the scanned range; security PASS, parity 0/0, commit-msg 103 ok | accepted, merged |
