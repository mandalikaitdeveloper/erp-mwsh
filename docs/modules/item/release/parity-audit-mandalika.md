# Item S12e — parity audit on the `mandalika` production clone

Status: audit done 2026-12-19; fixes implemented (README BR22–BR29, plan T6–T12), decisions recorded (README Q43–Q54); QA rerun in §9. Branch `bugfix/item-legacy-parity` (tier Full).
Rules: [README](README.md). Gate steps: [runbook.md §6](runbook.md#6-release-gate-steps). Earlier run: [rehearsal.md](rehearsal.md).

This report holds counts, codes, and SKUs only: no person, customer, or supplier name, no price, and no connection
value (same rule as rehearsal.md N9). The harness, the raw responses, and the diff files stay in
`/tmp/item-parity-mandalika/` and are not committed.

## 1. Method

| Item | Value |
|---|---|
| Source | Read-only `pg_dump` of `mandalika`, 2026-12-19 17:16 WIB, 2.39 MB, 142 tables, last migration `20261214130000_tracking_production_batches` |
| Side A | `origin/main` `3a20e5205` on clone `flamboyan_s12_gate_a`; the 8 `PAIR` rows of Q34 applied through the `main` pair endpoint (clone only, Q42) |
| Side B | `origin/staging` `dc69952c8` on clone `flamboyan_s12_gate_b`: 36 migrations, then `item:migrate --apply` with the 17-row mapping file (SKU 2, PREFERRED_SUPPLIER 3, LEAD_TIME 4, PAIR 8) |
| Script | Dry run 1: 17 blockers (as S12c-2). Apply: 61 of 61 control totals equal; 756 items (374 FG, 382 RM), 85 paired |
| External IO | Every clone process ran with empty Google credentials, sheet sync off, dummy S3 values, and outbound HTTP blocked by a dead proxy (L575) |
| Mode | PERCENTAGE with FG Forecast active (production mode); the gate also ran in RM Issuance mode and the settings were restored |

The audit compares raw values first and classifies each difference after. It does not use the gate rules to hide a
difference. Five slices ran: master data, forecast, Purchase Order, other item readers, and behavior (writes on the
clones only).

## 2. Release gate on the fresh dump

| Mode | Raw differences | Removed by intended rules | GAP |
|---|---|---|---|
| FG Forecast (production) | 409 | 409 | 0 |
| RM Issuance | 340 | 340 | 0 |

Rules that removed rows in FG Forecast mode: ID6 85, rm-items ID6-Z1 63, ID6-X1 74, ID6-X1-RECOMMENDATION 47, ID9 66,
ID9-RECOMMENDATION 7, ID5-X3 30, ID1-Y3 8, ID1-X6 4, ID5-R 2, release ID7-X2 14, ID7-X2-ANCHOR-NEED 2,
ID7-LEAD_TIME 4, ID7-PREFERRED_SUPPLIER 3.

## 3. Coverage

| Area | Compared (every row) | Result |
|---|---|---|
| Master data, DB | 374 FG × 19 fields; 382 unpaired RM × 17 fields; 85 paired RM; 689 supplier rows; 256 recipes / 1,283 lines; 2 anchor groups / 63 members; 374 FG and 417 RM forecast params; 2,456 safety rows; categories, units, sizes, suppliers; 20 legacy tables A vs B | Differences only in the classes of §4 and §5 |
| Master data, API | FG 374, RM 467 / 382, recipes 370, lookups, 189 filter counts | Same |
| Forecast | FG list 7,977 rows × 77 views; FG detail 117; groups, settings, percentages 176; Sales Analytics 2,273; RM lists 13,950 rows; RM detail 310; Open PO dialog 177 SKUs; Work Orders 760; sign-off 60; Discontinue 960; Prodev 141; issuance 11,060 | 32 classes, every row classified |
| Purchase Order | 3,303 rows in 50 tables; PO list 19 filters; 152 PO details; tracking 152; QC 23; Kandidat WO 15 lists; supplier compare 122 | 17 classes |
| Other readers | Stock 2,849 keys; stock screens 10,676 cells; ledger 1,333 keys; legacy movements 4,875; opname 7 documents / 2,796 lines; issuance 11,060 rows, lists and rekap; 9 channels; 36 outlets; integration catalog 374 × 13 (from SQL) | 10 classes |
| Behavior | See §7 | See §7 |

## 4. GAPs (no record) and decisions

| ID | Module | Key | Side A | Side B | Cause | Decision |
|---|---|---|---|---|---|---|
| G-P1 | purchase | 74 of 152 POs (for example `legacy-po-poi20260102001`) | PO detail 200 | 500 | Old AMENDED audit item entries fail the strict item schema of S4-1 | Fix, BR22 (Q43) |
| G-P2 | forecast/rm-items | 181 SKUs (dialog rows on 7 SKUs, monthly on 177, gaps on 5) | Open PO dialog, monthly Open PO, Work Order PO gaps filled | Empty | Stub "until S4" left after S4 | Fix, BR23 (Q44) |
| G-F1 | forecast/rm-items | 282 SKUs, every month | Sales History = FG issuance × recipe | 0 in FG mode | FG mode reads no usage on items | Fix, BR24 (Q45) |
| G-M1 | item/release script | 756 items, 689 supplier rows, 246 recipes | Source timestamps; list order by last edit | Cutover time; list order by id; catalog `updated_since` returns 374 FG once | Script does not copy timestamps | Fix, BR25 (Q46) |
| G-R1 | item/issuance | RM list "Per Periode" | 465 RM with zero cells | 0 rows | INNER JOIN on item issuance | Fix, BR26 (Q47) |
| R1, R2 | item/release gate tool | 5 gaps of `PB10M-GP`, `PB10M-R`; 65 gaps with two or more rules | – | – | `need_from_issuance` not limited to KA; first-match attribution | Fix, BR27 (Q48) |
| G-M2 | item | 85 paired RM (`min_stock` 1000 on 82) | RM `min_stock` | FG item without `min_stock` | FG items have no `min_stock` | Intended (Q49) |
| G-M3 | item / forecast/rm-items | 382 RM items | z value on the RM detail | Not on the item detail (stored, used) | Item detail has no forecast block | Intended (Q50) |
| G-P4 | purchase | Kandidat WO 2026-10, 6 rows (`FO-DAY`, `FO-FOR`, `FO-HYP`) | Active PO of the current month | Active PO of the Work Order month | Review S4-1 BE1-b3-F1 | Intended (Q51) |
| R08 | qc | QC incoming `QCI-202612-00025` | CREATED, ATTACHMENT | ATTACHMENT, CREATED | Same `created_at`, random `id` tie (same code on both builds) | Fix, BR29 (Q53) |
| B13, B09 | warehouse/item-stock, item | `STOCK_INSUFFICIENT`; log texts of create, stock, issuance | No details; `main` texts | `details`; item texts | Item design | Intended (Q54) |

## 5. Intended differences found (record and scope)

Each class below has a record: an existing row of the release or slice docs (an ID, BR, or Q row from S12a–S12c) or a new
S12e decision (Q49–Q54). The classes that the audit summaries marked "no record" are the S12e GAPs of §4, each with its
decision: for example master C4 (paired RM `min_stock`) is G-M2 (Q49, data.md ID8), master C6 (RM z value) is G-M3 (Q50,
rm-items ID12), readers C6 is G-R1 (BR26), forecast C19 is G-F1 (BR24), forecast C20 and PO P14, P15 are G-P2 (BR23), PO
P03 is G-P1 (BR22), PO P13 is G-P4 (Q51), behavior R08 is BR29, behavior B13 and B09 are Q54.

| Class | Count | Record | Scope |
|---|---|---|---|
| Paired RM merged into its FG item (RM list 465 → 380; names 24, categories 20 from the FG; suppliers 212 rows move) | 85 | BR2, BR7, data.md §1; names and categories: Q52 | exact (names and categories recorded by Q52) |
| Paired item takes Others from the FG | 73 | Q28, Q37 | exact |
| Category merge | 66 → 60 | ID3, BR5, Q8 | exact |
| Self line dropped; recipes not created because no line is left | 85 lines dropped; 10 of 256 recipes not created (the development rehearsal had 9) | ID6, BR8, Q19 | exact |
| Mapping file values | SKU 2; preferred 3; lead time 4 | ID5, ID7, Q34 | exact |
| KT line set to 1 piece; KA unit conversions | 63 lines; 2 conversions | Q27, Q30, rm-items ID6-Z1 | exact; only `KTP-PEL` (0.001724) differs from 1 / yield by more than 1% |
| Carried stock balance | 250 keys: 211 last in 2026-11 (2,838,742 units) and 39 FG keys last in 2026-07 to 2026-09 (557,225 units, 10 paired) | BR9, Q38, Q41, rm-items ID11 | exact for the rule; rehearsal.md listed the 211 RM keys only (Q52) |
| Stock history before the cutover not on item screens | 2,901 cells | data.md ID2 | exact |
| FG Forecast stock = live GOOD at Warehouses | 233 SKUs at other start months; 21 paired at 2026-12 | fg-items ID1; release ID7 | exact |
| RM recommendation classes (QC GOOD, paired stock, line floor, ID9 netting, own gross, anchor members, KA need) | see gate counts §2 | rm-items ID1–ID11, release ID7-X* | exact, except the line floor also moves the Safety column on 24 SKUs (Q52) |
| RM run fields absent in FG mode | 280 SKUs | rm-items BR22 | exact |
| Sign-off STALE after release | 11 views | rm-items BR14 | exact |
| Discontinue: self line, KA quantity, Others out, `item_type` | 39, 17, 5 lists | data.md ID6, discontinue-items ID1, ID5, Q37 | exact |
| PO lines: `rm_id` cleared, `item_id`, unit, ratio 1/1 | 775 lines, all consistent | data.md §2, ADR 0029 | exact |
| PO destination options empty until the main Warehouse marks are set | 2 lists | runbook §7 S4-2 | exact |
| Legacy routes 404 | – | S12b Rollout notes | exact |
| Small classes (G-P3 unit label of 2 old lines, line list snapshots, 404 wording, RM detail `note`, `hold_qty` 0, outlet stock rows per item, `distribution_percentage` not on the item detail, supplier order) | – | Q52 | exact |

## 6. Rule audit

| ID | Finding | Decision |
|---|---|---|
| R1 | `need_from_issuance` (rm-items ID1-Y3, ID2-Y3) is not limited to Kertas Absorb; it removed gaps of `PB10M-GP` and `PB10M-R`. Each row also obeys rm-items ID9 (Q35), so no GAP was hidden | Fix, BR27 |
| R2 | The report credits a GAP to the first matching rule; 65 gaps obey two or more rules (for example 47 recommendation gaps credited to ID6-X1-RECOMMENDATION also obey ID11; the drop of `HS-GMFK` from 54,614 to 0 is the carried stock) | Fix, BR27 |
| R3 | Rule ID1 (`count_fg_stock`) has no value relation (runbook §6 step 7); it removed 0 rows in this run | Known, no change |
| R4 | Two records cite no user decision: fg-items ID3 ("Weak point 2") and rm-items ID8 (`schema.prisma`) | Known; both are outside the gate export and the audit found no difference of their kind |

Every rule of `intended-s12.json` and `intended-slices.json` names a doc row, and every doc row names a source.

## 7. Behavior (writes on the clones)

The same actions ran on both builds, on the clones only. Approval used a second system account (separation of duties
refuses the submitter on both builds). On side B the administrator step of runbook §7 (S4-2) set the main Warehouses
`grm-manukan` (RM) and `gfg-sby` (FG). Uploads went to a local fake S3.

| Scenario | Items | Equal on both builds | Differences |
|---|---|---|---|
| PO create, amend, submit, approve | `GB-2` (RM), `BUK-M` (paired FG with "Rencanakan Pembelian" on B) | Totals, charges, termin, statuses, versions, PO numbers `POI20261219001`, `POL20261219001`, list count 152 → 153, Open PO quantity 92,000 → 93,200 and 9,000 → 12,000 | Line identity shape (po-qc-items BR18); monthly Open PO empty on B (G-P2); RM stock counts the carried balance (Q38, rm-items ID11); paired line name (BR2) |
| Shipment, `Terima Fisik`, QC count and decision, `Penyerahan` | same | PO received quantity and status at each step (RECEIVED, back to PARTIALLY_RECEIVED after a count of 10 less), Open PO 92,000 → 92,010, QC statuses, lot quantities, receipt numbers; final GOOD of `GB-2` at `grm-manukan` 1,529.5 on both after `Penyerahan` | B posts GOOD at the QC Warehouse and `Penyerahan` moves it (po-qc-items BR14, BR38, BR40); REJECT stays at the QC Warehouse (BR46); the paired case posts the FG item itself (ID3); destination list 7 → 2 Warehouses and a non-main Warehouse refused with 422 (BR13); QC lot shape (BR29 of po-qc-items); QC timeline order of events with the same time (Q53, fix BR29) |
| Master edits and create | `GB-2`, `BUK-M`, new `AUD-RM-01`, `AUD-FG-01` | Name, category, unit, min stock, supplier rows, size, gender, forecast defaults | PO detail keeps the line snapshot after a rename (po-qc-items BR23, AC24); RM z value (Q50); activity log texts (item BR17, AC20; Q54) |
| Issuance save | `PW110E-GOR` 2026-11 ONLINE 851 → 858 | List, rekap, Sales Analytics (4,297 → 4,304), FG Forecast; an open period refused on both (`PERIOD_NOT_CLOSED`) | Save response body (item issuance api.md) |
| Stock adjust | `GB-2` at `grm-manukan` IN 500, OUT 120.5 | Balance 379.5, ledger, forecast stock | Response body and no month (item-stock BR14, ADR 0023); RM adjust at an FG Warehouse allowed on B (item-stock "No type check"); refusal code at the QC Warehouse (item-stock api.md); `STOCK_INSUFFICIENT` details (Q54); stock list rows (Q38) |

Every behavior difference has a record or a decision; the only one without a record (QC timeline order) is fixed by BR29.

## 8. Not compared

- RM_ENGINE run results of side B in FG mode (the run answers 409, rm-items BR22).
- Prodev projections and Discontinue anchors: 0 rows on both clones.
- Integration API over HTTP: no client key; the catalog was compared from its SQL builders.
- POST-only reports and exports of `staging`.
- The other deployments (`flamboyan`, `performance`).

## 9. Rerun after the fixes (QA, 2026-12-20)

New clones of the same dump: side A as in §1; side B on this branch after T6–T12 and the QA fix C22, then `item:migrate --apply`
with the same mapping file (61 of 61 control totals equal). External IO off on every process; the API processes ran without
an outbound proxy and wrote uploads to a local fake S3 (lesson L575 update).

| Check | Before the fixes | After the fixes | Record |
|---|---|---|---|
| Release gate, FG Forecast mode | 0 GAP (409 raw) | 0 GAP left; `ID1-Y3` removes 3 rows (was 8); `ID11` counts 47 (was 0); the new table names 61 removed GAPs that obey two or more rules (65 before the Y3 limit) | BR27 |
| Release gate, RM Issuance mode | 0 GAP (340 raw) | 0 GAP | – |
| PO detail | 78 of 152 answer 200 on B | 152 of 152 on both sides; 753 old audit entries map to item entries | BR22 |
| RM Open PO: monthly, Work Order gaps, quantity | 177 / 5 items empty on B | equal on 310 of 310 rows; dialog equal on 279 of 279 months | BR23 |
| RM Sales History, FG mode | 0 on 282 SKUs | non-zero on 264 SKUs; equal except 19 paired SKUs (own FG issuance through the self line on `main`) | BR24; data.md ID6 |
| Item, supplier row, recipe, recipe line timestamps | cutover time | equal to the source rows (374 of 374 FG items; 1,198 lines with 246 distinct source times) | BR25 |
| RM issuance list, rekap, exports | 465 on A, 0 on B | 465 on A, 380 on B: the 85 paired RM are merged into FG items | BR26; BR2 |
| QC incoming timeline order | random on both | INCOMING_CREATED first on B for every incoming; A stays random (14 of 23 differ) | BR29 |
| Planned values on side B (AC47 black box) | – | 310 of 310 RM rows, 119 FG rows, 86 Others rows of the gate export equal before and after the fixes | BR24 |

The slice reruns found no new class without a record. Master: C1 resolved except the actor columns (data.md §1, §2), C4 and C6 recorded
(Q49, Q50), a new data-only class C22 (recipe line timestamps) fixed in the same branch. Readers: C6 and C8 resolved. Purchase Order:
P03, P14, P15 resolved; P07 and P08 also show in the detail and receipts now (Q52, po-qc-items ID9). Evidence is under
`.design-board/qa/item-s12e/` (not committed).
