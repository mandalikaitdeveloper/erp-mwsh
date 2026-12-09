# QA: item slice S3b-1 — RM Recommendation on items (FG mode)

Date: 2026-12-09 · Branch: `feature/item-s3b-rm-recommendation` · Plan: [2026-12-09-item-s3b1-rm-recommendation](../plans/2026-12-09-item-s3b1-rm-recommendation.md)
Modules: [forecast rm-items](../modules/forecast/rm-items/README.md)
Head commit: `7a35b1b5d` · Team mode: team · QA holder: Mikael (mikaeladityan.99@gmail.com)
Result: PASS · Sign-off: Mikael (QA, through the O7b QA session), 2026-12-09

Head commit is the last code commit (merge of `e14443cab`, which follows the Q2 fix `c8fced0f9`). The first QA run tested `0ce3b1e58` (tree `588d9aeec`).
`0ce3b1e58..7a35b1b5d` changes only the sidebar title and its tests (`sidebar.config.ts`, `sidebar.permissions.test.ts`); `sidebar-nav.tsx` ends unchanged.
`e14443cab` restored the staging key `item.title ?? idx` after CODE branch r3 F1 (FT08). The rerun at `a8fab973a` covers BB2, BB11, BB15, and Q2 (BB36, BB37).
Scope: S3b-1 = black box AC1–AC26 with AC17b and AC26b, white box BR1–BR21. AC27–AC32 and BR22–BR27 are S3b-2
(own PR and own report, README → QA scope) and are out of scope here.

## Environment

