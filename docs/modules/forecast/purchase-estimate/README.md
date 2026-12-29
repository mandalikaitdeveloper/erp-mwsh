# Estimasi Pembelian (PPIC purchase estimate) and the legacy Kandidat WO take-down

Status: implemented (docs/plans/2026-12-29-ppic-purchase-estimate.md). Open release item: the production clone rehearsal (see [Release runbook](#release-runbook))
Owner modules: backend `apps/api/src/modules/application/forecast/` (new report) and `apps/api/src/modules/application/purchase/po/candidates/` (take-down), contract `packages/shared/src/forecast/`, frontend `apps/web/src/features/forecast/` and `apps/web/src/features/purchase/po/candidates/`
Base path: `/api/app/forecast/recommendation/unit/purchase-estimate` (read); removed paths in [api.md](api.md#removed-endpoints)
Plans: [`docs/plans/2026-12-29-ppic-purchase-estimate.md`](../../../plans/2026-12-29-ppic-purchase-estimate.md)

## Purpose

PPIC needs a printed purchase estimate per Recommendation unit and month for the budget approval of PPIC, Manager SC, and
Direktur/CSCO. The old print lived on the Purchase page "Kandidat WO Lama", which only serves units of the old flow. This job
moves the estimate to a PPIC page "Estimasi Pembelian", moves the open WOs of the old flow into the Recommendation approval
flow, and takes down the old page and its six candidate keys.

## Problem and impact

- **Problem.** The purchase estimate with prices, totals, and signatures exists only in `candidates-print.ts`, on the page
  "Kandidat WO Lama" (`/purchase/candidates`). That page shows unfinished legacy units only (draft-po-management BR17), so for
  every unit of the new flow PPIC has no priced estimate and no print. The tab "Total Pembelian" on the Recommendation unit panel
  shows quantities only (`recommendation.schema.ts:550-575`). The old page keeps 683 open WOs of the old flow alive (Mandalika 355,
  months 2026-10 to 2026-12; Performance 328, months 2026-04 to 2026-12; `docs/qa/2026-12-28-purchase-draft-po-core.md:213`),
  and no rule closes them (draft-po-management README challenge 2).
- **Who.** PPIC (prepares and prints), Manager SC (acknowledges), Direktur/CSCO (approves the budget on paper), Purchase (buys
  through Draft POs).
- **Outcome.** PPIC opens "Estimasi Pembelian" in the PPIC sidebar group, picks a month and a unit, reads the priced WO rows,
  and prints the budget approval with the signatures of that unit. The old WOs follow the Recommendation submit and approve. The
  old page, its endpoints, and its six keys are gone.
- **Success signal.** A print of an APPROVED unit shows the level-1 and level-2 signers of that unit; `/purchase/candidates`
  answers not found; no role holds a candidate key; every unfinished legacy unit is a DRAFT unit of the new flow.
- **Non-goals.** No price edit on the report (the price stays in the supplier master and on the Draft PO). No new approval step
  for the budget (the signatures are wet on paper, recommendation BR23). No change to the tab "Total Pembelian" of the unit panel.
  No category filter (Fragrance / Import / Local): the scope is the unit. No PU6 (Purchase Request Local, issue #1217).
- **Affected modules and data.** `forecast` (new report read, Recommendation units and sign-offs), `purchase/po/candidates`
  (removal), `rbac` (one new key, six keys removed), `recommendation_legacy_units`, `rm_work_orders`, `po_work_order_allocations`,
  `item_suppliers`, `exchange_rate_history`, `roles.permissions`.

## Codebase findings

Exists:
- Old print: `apps/web/src/features/purchase/po/candidates/candidates-print.ts`. 9 columns (# / SKU / Nama / Supplier / Kuantitas
  WO / Min. Order / Harga/Unit / Estimasi / Status WO, `:140-148`), one row per WO, grand total per currency with "Setara IDR"
  (`:121-133`), "Subtotal Estimasi (harga terlihat)" when prices are missing (`:154`; `candidates.totals.ts:112-117`), grayscale
  A4 landscape (`:166-217`), "Cetak terpilih" with a partial note (`candidates-card.tsx:68`).
- Price source of the old print: the preferred `item_suppliers` row (`unit_price`, `currency`, `min_buy`;
  `candidates.service.ts:434-439`). Line estimate = WO quantity × unit price (`candidates.totals.ts:49-50`). Both quantities are
  in the item unit (`candidates.service.ts:492`). Rate: the WO approval snapshot `rm_work_orders.exchange_rate_history_id`
  (`schema.prisma:1160-1161`), else the live master rate (`candidates.totals.ts:64-86`). The IDR total is empty when one foreign
  rate is missing (`candidates.totals.ts:119-159`).
- Price visibility today: only `purchase:po:<category>:read` reads prices of the new flow (`candidates.service.ts:93-97`, S05).
  PPIC with forecast keys reads no price.
- Recommendation print signatures (recommendation-approval BR23): "Dibuat Oleh" = level-1 signature, "Diketahui Oleh" = level-2
  signature or empty confirmation, "( Direktur / CSCO )" without a signer. Primitives: `apps/web/src/lib/utils/print-signature.ts`
  (`signerBox :87`, `printSignatureBoxes :107`, `DIRECTOR_CAPTION :13`).
- Unit content: `sign-off-content.shared.ts:144-197` (RM group by planning group, Prodev by Projection, Discontinue by source;
  `item_id IS NOT NULL`, same month and year). Unit kinds and keys: `schema.prisma:3478-3489`.
- Legacy set and finished rule: `recommendation_legacy_units` (`schema.prisma:1257-1273`); finished when every WO is fully
  allocated (`recommendation-legacy-guard.shared.ts:25-42`, recommendation BR27). RM_GROUP legacy units come from
  `bun run --cwd apps/api recommendation:legacy-backfill` (recommendation-approval data.md step 2.3).
- Cutover state: the PU1 migration `20261230000100_recommendation_approval` is on `staging` and not on `main`
  (`git ls-tree origin/main`, 2026-12-29). Production has not run the cutover yet; the staging server may have.
- Revision precedent (recommendation BR16): a revision ends the sign-offs (history kept), sets approved WOs back to DRAFT with a
  `RESET` change row, keeps allocations, and the next approve creates Draft PO lines only above the allocated quantity. PU3
  changes the floor to allocations on non-draft POs.
- Six candidate keys: `purchase:po:{fragrance,import,local}:{candidate-approve,candidate-correction}`
  (`packages/shared/src/rbac/permissions.ts:164-192`). Users besides the legacy page: Forecast RM WO approve and correction
  (`rm-forecast.route.ts:111-112`), approve-bulk from the Recommendation page (`forecast/rm/use.recommendation-bulk.ts`), the
  "Diketahui" approver sign-off (`sign-off.approver.shared.ts:19-21`, the RM, Prodev, and Discontinue `sign-off.route.ts`). Each
  of these calls the legacy guard first (recommendation BR27). Seed: `apps/api/prisma/seed.ts:151,161`.
- Web files of the candidates folder that other features import: `candidates.queries.ts` (`candidatesKeys`, 9 importers),
  `candidates.service.ts`, `use.candidates.ts`, `candidates.bulk.ts`, `components/bulk-approve-dialog.tsx`. The rest serve the
  legacy page only. The shared contract `packages/shared/src/purchase/po/candidates/candidates.schema.ts` has API users outside
  the candidates folder (`rm-forecast.*`, `prodev-projection.shared.ts`, `suppliers.schema.ts`).
- Key grant precedent: `20261231050200_purchase_payment_read_key/migration.sql:4-11` (`array_append` for holders of a related
  key, idempotent). Key removal precedent: `20261214120000_remove_handover_role_permissions/migration.sql:5-11` (keeps key
  order; the role save refuses keys outside the registry). New key checklist: `permissions.ts` CATALOG, `permission-levels.ts`,
  `permission-dependencies.ts`, web `permission-scopes.ts`, migration test.
- Provisioning of `forecast:rm:submit` and `forecast:rm:approve`: manual in the RBAC editor by the release runbook, no migration
  (`docs/modules/forecast/recommendation-approval/api.md:52-58`).
- PPIC sidebar group: `apps/web/src/components/layout/sidebar.config.ts:207-318`. Old sidebar item "Kandidat WO Lama":
  `:375-381`.
- Report with a period filter and print to copy: `/forecast/sales-analytics` (paged `DataTable`). Table report toolbar:
  `docs/modules/table-reports.md`.

Practice:
- Practice: a budget estimate states its price basis and date, and marks itself as an estimate, because the final PO price can
  differ (old note `CANDIDATE_RATE_ESTIMATE_NOTE`, `candidates.totals.ts:103`). Source: the old print, accepted by the user in
  this discovery.
- Practice: retire an old path only after its open work has a new path (Strangler Fig; Martin Fowler,
  https://martinfowler.com/bliki/StranglerFigApplication.html). Applied: the open legacy WOs move into the new flow before the
  page and keys go.
- Practice: a print of a document uses neutral grayscale, A4 landscape, repeating headers, and a three-column signature block
  (`docs/DESIGN.md` DS-P01, `:890-897`).

Not found: a manual close of a WO or a legacy unit; a priced read for forecast keys.

Recommendation: build the report in `forecast` as a read for the new key, reuse the old print layout and the recommendation
BR23 signatures, move unfinished legacy units with the revision mechanics of recommendation BR16, then remove the legacy page,
endpoints, and keys.

## Actors and permissions

| Actor | Can | Permission key | Scope (S05) | Status |
|---|---|---|---|---|
| PPIC | Open "Estimasi Pembelian", read prices, export CSV, print | `forecast:rm:purchase-estimate:read` | every unit | implemented |
| Manager SC | Same as PPIC | `forecast:rm:purchase-estimate:read` | every unit | implemented |
| PPIC | Change WO quantities of a moved unit and submit it (existing) | `forecast:rm:submit` | every unit | existing |
| Manager SC | Approve a moved unit (existing) | `forecast:rm:approve` | every unit | existing |
| Purchase | Continue the Draft POs that the approve creates (existing) | `purchase:po:<category>:*` | category | existing |
| Any holder of a candidate key | Nothing after the release: the six keys are removed | — | — | implemented |

A system position passes every permission check. Do not use it to show a 403 or a hidden control.

## Scope

In scope:
- PPIC page "Estimasi Pembelian" with filters month and unit, priced WO rows, totals, CSV, and print.
- One new read key, granted by migration and by the release runbook.
- One release step that moves every unfinished legacy unit into the new flow.
- Removal of the page "Kandidat WO Lama", its redirect routes and sidebar item, every old endpoint of recommendation BR27, the
  read `GET candidates/<category>`, and the six candidate keys from the registry and from every role.

Out of scope:
- A price or quantity edit on the report: the Recommendation and the Draft PO own them.
- A category report (Fragrance / Import / Local): the user chose the unit scope (Session 2026-12-29).
- The tab "Total Pembelian" of the unit panel: unchanged.
- A manual close of a WO: PPIC lowers a WO quantity to its allocated floor instead (BR11).

## Business rules

| ID | Rule | Source | Enforced in | Status |
|---|---|---|---|---|
| BR1 | The page "Estimasi Pembelian" sits in the PPIC sidebar group. It opens only for a holder of the new key; the API answers 403 without it. | user 2026-12-29 (R1 Q1, R2 Q3) | route + API + sidebar | implemented |
| BR2 | The page filters by one month (month and year) and one Recommendation unit: an RM planning group (FFO, FP Import, FP Local, Kertas Tester), a Prodev Projection, or Discontinue. The default is the current month and the first unit. | user 2026-12-29 (R2 Q2); recommendation BR1; `candidates.legacy-search.ts:22-25` | contract + UI | implemented |
| BR3 | The rows are the APPROVED WOs with quantity above 0 of the unit and month, one row per WO, with the unit content rules of `sign-off-content.shared.ts:144-197`. Each row shows the WO quantity and unit, the allocated quantity (sum of allocated − cancelled), and the remaining quantity. | user 2026-12-29 (R1 Q2) | service | implemented |
| BR4 | The price of a row is the current preferred `item_suppliers` row of the item: unit price, currency, and minimum order. The row estimate is WO quantity × unit price in that currency. A row without a preferred supplier shows "Belum ada harga" and has no estimate. The page and the print state that the price is an estimate from the supplier master. | user 2026-12-29 (R1 Q2 of round 0: "Harga master supplier"); `candidates.service.ts:434-439`; `candidates.totals.ts:49-50` | service + UI | implemented |
| BR5 | The total is one sum per currency plus "Setara IDR". The IDR value of a row uses the rate snapshot of its WO approval, else the latest master rate. When a foreign rate is missing, "Setara IDR" is empty and the page shows "Kurs <currency> belum tersedia". When a row has no price, the total title is "Subtotal Estimasi" with the count of rows without a price. | `candidates.totals.ts:64-86,112-159` | service + UI | implemented |
| BR6 | The print is A4 landscape, grayscale, with the unit, the month, the table, the totals, the estimate note, and three signature boxes: "Dibuat Oleh" = the active level-1 signature of the unit, "Diketahui Oleh" = its level-2 signature, "Disetujui Oleh" = "( Direktur / CSCO )" without a signer. | user 2026-12-29 (R1 Q4, R2 Q2); recommendation BR23; DS-P01 | UI | implemented |
| BR7 | A finished legacy unit (BR12) shows the label "Alur lama". Its APPROVED WOs are rows as in BR3. Its print has empty "Dibuat Oleh" and "Diketahui Oleh" boxes with the captions "( PPIC )" and "( Manager SC )" for wet signatures. | user 2026-12-29 (R3 Q1) | service + UI | implemented |
| BR8 | The table toolbar has CSV and Print of the visible columns (`docs/modules/table-reports.md`). The CSV is formula-safe (ADR 0024). | user 2026-12-29 (R2 Q4) | UI | implemented |
| BR9 | A unit that is not APPROVED (DRAFT, WAITING_APPROVAL, REVISION_REQUIRED, CONFIRMED_EMPTY) has no rows. The page shows the stage and the reason "Unit belum disetujui Manager SC"; CSV and Print are disabled with that reason. | derived from BR3 (approved WOs only) and BR24 of recommendation-approval (a disabled button shows its reason) | UI | implemented |
| BR10 | The new key reads every unit and every price on this page. A migration grants it to each role that holds `forecast:rm:submit` or `forecast:rm:approve`, once and idempotent. The release runbook grants it together with those two keys in the RBAC editor. | user 2026-12-29 (R1 Q3); `20261231050200_purchase_payment_read_key`; recommendation-approval `api.md:52-58` | migration + runbook | implemented |
| BR11 | At the release, every unfinished legacy unit (recommendation BR27) becomes a unit of the new flow at stage DRAFT: its active old sign-offs end (history kept), each APPROVED WO returns to DRAFT with a `RESET` change row, and allocations stay. PPIC then changes WO quantities by the rules of a revision: a WO with an open allocation on a PO in `PENDING_APPROVAL`, `ORDERED`, or `PARTIALLY_RECEIVED` stays locked (409 `WORK_ORDER_LINKED_TO_PO`, PU3 BR13) until the Approver PO returns that PO to Revisi or cancels its open quantity (PU3 BR23); every other WO may go down to its floor (recommendation BR16 as changed by PU3), for example to 0 for a stale need. PPIC submits, and Manager SC approves. The approve creates Draft PO lines only above the allocated quantity. | user 2026-12-29 (R1 Q1, R2 Q1); recommendation BR16 | release step + service | implemented |
| BR12 | A finished legacy unit stays unchanged as read-only history. It needs no submit, and the Recommendation screen shows it with the label "Alur lama" and no action. | user 2026-12-29 (R3 Q1) | service + UI | implemented |
| BR13 | The move of BR11 runs once and is idempotent: a second run changes no row. It never deletes a WO, an allocation, a PO, or a sign-off. It works both when the PU1 cutover already ran (staging server) and when it did not (production). It is rehearsed on a production clone before the release. | production DB never reset (project memory); recommendation BR20 (R17) | release step | implemented |
| BR14 | The page "Kandidat WO Lama", its redirect routes, and its sidebar item are removed; `/purchase/candidates` shows the not-found page. Every old endpoint of recommendation BR27 and the read `GET candidates/<category>` are removed. | user 2026-12-29 (R1 Q1 of round 0, R1 Q1); draft-po-management BR16, BR17 | route + API | implemented |
| BR15 | The six candidate keys leave the registry and every role, in one data migration that keeps the order of the other keys and is idempotent. | draft-po-management BR16; `20261214120000_remove_handover_role_permissions` | migration + registry | implemented |
| BR16 | The release step leaves the Draft POs that the old "Tambah ke PO" created unchanged with their lines and allocations; Purchase continues them in the PO flow. After the move, the first approve of the moved unit adjusts them like every draft allocation of the unit (PU3 BR16, BR17). | recommendation BR28; draft-po-management BR1 | none (existing) | implemented |
| BR17 | The move writes one history event per moved unit ("Dipindahkan dari alur lama") with the time and the release actor, on the unit history of the Recommendation screen. | recommendation BR22, BR25; S02 | release step | implemented |

### Rule changes of other modules

- recommendation-approval BR20: "A legacy unit never moves to this flow" changes. An unfinished legacy unit moves at the release
  of this job (BR11); a finished one stays (BR12).
- recommendation-approval BR21 and BR27: the Kandidat WO read and the old endpoints are removed (BR14). The finished-legacy
  read-only display stays (BR12).
- draft-po-management BR16 and BR17, AC19: this job is the Q38 chore. AC19 (403 for a candidate key) becomes "the key no longer
  exists" (BR15).

## Acceptance criteria

| ID | Rule | Given / when / then | Screen | Covered by |
|---|---|---|---|---|
| AC1 | BR1 | Given a PPIC role with the new key, when the user opens the PPIC sidebar group, then the item "Estimasi Pembelian" shows and opens the page. | `/forecast/purchase-estimate` | UI test |
| AC2 | BR1 | Given a token with `forecast:rm:read` and without the new key, when it calls the report read, then 403; the sidebar item is hidden and the route guard redirects. | `/forecast/purchase-estimate` | route test + UI test |
| AC3 | BR2 | Given no search params on 2027-01-15, when the page opens, then the month is January 2027 and the unit is FFO. | `/forecast/purchase-estimate` | logic test |
| AC4 | BR3 | Given an APPROVED unit FFO January 2027 with WOs A (10,000 PCS, APPROVED), B (200 KG, APPROVED), and C (quantity 0), when PPIC reads it, then 2 rows show (A and B). | `/forecast/purchase-estimate` | service test |
| AC5 | BR4, BR5 | Given WO A 10,000 PCS with preferred price Rp1,500 IDR and WO B 200 KG with preferred price USD 12.50 and a WO snapshot rate USD 16,250, then A estimates Rp15,000,000, B estimates USD 2,500.00 = Rp40,625,000, and "Setara IDR" is Rp55,625,000. | `/forecast/purchase-estimate` | service test |
| AC6 | BR4, BR5 | Given WO D whose item has no preferred supplier in the same unit as A and B, then row D shows "Belum ada harga" and the title reads "Subtotal Estimasi" with 1 row without a price; the sums stay as AC5. | `/forecast/purchase-estimate` | service test |
| AC7 | BR5 | Given WO E with price CNY 100 and quantity 10, no WO snapshot, and no CNY master rate, then "Setara IDR" is empty and "Kurs CNY belum tersedia" shows. | `/forecast/purchase-estimate` | service test |
| AC8 | BR5 | Given WO B with snapshot rate 16,250 and a live USD rate of 16,400, then B uses 16,250. | `/forecast/purchase-estimate` | service test |
| AC9 | BR6 | Given unit FFO January 2027 signed at level 1 by "Rina (PPIC)" and at level 2 by "Budi (Manager SC)", when PPIC prints, then "Dibuat Oleh" shows Rina, "Diketahui Oleh" shows Budi, "Disetujui Oleh" shows "( Direktur / CSCO )". | `/forecast/purchase-estimate` (print) | logic test + visual |
| AC10 | BR7, BR12 | Given a finished legacy unit FP Local November 2026, when PPIC opens it, then the label "Alur lama" shows, its APPROVED WOs are rows, and the print has empty boxes "( PPIC )" and "( Manager SC )". | `/forecast/purchase-estimate` (screen and print) | service test + visual |
| AC11 | BR8 | Given a row whose item name starts with "=", when PPIC exports CSV, then the cell is written formula-safe and the CSV holds the visible columns only. | `/forecast/purchase-estimate` (CSV) | logic test |
| AC12 | BR9 | Given unit FP Import January 2027 at WAITING_APPROVAL, when PPIC opens it, then no rows show, the text "Unit belum disetujui Manager SC" shows, and CSV and Print are disabled with that reason. | `/forecast/purchase-estimate` | UI test |
| AC13 | BR10 | Given role PPIC with `forecast:rm:submit`, role Manager SC with `forecast:rm:approve`, and role Gudang with neither, when the migration runs twice, then PPIC and Manager SC hold the new key once and Gudang is unchanged. | - | migration test |
| AC14 | BR11 | Given an unfinished legacy unit FP Local November 2026 with WO A 1,000 APPROVED and 400 allocated on an ORDERED PO, when the release step runs, then the unit is DRAFT, WO A is DRAFT with a `RESET` row, and the allocation of 400 stays. | - | script test |
| AC15 | BR11 | Given AC14 after the move, with the 400 on the ORDERED PO still open and WO B of 500 PCS in the same unit without allocation, when PPIC sets WO A to 400, then 409 `WORK_ORDER_LINKED_TO_PO` names the PO number; when PPIC sets WO B to 0, then it saves. | `/forecast/rm` unit panel | service test |
| AC16 | BR11 | Given AC14 after the move with WO A at 1,000, when PPIC submits and Manager SC approves, then one Draft PO line of 600 is created for WO A. | `/forecast/rm` unit panel | service test |
| AC17 | BR11, BR17 | Given a legacy unit with an active old maker sign-off, when the release step runs, then the sign-off ends, stays in history, and the unit history shows "Dipindahkan dari alur lama". | `/forecast/rm` unit panel, tab Riwayat | script test |
| AC18 | BR13 | Given the release step already ran, when it runs again, then no row changes; the counts of WOs, allocations, POs, and sign-offs are equal before and after the first run. | - | script test + rehearsal |
| AC19 | BR13 | Given a database where the PU1 cutover did not run, when the release runs, then every unfinished legacy unit is a DRAFT unit of the new flow, and every finished legacy unit stays read-only legacy history (BR12). | - | script test + rehearsal |
| AC20 | BR14 | Given any user, when the browser opens `/purchase/candidates`, then the not-found page shows; when a client calls `POST /api/app/purchase/po/candidates/fragrance/work-order/approve-bulk`, then 404. | `/purchase/candidates` (not-found page) | route test + UI test |
| AC21 | BR15 | Given role Purchase with `purchase:po:local:read`, `purchase:po:local:candidate-approve`, `purchase:po:local:write`, when the migration runs, then the role holds `purchase:po:local:read`, `purchase:po:local:write` in that order, and the RBAC editor saves the role. A role save that still sends a removed key answers 422 (existing behavior, `role.route.test` AC17). | - | migration test |
| AC22 | BR16 | Given a legacy Draft PO with a line allocated 200 to WO A, when the release step runs, then the draft, its line, and its allocation are unchanged. | - | script test |

QA scope: report needed: black box AC1–AC22, white box BR1–BR17.

## Abuse cases

| ID | Case | Attack | Expected result | Rule | Test | Status |
|---|---|---|---|---|---|---|
| AB1 | Price read without the key | A token with only `forecast:rm:read` calls the report read | 403; no price in any other forecast read | S01, S05 | route test | implemented |
| AB2 | Invalid filter | Query with month 13, a unit key outside the enum, or an unknown Projection id | 400 on the field (unknown Projection: 404) | S03 | route test | implemented |
| AB3 | CSV formula injection | An item or supplier name starts with `=`, `+`, `-`, or `@` | The cell is escaped (ADR 0024) | S18 | logic test | implemented |
| AB4 | Cross-scope read | A key holder reads any unit | Allowed: the key scope is every unit (Actors table); no organization scope exists (S09) | S05 | route test | implemented |
| AB5 | Release step twice or in parallel | Two runs of the move start together | One run moves; the other changes nothing (lock, idempotent) | D14, R17 | script test | implemented |
| AB6 | Old key still sent | A client keeps calling an old endpoint with a candidate key | 404 (route removed); the key exists in no role | BR14, BR15 | route test | implemented |

## Design choices

Each choice applies a decision of the discovery or the default that the code supports. None changes a BR or AC text.
Screen choices U1–U16 are in [ui.md](ui.md#screen-design-decisions). Status of every choice: `implemented (docs/plans/2026-12-29-ppic-purchase-estimate.md)`.

| ID | Choice | Options considered | Decision | Reason | Rule IDs |
|---|---|---|---|---|---|
| D1 | Page place | a tab in the unit panel; a child of "Forecast RM"; an own page | own route `/forecast/purchase-estimate`, sidebar group PPIC after "Discontinue", feature folder `apps/web/src/features/forecast/recommendation/purchase-estimate/` | user R1 Q1, BR1; one answer sets module, route, menu, and key | L237, FA01 |
| D2 | Read owner and path | a new folder `forecast/purchase-estimate/`; the Purchase module; the Recommendation folder | `GET /api/app/forecast/recommendation/unit/purchase-estimate` in `forecast/recommendation/`, new file `recommendation.purchase-estimate.shared.ts` | the folder owns the unit state, the unit read, and the snapshot wrapper; a new folder would import them across features; `forecast/` owns the units | A01, A02 |
| D3 | Unit options | a second read; `GET units` (needs `forecast:rm:approve`); options in the same read | the read returns `unit_options` of the month | one read per filter change; PPIC needs no Prodev key; the key reads every unit | AB4, S05, D09 |
| D4 | Key | reuse `forecast:rm:submit`/`:approve` as `unit/purchase-totals` does; `forecast:rm:purchase-estimate` | `forecast:rm:purchase-estimate:read`, level `view`, depends on `forecast:rm:read`, own scope entry; grant migration M3 and the runbook line | user R1 Q3 (a new key); the last segment `read` gives the level `view` by default | BR10, S01, L339 |
| D5 | Money | compute in the browser (old page); compute on the server | the server computes each row estimate, IDR value, and total in `Prisma.Decimal`, half up to 2 decimals per row; totals are sums of the rounded rows; JSON numbers after a safe-integer check; `round2` moves to `apps/api/src/lib/` | the printed rows add up to the printed total; prices are authority data | S10, D07, FD09, A08, L373 |
| D6 | Rate | one rate per currency; per row | per row: the WO approval snapshot, else the latest master row (`getLatest` rule), with source, date, and stale flag | the rule of the old print (`candidates.totals.ts:64-86`) | BR5 |
| D7 | Rows and signers | always show rows; rows only for approved units | `rows_state` `AVAILABLE` for an APPROVED new-flow unit and a finished legacy unit, else no rows; a legacy unit returns no signers | BR3, BR7, BR9 | S10 |
| D8 | CSV and print | server `POST …/report/csv` and `/report/print`; browser from the read | browser, from the one read: CSV formula-safe with `escapeSpreadsheetFormula`, print with `printSignatureBoxes` | AC11 and AB3 name a logic test; the read holds every row, every server amount, and the signers | BR8, S18, FS03 |
| D9 | Legacy marker | delete the legacy row; a second table; a column | nullable `moved_at` on `recommendation_legacy_units`; `findLegacyUnitKeys` reads `moved_at IS NULL`, and every flow decision goes through it | legacy rows are never deleted (recommendation data.md); one column keeps the cutover record | D11, BR11, BR12 |
| D10 | End of old sign-offs | `REVISED` (revise); `REVOKED`; a new value | new `end_reason` `LEGACY_MOVED` and new unit event `LEGACY_MOVED` | the stage is computed: `REVISED` gives REVISION_REQUIRED, not DRAFT; `REVOKED` writes a false "dibatalkan" history row; the new value gives DRAFT and one history row | BR11, BR17, D06 |
| D11 | Release step | a SQL migration; a bun script | `bun run --cwd apps/api recommendation:legacy-move --actor <email> [--apply]`: one transaction, release setting row lock first, unit locks, the revise lock order, guarded writes, dry run by default | the unit content of a General WO needs code; same shape as `recommendation:legacy-backfill` | BR13, D12, D14, AB5 |
| D12 | Revision mechanics | call `reviseUnit`; reuse its parts | reuse `findLinkedLines`, `lockLinkedPurchaseOrders`, `lockWorkOrderRows`, and `resetApprovedWorkOrders` (a form for many units) | `reviseUnit` needs an APPROVED new-flow unit, an approver id, and an idempotency key | BR11, D09 |
| D13 | Take-down scope | remove the page only; remove every legacy-only path | remove the page, every BR27 old endpoint (also the maker sign and revoke), the legacy WO actions on the web, and the candidate keys; keep the GET sign-off views, `resolveUnitFlows`, and the closure guard of the allocation gate | none of the old paths can act after the move; the allocation gate refuses a new-flow allocation with the same guard (recommendation BR28) | BR14, BR15, Coding guideline 6 |
| D14 | Key removal | `LIKE 'purchase:po:%:candidate-%'`; an exact list | M4 with the exact six keys, order kept, idempotent; registry, seed, and migration in one release | the role save refuses a key outside the registry | BR15, D11 |
| D15 | Finished legacy display | unchanged; read-only with a label | the unit panel shows "Alur lama" and the read-only sign-off view, no old action | BR12 | DS-O03 |

## SOP decisions

| Rule | Decision | Reason |
|---|---|---|
| D10, FD04 | No paging: all rows of one unit and month in one read; URL state `month`, `year`, `kind`, `key` | user 2026-12-29 (R4); the row count is bounded by one unit |
| S05, S09 | The new key reads every unit; no scope check after the key; no organization scope | user R1 Q3; AB4 |
| S10, D07 | The server computes every amount with `Prisma.Decimal`, half up to 2 decimals | D5 |
| A02, A08 | The read uses Prisma on `item_suppliers`, `exchange_rate_history`, and `po_work_order_allocations`; no import of `purchase/`; `round2` moves to `src/lib/` | [flow.md → Cross-module reads](flow.md#cross-module-reads) |
| S18 | Export: the read key; rows of one unit only; formula-safe CSV in the browser | D8, AB3 |
| D11 | Never delete legacy units, sign-offs, or events; the move ends and marks rows | BR13 |
| D12, D13 | Guarded writes with a count check; one `LEGACY_MOVED` event per unit by partial unique index; a CHECK on its shape | [data.md → Data rules](data.md#data-rules) |
| D14 | Move lock order: release setting row, unit locks, supplier rows, PO rows, WO rows | [flow.md → Lock order](flow.md#lock-order) |
| J01, J02 | No queue: the move is a release script, the read is a request | the move runs once with the API stopped |
| S02 | No new mutating handler. The move writes the history rows of BR17 (sign-off ends, `RESET` rows, the unit event) with the release actor | BR17 |
| H06 | Breaking: the removed endpoints and the new history event value. Deploy API and web together | [api.md → Contract changes](api.md#contract-changes) |

## Release runbook

The detail of each step (lock order, checks, expected values) is in [flow.md → Release sequence](flow.md#release-sequence).
Run the steps in this order. The API and the worker stay stopped from step 2 to step 12.

Rehearsal status (T45, N13 fallback): the SSH socket to production was not open in the autonomous run, so the production
clone rehearsal did **not** run. It stays open and blocks the release, not the merge (BR13).

1. **Before the window (open).** Rehearse steps 3–9 on a clone of each production database (BR13). The clone restores as the
   Prisma database user. Record the dry-run counts, the `--apply` counts, and the check results in the release note.
2. Stop the API and the worker.
3. `bunx prisma migrate deploy`: PU1–PU3, then M1–M4 of this job (production). Staging runs M1–M4 only.
   - Prerequisite 1: the renamed QC migration names are marked applied with `prisma migrate resolve --applied <name>` before
     `migrate deploy` (L657; recommendation-approval runbook prerequisite 2).
   - Prerequisite 2: every `item:migrate` blocker is resolved with a mapping file (release 1 runbook).
4. `item:migrate --apply` when release 1 needs it.
5. `recommendation:legacy-backfill` → `RELEASED` (staging: `ALREADY_RELEASED`).
6. `recommendation:legacy-move --actor <email>` (dry run). Compare its counts with the production rehearsal of step 1.
7. `recommendation:legacy-move --actor <email> --apply` → `MOVED`, with the dry-run counts.
8. `recommendation:legacy-move --actor <email>` again → `NOTHING_TO_MOVE` (AC18).
9. The checks of [flow.md → Release sequence](flow.md#release-sequence) after step 7: every value equals its expected value, and
   roles with a candidate key = 0.
10. Grant `forecast:rm:submit`, `forecast:rm:approve`, and `forecast:rm:purchase-estimate:read` in the RBAC editor (BR10).
11. Deploy the API and the web app together (H06). Start the API and the worker.
12. Admin Forecast unfinalizes each finalized RM period that the `--apply` report lists (E3, Q2). Decide each Prodev
    Projection that is not `OPEN` and has moved units (E6, Q3). PPIC submits those units after this step.
13. Put the counts of the rehearsal and of the window in the release note. Run `bun run lessons -- check` before the CODE
    branch review.

Reference counts of the local rehearsal (T45). They come from a **local seed** of the PU1 shape, so production counts differ.
Compare the production dry run with the production `--apply` of the same window and with the production clone rehearsal, not
with these values:

| Measure | Local rehearsal |
|---|---|
| Dry run = apply: units moved | RM_GROUP 3, PRODEV 1, DISCONTINUE 1 |
| Finished legacy units kept | 1 |
| Sign-offs ended | 10 |
| WOs reset | 5 |
| E3 finalized periods listed | 1 |
| E6 Projections not `OPEN` listed | 1 |
| Second run | `NOTHING_TO_MOVE` |
| Checks after the move | every value equals its expected value |
| Roles with a candidate key | 0 |

## Coverage

| # | Category | Status | Source |
|---|---|---|---|
| C1 | Problem and outcome | Clear | user 2026-12-29; Problem and impact |
| C2 | Actors, permissions, scope | Clear | user R1 Q3; Actors table; `api.md:52-58` |
| C3 | Scope and non-goals | Clear | user R2 Q2, R2 Q3; Scope |
| C4 | Rules and examples | Clear | BR1–BR17, AC1–AC22 |
| C5 | Data, lifecycle, delete strategy | Clear | BR13 (no delete), BR15 (key removal), recommendation data.md:141 (legacy rows never deleted) |
| C6 | States and transitions | Clear | BR9, BR11, BR12; recommendation BR4, BR16 |
| C7 | UX flow and list mode | Clear | user 2026-12-29 (R4): all rows of the unit and month in one read, no paging (as `candidates.queries.ts:13-18`); screens in `ui.md` |
| C8 | Edge, failure, and abuse cases | Clear | AC6–AC8, AC18–AC19, AB1–AB6 |
| C9 | Integrations and background work | N/A | no queue, sheet, or S3; the release step is a script (BR13) |
| C10 | Non-functional, privacy, compliance | Clear | prices are supplier data shown to key holders only (BR10); audit BR17; CSV ADR 0024 |
| C11 | Impact on modules and the contract | Clear | Codebase findings; Rule changes of other modules |
| C12 | Terminology | Clear | user approved "Estimasi Pembelian" and "Alur lama" (R2 Q3, R3 Q1); `docs/product-context.md` update in a plan task |
| C13 | Completion signal | Clear | AC1–AC22 |

## Clarifications

### Session 2026-12-29

- Q: Where does the PPIC purchase print live? → A: a page in the PPIC sidebar, not inside the Recommendation screen, with a new
  RBAC key; the old page in Purchase is taken down. (user)
- Q: Price source? → A: supplier master price (estimate; can differ from the final PO). (user)
- Q: Purpose of the print and signers? → A: budget approval: Dibuat (PPIC), Diketahui (Manager SC), Disetujui (Direktur/CSCO).
  (user)
- Q: What happens to the 683 open legacy WOs? → A: move them into the new flow. (user)
- Q: Which WOs are rows? → A: every APPROVED WO, full WO quantity × preferred supplier price, with allocated and remaining
  quantities. (user) The "Sumber" column of the option is dropped: a unit holds one source (unit scope, R2 Q2).
- Q: Who gets the new key? → A: automatic for PPIC and Manager SC (roles with `forecast:rm:submit` or `:approve`). (user)
- Q: Signature boxes? → A: "take them from the Recommendation". (user) Applied as recommendation BR23 per unit.
- Q (R2): How do the legacy WOs move? → A: through submit and approve: legacy units become DRAFT units, PPIC may lower stale
  WOs to the allocated quantity, Manager SC approves, the approve creates Draft PO lines for the remaining quantity. (user)
- Q (R2): Print scope? → A: per unit and month; signatures 1:1 from the unit. (user)
- Q (R2): Page name? → A: "Estimasi Pembelian"; the tab "Total Pembelian" stays. (user)
- Q (R2): Export? → A: CSV and Print (table report toolbar). (user)
- Q (R3): Finished legacy units? → A: stay read-only history with the label "Alur lama"; empty signature boxes. (user)
- ASSUMPTION-A1: production roles do not hold `forecast:rm:submit` or `:approve` before the release runbook grants them, so the
  migration of BR10 may grant nobody there → the runbook grants the new key with those keys (BR10). The start bundle shows it.
- ASSUMPTION-A2: BR11 treats a moved unit like a revision (recommendation BR16): old sign-offs end, APPROVED WOs return to DRAFT.
  Source: the user's chosen option ("unit lama jadi unit biasa di tahap DRAFT").
- Q (R4): List loading mode of "Estimasi Pembelian"? → A: all rows of the unit and month in one read, no paging. (user)
- ASSUMPTION-A3: the defaults of BR2 (current month, first unit FFO) follow the old page (`candidates.legacy-search.ts:22-25`).

### Session 2026-12-29 (design)

The user ordered "lanjutkan sampai PR push" (2026-12-29): no further questions; the orchestrator decides the safe option and
records the reason (project rule: autonomous after the order).

- Q1 (E1): Does the first approve of a moved unit adjust the old "Tambah ke PO" drafts (PU3 BR16)? → A: yes. One rule for
  every draft keeps PU3 BR17 (no second line for one need). BR16 now holds at the release only, as its text says. (orchestrator
  decision under the user order)
- Q2 (E3): Moved units of a finalized RM period → A: BR11 stays (move every unfinished unit). The script prints the count per
  finalized period; the release runbook adds the unfinalize step by Admin Forecast for those periods. No code change to the
  finalize rules. (orchestrator decision under the user order)
- Q3 (E6): Moved Prodev units of a Projection that is not `OPEN` → A: the rehearsal lists them; the release note names each
  one for a decision per Projection. No build change. (orchestrator decision under the user order)

- Q (design gap G2, found by the plan author): the floor rule of BR11 meets PU3 BR13 — a WO with an open allocation on a
  non-draft PO cannot change at all (`rm-forecast.service.ts:315-318`). → A: BR11 and AC15 follow the code: such a WO stays
  locked until the Approver PO returns the PO to Revisi or cancels its open quantity (PU3 BR23); other WOs go down to their
  floor. The user's option text ("WO basi bisa diturunkan ke qty yang sudah dialokasikan") therefore holds for WOs without
  an open non-draft allocation; the release note says so. (orchestrator decision under the user order)
- Q (design gap G1): the web feature folder → `apps/web/src/features/forecast/recommendation/purchase-estimate/`, because
  `check-parity --strict` maps each web feature folder to a backend module folder, and the read lives in
  `forecast/recommendation`. (orchestrator decision)

## Ready

Ready: 2026-12-29, user (SA = Mikael). The Definition of Ready holds. Next: SA writes the `ui.md` requirements
(`feature-design` step 6 part A).

## Open questions

- None. The design questions Q1–Q3 are decided in Clarifications → Session 2026-12-29 (design).