- API: `http://localhost:3310` (this worktree, `bun src/server.ts`, `CORS_ORIGINS=http://localhost:3313`) · Web: `http://localhost:3313` (`vite dev --strictPort`, `VITE_API_URL=http://localhost:3310`, L053, L205) · Database: `flamboyan_s3b_contract` (the job's contract dev database; never production)
- Redis: 6382 DB 0 (job instance, no persistence)
- Data: `seed` (SEED_TARGET_DB guard), then a scratch seed from the test fixture `item-planning.fixture.ts` (prefix `QA3B-`, plus `KA-QA3B`, `KTP-QA3B`, `KTL-QA3B`). One Work Order and the FP Local maker sign-off of 12/2026 were made through the API.
- Accounts per role: developer → `mikaeladityan.99@gmail.com` (seeded developer role). The limited-permission cases (403) come from the route tests; no lower-privileged browser session ran (L054).
- Tools: Orca embedded browser in a split pane, driven by a Haiku subagent; screenshots reviewed by the QA session. `curl` against the API. Automated suites from O7 (api 12132 pass / 0 fail, web `test:ui` 4965 pass / 0 fail) and the verify after the r1 fixes at `0ce3b1e58` (ledger).
- Evidence (gitignored): `.design-board/qa/item-s3b1-rm-recommendation/` (`screens.md`, `api-checks.txt`, `seed-qa.ts`, `S*.png`); the same files under `/tmp/item-s3b-rm-recommendation/qa/`.

Seed (period 12/2026, horizon of the group settings 4): RM `QA3B-R1` (unit KG, conversion 1 KG = 1000 GR, preferred LOCAL), `QA3B-R2` (IMPORT), `QA3B-R3` (fragrance), `KA-QA3B` (KG, 1 KG = 232 PCSKTP, LOCAL); FG `QA3B-A` (ACTIVE, no flag; recipe R1 4 GR, R2 2, R3 0.5, C 1; forecast 100, safety 4), `QA3B-B` (no flag, no recipe use), `QA3B-C` (flag; forecast 30, safety 5, stock 10), `KTP-QA3B` (flag; recipe KA 1 PCSKTP; forecast 464, stock 232), `KTL-QA3B` (no flag; recipe KA 1 PCSKTP; forecast 100). R1 stock: GOOD 50 STANDARD, REJECT 4, GOOD 20 + HOLD 7 in a QC Warehouse.

## Black box

API cases by the QA session (`api-checks.txt`), screen cases by the Haiku subagent (`screens.md`, L325); the QA session read every screenshot path below.
An AC without a live seed path (pre-migration rows, old RM rows, Purchase, Discontinue) is proven by its automated test, as in the S8 report.
Shots live in `.design-board/qa/item-s3b1-rm-recommendation/`.

| ID | AC | Type | Steps | Expected | Actual | Result | Evidence |
|---|---|---|---|---|---|---|---|
| BB1 | AC1 | main | GET `/forecast/rm?group=<each>&month=12&year=2026`; GET without group | R1, R2, R3, KA, C, KTP show; A, B, KTL do not | groups list R3; C, R2; R1; KA, KTP. A, B, KTL absent | PASS | `api-checks.txt` → "group …", "master"; `rm-forecast.read.shared.test.ts:54` (AC1, R2 in Trash) |
| BB2 | AC1 | main | Browser: FFO tab (Master redirects to FFO in FG mode, `planning-navigation.ts:6`, unchanged) | first column "SKU"; name with chip | headers start `SKU, NAMA`; row `QA3B-R3 … RM` | PASS | `S1-master.png`; `item-identity.test.tsx:100` (Master list SKU first, chip) |
| BB3 | AC2 | negative | old RM X with recipe and stock | X does not show | test green on the final suite | PASS | `rm-forecast.read.shared.test.ts:77` "AC2: an old RM with a recipe line and an old Work Order never shows" |
| BB4 | AC3 | main | migration on 3 WO, 2 notes, 4 visibility, 1 correction | same rows, values, empty `item_id` | test green | PASS | `migration/rm-planning-item-key.migration.test.ts:274`, `:284` |
| BB5 | AC4 | main | GET `/forecast/rm/workorders?month=12&year=2026` | only item Work Orders | one row `QA3B-R1 DRAFT`; old-row case by test | PASS | `api-checks.txt`; `rm-forecast.routes.test.ts:271` |
| BB6 | AC5 | main | maker signs FP Local 12/2026 (API, fingerprint from GET) | sign-off VALID, stage DIAJUKAN; fingerprint covers item WO only | `{"stage":"DIAJUKAN","status":"VALID"}`; old-WO case by test | PASS | API run log in this session; `sign-off-content.test.ts:248` |
| BB7 | AC6 | main | GET FP Local 12/2026: R1 need (A forecast 100 × 4 GR) | 0.4 KG | `effective_need` 0.4 per month | PASS | `api-checks.txt` "group FP_LOCAL"; `recipe-bom.item.test.ts:27`, `rm-planning.read.test.ts:53` |
| BB8 | AC7 | boundary | FG stock allocation over 2 months | 0 then 100 | test green | PASS | `recipe-bom.item.test.ts:39`, `rm-planning.read.test.ts:36` |
| BB9 | AC8 | main | GET FP Import: C need (own 30 + A 100 × 1), stock 10 | need 130 per month | need 130; rec 519 = 4 × 130 + 9 − 10 | PASS | `api-checks.txt`; `rm-forecast.read.shared.test.ts:102` (need 50, rec 40) |
| BB10 | AC9 | main | C safety (own 5 + A 4 × 1) | 9 | 9 | PASS | `api-checks.txt`; `rm-forecast.read.shared.test.ts:118`, `recipe-bom.item.test.ts:52` |
| BB11 | AC10 | main | R1 GOOD 50 STANDARD + GOOD 20 QC; HOLD 7 QC and REJECT 4 | Stok 70 (73 with GOOD 3 in transit); no "Di QC" | API `current_stock` 70; no `in_qc_quantity`, `stock_last_balance`, `paired_fg_stock` keys; screen "Stok: 70", no "Di QC" | PASS | `api-checks.txt`; `S2-fplocal.png`; `forecast.stock.shared.test.ts:259` (73); `item-identity.test.tsx:114` |
| BB12 | AC11 | boundary | R2 has no balance row | Stok 0 | 0 | PASS | `api-checks.txt` "group FP_IMPORT"; `rm-forecast.read.shared.test.ts:160` |
| BB13 | AC12 | main | old RM X with open PO 100 and item with the same SKU | item Open PO 0 | test green (no old PO in the QA DB) | PASS | `rm-forecast.read.shared.test.ts:134` |
| BB14 | AC13 | main | groups of R1 LOCAL, R2 IMPORT, R3 fragrance, C no supplier | R3 FFO, R1 FP Local, R2 and C FP Import | as expected | PASS | `api-checks.txt`; `rm-planning.item-scope.test.ts:144` (category `fragrance-oil` case) |
| BB15 | AC14 | main | Browser Kertas Tester 12/2026 | KA-QA3B and KTP-QA3B show, KA first; KTL-QA3B absent; KA not in FP Local | as expected (DOM row order KA, KTP; FP Local lists R1 only) | PASS | `S3-tester.png`, `screens.md` S3; `rm-planning.item-scope.test.ts:167`, `item-identity.test.tsx:126` |
| BB16 | AC15 | main | KA need: KTP net 232 / 232 + KTL 100 / 232 (BR4, every ACTIVE FG) | 1 KG from KTP, 0.431 KG from KTL | need 1.4310…; KTP rec 1624 = 4 × 464 − 232 | PASS | `api-checks.txt` "group TESTER"; `recipe-bom.item.test.ts:106` (1 KG exact) |
| BB17 | AC16 | negative | GET `/forecast/rm/anchor-groups`; browser `/forecast/settings` | 422, no anchor data; no "Grup Anchor" section | 422; no section | PASS | `api-checks.txt`; `S6-settings.png`; `rm-forecast.run.refusal.test.ts:89`; `use.settings.test.tsx:503` |
| BB18 | AC17 | main | PUT `/workorder` for R1 12/2026 (API) | one GENERAL row, change row with `item_id` | row id 1 DRAFT v1; second save by test | PASS | API run log; `rm-forecast.work-order.service.test.ts:61`, `rm-forecast.work-order.routes.test.ts:73` |
| BB19 | AC17b | main | Browser FP Local: "Approve atau koreksi Work Order" on R1 (unit DIAJUKAN), "Setujui WO" | APPROVED with the approver | toast "Work Order disetujui"; panel "APPROVED v2" | PASS | `S2-wo-panel.png`, `S2d-approved.png`; `sign-off.item-work-order.routes.test.ts:49` |
| BB20 | AC17b | negative | correction quantity 1.234, "Simpan koreksi" | field error, nothing sent | "Maksimal 2 angka desimal" under the field; no success toast | PASS | `S2a-correction-1234.png`; `recommendation-work-order-panel.test.tsx:39` |
| BB21 | AC17b | main | correction 3, save; "Hapus koreksi" → confirm "Hapus" | saved "Saat ini 3"; ConfirmDialog "Hapus Usulan Koreksi"; deleted | as expected | PASS | `S2b-correction-saved.png`, `S2c-confirm.png`, `S2c-deleted.png` |
| BB22 | AC17b | permission | a token with only the import approve key on an FP Local item | 403 | test green | PASS | `sign-off.item-work-order.routes.test.ts:49`; `rm-forecast.work-order.routes.test.ts:146`, `:231` |
| BB23 | AC18 | main | active maker sign-off stored before the migration | STALE, stage DRAFT | test green (no pre-migration row possible on a fresh DB) | PASS | `sign-off.item-key.test.ts:51` |
| BB24 | AC19 | main | Prodev sign-off with an old RM Work Order | stays VALID | test green | PASS | `sign-off.item-key.test.ts:75` |
| BB25 | AC20 | main | APPROVED item WO in a DIRILIS unit, Kandidat WO | not shown | test green | PASS | `purchase/po/candidates/candidates.item-kandidat-wo.test.ts:34` |
| BB26 | AC21 | negative | note save with stale version | 409, no revision | test green | PASS | `rm/note/note.routes.test.ts:111`; `rm-note-dialog.conflict.test.tsx:25` |
| BB27 | AC22 | main | `FO-ALK` in an ACTIVE FG recipe | not shown | test green | PASS | `rm-forecast.read.shared.test.ts:189`, `rm-planning.item-scope.test.ts:126` |
| BB28 | AC23 | main | Browser `/forecast/rm-tmp` FP Import | SKU first; no Finalize, Unfinalize, sign-off | headers `SKU, NAMA, …`; only CSV and Print PDF | PASS | `S4-rmtmp.png`; `item-identity.test.tsx:161`, `rm-planning.read.test.ts:124`, `recipe-bom.item.test.ts:132` (safety 10 → 30, rec 110 → 130) |
| BB29 | AC23 | main | rm-tmp and FP Import: Print PDF (print-host capture, L270) and CSV | print and CSV keep SKU; no "Rekomendasi Base", no "Di QC" | print html: SKU yes, Base no, Di QC no, R2 row yes; CSV header `SKU,Material / SKU,…` | PASS | `screens.md` S4, S5; `forecast-rm-tmp-list.test.tsx:107`; `planning-report.test.ts:32` |
| BB30 | AC24 | main / negative | DELETE `/workorder/<unknown uuid>?month=12&year=2026&work_order_id=1&expected_version=1` | 404 | 404 `NOT_FOUND` | PASS | `api-checks.txt`; `rm-forecast.work-order.routes.test.ts:132` |
| BB31 | AC25 | permission | PUT `/workorder` without a token; without `forecast:rm:workorder-write` | 401; 403 | 401 live; 403 by test | PASS | `api-checks.txt`; `rm-forecast.work-order.routes.test.ts:65` |
| BB32 | AC26 | main | old Discontinue WO of RM X | still shows | test green | PASS | `discontinue/material.service.test.ts:94` |
| BB33 | AC26b | main | Discontinue material view with an old RM note | note text, no edit or history control | UI test green (no old Discontinue note in the QA DB) | PASS | `material-note-readonly.test.tsx:26`, `:45` |
| BB34 | AC1, BR1 | negative | GET detail of non-planned FG `QA3B-B`; of R1 | 404; 200 | 404; 200 | PASS | `api-checks.txt` |
| BB35 | – | permission | GET `/forecast/rm` without a token | 401 | 401 | PASS | `api-checks.txt` |
| BB36 | – (Q2) | main | Rerun at `a8fab973a`, FG Forecast active: open the sidebar | groups "Rekomendasi" and "Rekomendasi Sementara"; no two groups share a title | both titles present once per sidebar (DOM text) | PASS | `rerun/R4-sidebar.png`, `rerun/screens.md` R4; `apps/web/src/test/layout/sidebar.permissions.test.ts:594` |
| BB37 | – (Q2) | negative | Rerun: console after login and four page loads | no "Encountered two children with the same key" | 12 entries, 0 errors or warnings | PASS | `rerun/console-r5.json` (at `a8fab973a`); at `7a35b1b5d` the key is `item.title ?? idx` again, and unique sibling titles keep it unique: `sidebar.permissions.test.ts:969` "keeps titles unique among siblings with FG Forecast active and every permission" |

Rerun of BB2, BB11, and BB15 at `a8fab973a` against the new BR8 and `ui.md` wording (`dad37466e`), shots in `.design-board/qa/item-s3b1-rm-recommendation/rerun/`:
- BB2: `/forecast/rm` redirects to `group=FFO`; first header "SKU"; QA3B-R3 shows the chip "RM" (`R1-ffo.png`). PASS.
- BB11: the QA3B-R1 Net Stock cell reads "Stok: 70"; no "Di QC" text; the group table has no own "Stok" header, as BR8 now says (`R2-fplocal.png`). PASS.
- BB15: KA-QA3B is row 0 and KTP-QA3B row 1; KTL-QA3B and "Rekomendasi Base" absent (`R3-tester.png`). PASS.

`screens.md` S1(c) reads FAIL. That case expected a header named "Stok" on the FFO group table, which was a wrong expectation of the live script.
In FG mode Master redirects to FFO (`planning-navigation.ts:6`, unchanged). The group table never had a "Stok" header; before S3b it showed the stock line in the Net Stock cell beside a "Di QC" column (`git show ae86ce964:apps/web/src/features/forecast/rm/components/recommendation-columns.tsx:183-184`).
BR8 changes that pair into one value: the Net Stock cell shows "Stok: 70", and "Di QC" is gone. AC10, the acceptance case of BR8, passes (BB11).
BR8 said "One 'Stok' column", and the group tables have no column with that name. The QA final reviewer kept this as medium in r1 and r2 (`docs/reviews/2026-12-09-item-s3b1-rm-recommendation-qa-r1.md`, `-qa-r2.md`).
The user chose a docs change (Q1): BR8 and `ui.md` now give Master RM one "Stok" column and the group tables "Stok: n" in the Net Stock cell (`dad37466e`, lesson L525).

States (L192): the RM_ENGINE Alert and the empty table are covered by `item-identity.test.tsx` and the run refusal test (`rm-forecast.run.refusal.test.ts`); the live QA ran FG mode only.
Screens are captured in a narrow split pane (mobile layout); table facts come from the DOM read in `screens.md`, not only the pixels.

## White box

| ID | BR / AC | Code location | Path or branch | Test that proves it | Result | Note |
|---|---|---|---|---|---|---|
| WB1 | BR1 | `apps/api/src/modules/application/forecast/rm/internal/rm-planning.item-scope.shared.ts:47` `fetchPlannedItems` (`:55-57`) | live, RM or FG with `plan_purchase`; Trash out | `rm-forecast.read.shared.test.ts:54` "AC1: R1 and flagged C show; R2 in Trash, A, and B without the flag do not" | PASS | detail 404 outside the need source (r1 fix `daece2948`) |
| WB2 | BR2 | `apps/api/prisma/migrations/20261209120000_rm_planning_item_key/migration.sql:7,20` (11 `ADD COLUMN item_id`, no UPDATE/INSERT/DELETE) | owner and pair CHECKs both sides | `migration/rm-planning-item-key.migration.test.ts:284` "keeps every old row and value"; `:347`, `:355` refusals | PASS | checksum checked at T4 (ledger) |
| WB3 | BR3 | `forecast/rm/rm-forecast.service.ts:492` (`item_id: { not: null }`); `forecast/internal/sign-off/sign-off-content.shared.ts:92` | item rows only | `rm-forecast.routes.test.ts:271` (AC4); `sign-off-content.test.ts:248` (AC5); arch `apps/api/src/test/arch/rm-item-readers.arch.test.ts:123` | PASS | `rm-forecast.mutation.shared.test.ts:279` for finalize/period delete |
| WB4 | BR4 | `forecast/recipe/recipe-bom.item.shared.ts:129` `loadItemBomNeeds` | ACTIVE FG forecast after stock allocation × recipe line | `recipe-bom.item.test.ts:27` (AC6), `:39` (AC7) | PASS | |
| WB5 | BR5 | `recipe-bom.item.shared.ts:149` (`plan_purchase` or recipe use) | own gross + component need; non-flagged FG is a component only | `recipe-bom.item.test.ts:52`, `:69` | PASS | |
| WB6 | BR6 | `recipe-bom.item.shared.ts:41,235` | component safety + own safety line; KT same rule | `rm-forecast.read.shared.test.ts:118` (AC9) | PASS | |
| WB7 | BR7 | `apps/api/src/lib/planning/recipe-bom.utils.ts:11,55`; `quantityInItemUnit` (`packages/shared/src/lib/unit-ratio.ts`) | unit conversion; guard above `MAX_SAFE_INTEGER` | `recipe-bom.item.test.ts:172` "BR7: a result above Number.MAX_SAFE_INTEGER is a 400"; `:106` (AC15) | PASS | |
| WB8 | BR8 | `forecast/internal/forecast.stock.shared.ts:31,71` `loadLiveStockOfItems` | GOOD on STANDARD, QC_INCOMING, IN_TRANSIT; HOLD, REJECT, outlets out | `forecast.stock.shared.test.ts:259` (AC10 = 73), `:273` (AC11) | PASS | web: `recommendation-columns.test.tsx:314` |
| WB9 | BR9 | `forecast/rm/internal/rm-forecast.read.shared.ts:49` | Open PO and Prodev supply 0 for items | `rm-forecast.read.shared.test.ts:134` (AC12) | PASS | Open PO need check reverted in `462205c88` (false 404 on rm-tmp) |
| WB10 | BR10 | `rm-planning.item-scope.shared.ts:75,101` `resolveItemPlanningGroups` | preferred supplier; category fallback | `rm-planning.item-scope.test.ts:144` (AC13) | PASS | |
| WB11 | BR11 | `rm-planning.item-scope.shared.ts:66` `isTesterItem`; `packages/shared/src/forecast/rm/planning-constants.ts:7` | FG `KT` + flag; RM `KA-`; TESTER wins | `rm-planning.item-scope.test.ts:167` (AC14); `rm-planning.scope.test.ts:63` (KA first) | PASS | |
| WB12 | BR12 | anchor router mount removed from `forecast/rm/rm-forecast.route.ts`; web `features/forecast/settings` anchor files removed | `/anchor-groups` falls to `GET /:item_id` → 422 | `rm-forecast.run.refusal.test.ts:89`; web `use.settings.test.tsx:503`; `recommendation-columns.test.tsx:264` | PASS | |
| WB13 | BR13 | `forecast/rm/rm-forecast.service.ts:250` `saveWorkOrder`, `:314` reset, `:425` `approveItemWorkOrder`, `:441` / `:454` correction | bucket key checked after the lock; change row per write | `rm-forecast.work-order.service.test.ts:61` (AC17); `sign-off.item-work-order.routes.test.ts:49` (AC17b) | PASS | |
| WB14 | BR14 | `sign-off-content.shared.ts:23,54` (tuple with `wo.item_id`) | item WO hashes `item_id`; Prodev keeps `rm_id` | `sign-off.item-key.test.ts:51` (AC18), `:75` (AC19) | PASS | |
| WB15 | BR15 | `purchase/po/candidates/candidates.open-work-orders.shared.ts:19`; `candidates.service.ts:175,201` (`item_id IS NULL`) | item WO not a candidate | `candidates.item-kandidat-wo.test.ts:34` (AC20) | PASS | |
| WB16 | BR16 | `forecast/rm/note/note.service.ts:50` (`item_id_month_year`) | note version, override, visibility on items | `note.routes.test.ts:111` (AC21); `rm-planning.read.test.ts:79`; `rm-planning.scope.test.ts:91` | PASS | |
| WB17 | BR17 | `planning-constants.ts:10`; `rm-planning.item-scope.shared.ts:39`; `sign-off-content.shared.ts:93` | SKU compare | `rm-planning.item-scope.test.ts:126`, `rm-forecast.read.shared.test.ts:189` (AC22) | PASS | |
| WB18 | BR18 | `forecast/rm/internal/rm-planning.source.shared.ts:29`; `recipe-bom.item.shared.ts:134,236` | `temporary_view`: no Toko and Gudang, Top 6 boost | `recipe-bom.item.test.ts:132`; `rm-forecast.routes.test.ts:195` (AC23) | PASS | |
| WB19 | BR19 | `packages/shared/src/forecast/rm/rm-forecast.schema.ts:21-25,71` | `item_id` in request and path; identity in the row | `rm-forecast.mapper.test.ts:315`; `rm-forecast.work-order.routes.test.ts:65` (old RM slug → 400) | PASS | `recommendation_base` removed in `daece2948` |
| WB20 | BR20 | `forecast/rm/rm-forecast.route.ts` (29 `requirePerm` / `requireAnyPerm` guards; `:114-133` item approve and correction) | keys unchanged | `rm-forecast.work-order.routes.test.ts:65` (401/403, AC25), `:146`, `:231` | PASS | |
| WB21 | BR21 | `forecast/discontinue/material/material.service.ts:63`; `prodev/recommendation/recommendation.service.ts:103` (`item_id: null`); web `features/forecast/discontinue/components/material-note-text.tsx:5` | legacy readers see old rows only; note read-only | `material-work-order.service.test.ts:141`; `rm-planning.legacy-tester.test.ts:64`; `material-note-readonly.test.tsx:26` | PASS | |

Test paths without a folder are under `apps/api/src/test/forecast/` (API) or `apps/web/src/test/forecast/` (web).
Code paths without a prefix are under `apps/api/src/modules/application/`. The suites ran green at O7 and after the r1 fixes (ledger).

## Security review

| Track | Evidence file | High/medium open | Result |
|---|---|---|---|
| be | `docs/reviews/2026-12-09-item-s3b1-rm-recommendation-be-security.md` (Status PASS, Re-review after `ae86ce964` and the F1 fix, F1 closed) | 0 | PASS |
| fe | `docs/reviews/2026-12-09-item-s3b1-rm-recommendation-fe-security.md` (Status PASS, Re-review after the N1 fix and fe-r1) | 0 | PASS |
| qa | QA final security review of the delta `af3e2dae0..0ce3b1e58` (this report, below) | 0 | PASS |

QA final security review (flow §3, QA final review), delta `af3e2dae0..0ce3b1e58`, 13 production files:
- API: the item detail answers 404 for every item outside the need source (`rm-forecast.read.shared.ts:253-254`). It was 404 for Others only, so the change narrows what a reader sees. `recommendation_base` leaves the report headers and values. No route, `requirePerm`, query, or raw SQL changed.
- Contract: `recommendation_base` leaves `RmPlanningColumnSchema` (`packages/shared/src/forecast/rm/rm-planning.schema.ts:21-26`). An old client that sends it gets 422 on the strict enum.
- Web: the correction form moved to react-hook-form with a schema derived from the shared request schema (`recommendation-correction-form.schema.ts`). The delete runs through `ConfirmDialog`, and the rm-tmp print columns use the shared helper. Other changes are wording only.
- Added lines hold no `dangerouslySetInnerHTML`, `innerHTML`, Web Storage, `window.open`, `$queryRawUnsafe`, or permission-key change (grep of the added lines).
- `<Can>` keys of the panel are unchanged; the backend bucket check decides (`rm-forecast.service.ts:425-466`). `check:security` passed at `0ce3b1e58`.
Result: no finding.

Q2 fix delta `0ce3b1e58..7a35b1b5d` (`sidebar.config.ts`, tests): only the group title changes; the React key ends as on `staging`. No permission gate, `<Can>`, URL, or data path changes, so it has no security surface. Its CODE delta review runs under the orchestrator.

`check:security`: PASS at `0ce3b1e58` (268 files, ledger "verify after r1 fixes").
CODE review (another model family): Codex gpt-6-luna medium. Tracks: fe r1 REVISE → r2 APPROVED; be r1 REVISE → r2 APPROVED.
Whole branch: r1 REVISE at `af3e2dae0` (11 medium: 8 accepted and fixed, 3 rejected with evidence; 9 low accepted) → r2 APPROVED at `0ce3b1e58`, 0 findings.
Records: `docs/reviews/2026-12-09-item-s3b1-rm-recommendation-code-branch-r1.md`, `-r2.md`.

## Findings

| ID | Severity | Found in | Description | Owner position | Status |
|---|---|---|---|---|---|
| Q1 | medium | BB2 (live S1(c)), QA final review r1 F1 and r2 F1 | BR8 (README:159) and the `ui.md` wireframes (Kertas Tester: "… Safety \| Stok \| Total Need …") name one "Stok" column. In FG mode `/forecast/rm` redirects to FFO (`planning-navigation.ts:6`, unchanged). The group tables show the stock only as a "Stok: n" line in the Net Stock cell, beside "Net Stock" and "Stok + Open PO", as before S3b without "Di QC". AC10 passes. Decision: (a) FE adds a "Stok" column to the group tables, or (b) SA/ARC reword BR8 and `ui.md` to "one Stok value (in the Net Stock cell); no Di QC column". `ui.md` also does not name the redirect, and its Screens table rows still read `planned`. | SA/ARC (decision), then FE or ARC | closed: user decision 2026-12-09, option (b) docs change in `dad37466e` (BR8, `ui.md` redirect and Screens rows; lesson L525); rerun BB2, BB11, BB15 PASS |
| Q2 | low | live console | Sidebar gives the "Forecast RM" and "Sementara" groups the same title "Rekomendasi" when FG Forecast is active (`sidebar.config.ts:844`). React logs a duplicate key warning (`sidebar-nav.tsx:196`), and two menu groups read the same. The file is unchanged on this branch; it came from `staging` (#854). | FE | fixed in `c8fced0f9` (merged `73a89ace0`) and `e14443cab` (stable key, merged `7a35b1b5d`): the Sementara group reads "Rekomendasi Sementara"; rerun BB36, BB37 PASS |
| Q3 | low | Security review | The Re-review lines of both evidence files predate the CODE branch r1 fixes (`af3e2dae0..0ce3b1e58`: be-br1, be-br1b, be-br1c, fe-br1). `check:security` passed at `0ce3b1e58`, and CODE r2 approved that delta. | BE, FE | closed by the QA final security review of that delta (Security review section, QA final review r1 F2) |
| Q4 | low | Ledger | `docs/team.md` asks for `self-review BE` and `self-review FE` ledger rows. The ledger holds that evidence in the T15 and T21 rows (stage `launch`, checkpoint, evidence files) but had no row with those stage names. | BE, FE | fixed in `dad37466e` (ledger rows `self-review BE` at `0c850066a`, `self-review FE` at `7b9ce02d9`) |

Note (not a finding): the KA need in BB16 includes non-flagged KTL (an ACTIVE FG whose recipe uses KA), 0.431 KG. BR4 sums every ACTIVE FG, so this follows the rule.

## Sign-off

- [x] Every BB and WB row is PASS.
- [x] No high or medium finding is open.
- [x] No password, token, cookie, or reset link appears in the evidence.

QA sign-off: Mikael (QA position, through the O7b QA session), 2026-12-09.
