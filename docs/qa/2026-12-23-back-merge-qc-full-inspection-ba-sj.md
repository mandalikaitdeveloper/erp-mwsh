# QA: back-merge-qc-full-inspection-ba-sj

Date: 2026-12-23 · Branch: `feature/qc-back-merge-full-inspection-ba-sj` · Plan: [2026-12-23-back-merge-qc-full-inspection-ba-sj](../plans/2026-12-23-back-merge-qc-full-inspection-ba-sj.md)
Modules: [qc/full-inspection](../modules/qc/full-inspection/README.md), [qc/form-templates](../modules/qc/form-templates/README.md), [qc/final-decision](../modules/qc/final-decision/README.md), [qc/special-test](../modules/qc/special-test/README.md)
Head commit: `5a40db9820` (code) · Base: `ee020374bb` · Main merge targets: `e113537cee` (#1077–#1079), `6ce6ff1311` (#1085) · Team mode: team · QA holder: Mikael Aditya N
Result: PASS (17 BB and 11 WB PASS; 0 open findings) · Sign-off: Mikael Aditya N (QA), 2026-12-23

Scope: the plan `## Discovery` and `## Addendum`, black box AC1–AC14 and AB1–AB3, white box BR1–BR11 (`docs/qa/README.md`). The BR, AC,
and AB rows live in the plan. The module folders carry the main rows of #1077, #1078, #1079, and #1085, which this branch keeps (BR1, BR9).

## Environment

- API tests: `bun test` against the test database `flamboyan_qcbm3_test` (name contains `_test`), its parallel clones `_w1`–`_w4`, and the
  test Redis 6380. Never the production database or the dev database `flamboyan_qcbm3`.
- AC12 database: `flamboyan_qcbm3_base`, made by `migrate deploy` of the `ee020374bb` migrations, then the branch migrations.
- Live browser QA: API on port 3113 against the disposable database `flamboyan_qcbm3_qa_test` with `REDIS_DB=12` (Redis 6383); web on
  port 3123 (Vite dev with a copy of the repo config whose proxy targets 3113; `VITE_API_URL` empty, `API_URL` 3113). The seed ran the repo
  seed (`SEED_TARGET_DB`), then the QC test fixtures: `seedHeldLot` (a quality HOLD without a plan and a quantity HOLD), `seedDirectLot` with
  `PLAIN_HOLD` (a quality HOLD with a plan), and `arrivalWithoutSj` (an IMPORT arrival without an SJ number). Harness and screenshots:
  `.design-board/qa/qcbm3/` (gitignored). No file upload: the dev `.env` has real S3 keys.
- Accounts: route tests build a token with an exact key set. The live run used a local QA account of the `developer` role (`is_system`) with
  a random local password. No password, token, or cookie is in this report.
- Browser: Orca browser split pane, driven by a Haiku subagent; the QA holder checked the screenshots.

Legend: `api/` = `apps/api/src/test/`, `web/` = `apps/web/src/test/`, `shots/` = `.design-board/qa/qcbm3/shots/`. "→" separates a test file and its test title.

## Test runs

| Exit | Command (from the repo root) | Commit | Result |
|---|---|---|---|
| 0 | `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api gate` | `5a40db9820` | conventions, arch (128 pass), typecheck green |
| 0 | `bun run --cwd packages/shared gate` | `5a40db9820` | 3380 pass |
| 0 | `bun run --cwd apps/api test` (4 parallel workers) | `5a40db9820` | 13442 pass, 0 fail (`api-full3.log`; the earlier `api-full2.log` is invalid: the disk was full and Postgres was down) |
| 0 | `bun run --cwd apps/api test:migration` (alone, after the API suite, L620) | `5a40db9820` | 1419 pass, 0 fail (a first run had 2 replay-hook 120 s timeouts in `qc-penyerahan-to-handovers` and `qc-audit-event-type-main-values`; both pass alone and in the rerun) |
| 0 | `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/web gate` | `5a40db9820` | 7144 logic tests pass |
| 0 | `bun run --cwd apps/web test:ui` | `5a40db9820` | 6497 pass |
| 0 | `bun run --cwd apps/web build` | `5a40db9820` | built |
| 0 | `bun run --cwd apps/api postman:validate` | `5a40db9820` | valid |
| 0 | `bun run check:bun`; `bun scripts/check-parity.ts --strict` | `0b103abfa7` | Bun 1.4.5; 0 error, 0 warn |
| 0 | `bun run check:security -- --base ee020374bb --head HEAD` | `0b103abfa7` | PASS (439 changed files, 2 security scopes) |
| 0 | `check-plan-gate`, `check:workflow`, `check:golden`, `check:positions --base ee020374bb`, `check-commit-msg --range ee020374bb..HEAD` | `0b103abfa7` | ok (commit-msg: 5 advisory subject-length warnings, all on main commits) |
| 0 | `bun .agents/skills/lessons-learned/scripts/lessons.ts check` | `0b103abfa7` | ok (654 lessons) |
| 1 | AC58 `rg` of `docs/modules/item/release/README.md` AC58, verbatim with its three exclusions | `0b103abfa7` | no match (positive control: 120 files on `e113537cee`) |
| 0 | AC58 (1) catalog query (`pg_attribute`, `pg_enum`, `pg_proc`, `pg_trigger`, `pg_class`, `pg_constraint` of schema `public`, and the bodies of the `qc_incomings*` functions) on `flamboyan_qcbm3_base` and `flamboyan_qcbm3_qa_test` | `0b103abfa7` | no `sj_` or `SURAT_JALAN` name; no function body reads `sj_number` |
| 0 | `cmp` of `20261222090500_qc_full_inspection`, `20261222160000_qc_hold_actions`, `20261223090000_qc_no_destructive_test` with `git show 6ce6ff1311:<path>` | `0b103abfa7` | 3 equal |
| 0 | AC12: `migrate deploy` of the `ee020374bb` migrations into `flamboyan_qcbm3_base`, then `migrate deploy` and `migrate status` of the branch | `ec1f7385d9` | applied exactly 5 folders, in order: `20261222090500`, `20261222160000`, `20261222230000`, `20261223090000_qc_no_destructive_test`, `20261223100000_qc_internal_delivery_note_repair`; up to date |

The commits after `5a40db9820` change only `docs/` (`git diff --stat 5a40db9820 HEAD -- apps packages` is empty), so the runs on
`5a40db9820` hold for the head (`POLICY.md` → Manual merge rule, item 3).

## Black box

| ID | AC | Type | Steps | Expected | Actual | Result | Evidence |
|---|---|---|---|---|---|---|---|
| BB1 | AC1 | main | Run the ported main API tests of `qc/incoming` (full inspection, hold actions, internal SJ, supplier batch), `qc/issue`, `qc/penyerahan`, `purchase/tracking` | Each passes with its main assertion; only item fixtures (BR2) and names (BR3) differ | The whole API suite passes; every test title that main added exists in the branch or under its renamed title (title check of `e113537cee` and `6ce6ff1311`, 0 missing) | PASS | Full API suite on `5a40db9820`; CODE r1 S2 judged the six deviations of the ledger T6 and T25 rows valid |
| BB2 | AC2 | main | Run the main web tests of the full inspection card, the BA section, the inspection form print, and the receive dialog | Each passes | As expected | PASS | `test:ui` 6497 pass; web gate 7144 pass; `web/qc/incoming/ba-hold-print.test.ts`, `incoming-full-inspection-move.test.tsx`, `incoming-receive-dialog.test.tsx` |
| BB3 | AC3 | negative | Arch test `frozen-legacy-tables`; `rg -n -e rawMaterial -e rm_id -e raw_materials` on the changed files under `apps/*/src` | No new reader of a frozen table; nothing new | As expected | PASS | api gate arch 128 pass; CODE r1 S1 point 2 and S3 point 2: no raw material read added |
| BB4 | AC4 | negative | AC58 `rg` verbatim | No file | No file | PASS | Test runs, AC58 `rg` row |
| BB5 | AC5 | main | An IMPORT arrival without an SJ number; Terima Fisik with "Tidak ada nomor SJ" and the suggested internal number | Nomor SJ = the internal number, marked internal; the tracking shipment shows the mark | Live: Nomor SJ and Tanggal SJ hide, "Nomor internal" shows `SJ-2612-IMP-001`; after the save the header shows `SJ-2612-IMP-001 · 23 Des 2026` with "Nomor internal", lot `LOT-202612-00003` batch B-QA-1 | PASS | `shots/l1-02-mark.png`, `shots/l1-03-saved.png`; `api/qc/incoming/incoming.internal-sj.receive.test.ts` → "AC89: without an SJ file, the Incoming gets the internal number as SJ number and Tanggal terima as SJ date; the lot B-2411 is HOLD in Gudang QC"; `packages/shared/src/purchase/tracking/tracking.schema.test.ts` → "BR67: a received shipment carries the mark of an internal SJ number beside delivery_note_number and delivery_note_date (H06)" |
| BB6 | AC6 | main | Empty `_test` database: `migrate deploy`; `cmp` of the BR4 folders | Every migration applies; up to date; byte-equal | As expected | PASS | Ledger T2 and T20 (empty database `flamboyan_qcbm3_empty`); `cmp` row |
| BB7 | AC7 | main | A database in the production state of main `20261222230000` (old names, main body); run the repair | BR5 names, no `sj_` on `qc_incomings`, the guard refuses a second replacement | As expected | PASS | `api/migration/qc-internal-delivery-note-repair.migration.test.ts` → "the repair runs without error and gives every object its delivery note name; no sj_ name is left on qc_incomings", "after the repair the replacement passes once; the second replacement and a replacement of a cancelled row are refused by the guard", "a second run of the repair changes nothing" |
| BB8 | AC8 | main | A database that ran the BR5 file; run the repair | No error; catalog and guard unchanged | As expected | PASS | same file → "the repair is a no-op for the names, and the definitions stay equal", "the guard of that database still works after the repair: one replacement passes, the second is refused" |
| BB9 | AC9 | main | `lessons.ts check` | ok; no duplicate id | ok (654) | PASS | Test runs; main L610–L616 are staging L648–L654 |
| BB10 | AC10 | main | Full API suite, `test:ui`, `test:migration` | Each passes, the S12f and #1049 tests included | As expected | PASS | Test runs |
| BB11 | AC11 | main | Replay a receive answer that main stored with `sj_number` and `sj_number_internal` | The answer shows `delivery_note_number` and `delivery_note_number_internal: true` | As expected | PASS | `api/qc/incoming/incoming-stored-result.shared.test.ts` → "AC11: a receive answer stored under main with sj_number_internal replays with the delivery note names" |
| BB12 | AC12 | main | `cmp` of the #1085 folder; deploy on an empty database and on a database at `ee020374bb` | Equal; the #1085 folder before the repair; exactly 5 new folders | As expected | PASS | `cmp` row; AC12 row of Test runs |
| BB13 | AC13 | main | Run the ported `qc-no-destructive-test.migration.test.ts` on the staging folder names and item lots | AB15 refuses destructive data and changes nothing; AC54 commits and keeps the other objects | As expected | PASS | `api/migration/qc-no-destructive-test.migration.test.ts`: 41 pass (ledger T22); CODE r1 S2 point 4 |
| BB14 | AC14 | negative | Title check of #1085; `rg` of the dropped fields on `3eabe49fdb`, HEAD, `6ce6ff1311` | 0 missing titles; no line that main does not have | 159 titles, 0 missing; 224 → 90 lines, equal to main apart from a `text-destructive` CSS class | PASS | Ledger T21 |
| BB15 | AB1 | abuse | `delivery_note_number_absent: true` with a `delivery_note_number` or a `delivery_note_date` | 400 at that field | As expected | PASS | `packages/shared/src/qc/incoming/incoming.schema.test.ts` → "AB32: the mark with an SJ number is refused at delivery_note_number", "AB32: the mark with an SJ date is refused at delivery_note_date (BR65: the server sets the date)"; `api/qc/incoming/incoming.internal-sj.receive.test.ts` → "AB32: an Incoming that stores an SJ number answers 400 QC_STATE_INVALID at delivery_note_number_absent, after the version checks; nothing is saved" |
| BB16 | AB2 | abuse | Replace an internal SJ number a second time | The guard refuses it | As expected | PASS | BB7 and BB8 guard tests; `api/qc/incoming/incoming.internal-sj.replace.test.ts` |
| BB17 | AB3 | abuse | Change the hold texts without `qc:incoming:decide` | 403 | As expected | PASS | `api/qc/incoming/incoming.hold-action.routes.test.ts` → "AC11, AC12, AB4: 401 without a token, and 403 for each missing key alone" |

Live rows of the new screens (main behavior on the staging item model):

| ID | Screen | Steps | Expected | Actual | Result | Evidence |
|---|---|---|---|---|---|---|
| LV1 | Tindak Lanjut Hold, quality HOLD without a sampling plan | Open the HOLD | No "Pindahkan ke Sortir 100%" (`offersFullSort` needs a sample size; same code as main) | Only Release and "Mulai Cek 2" | PASS | `shots/l2-01-hold.png` |
| LV2 | Sortir 100% (#1077) | A quality HOLD with a plan (80 pcs, Ac 7 / Re 8); "Pindahkan ke Sortir 100%" and confirm | The lot moves; the BA stays | Toast "LOT-QCSP-2c7f5e03-0 dipindahkan ke Sortir 100%"; Cek Kualitas shows "MENUNGGU SORTIR" with "Isi Hasil" (main label "Menunggu sortir") | PASS | `shots/l2-03-sortable.png`, `shots/l2-04-sorted.png` |
| LV3 | Hitung 100% (#1077) | A quantity HOLD; "Pindahkan ke Hitung 100%" and confirm | The lot moves | Toast "LOT-202612-00002 dipindahkan ke Hitung 100%"; Cek Kuantitas shows "MENUNGGU HITUNG 100%" | PASS | `shots/l2-05-count.png` |
| LV4 | Berita Acara texts (#1078) | "Isi Berita Acara", type in Akar Permasalahan, Simpan | The text shows on the BA card | "Teks QA uji" under Akar Permasalahan; the other fields "Belum diisi" | PASS | `shots/l3-01-ba.png`, `shots/l3-02-saved.png` |

Not run live: the print preview of the BA and of the inspection form. "Cetak Penerimaan Barang" opened `print-host.html`, and the system
print dialog held the Orca browser runtime, so no screenshot exists. The print content is covered by `web/qc/incoming/ba-hold-print.test.ts`
and the inspection form print tests (`test:ui`, web gate).

## White box

| ID | BR | Check | Evidence | Result |
|---|---|---|---|---|
| WB1 | BR1 | Main hunks of #1077–#1079 kept in every conflict path | CODE r1 S1 and S3: `git show --remerge-diff` of `72bf2dd38b` on every conflict path of `apps/api/src`, `packages/shared/src`, `apps/web`; no lost hunk | PASS |
| WB2 | BR2 | Items only; stock posts on the item ledger | CODE r1 S1 point 2; T21 `5a40db9820` counts `itemStockMovement` (arch AC24); live LV2 and LV3 ran on item lots | PASS |
| WB3 | BR3 | `delivery_note_*` names in code and contract; `LEGACY_KEYS` maps `sj_number_internal` | AC58 `rg`; `apps/api/src/modules/application/qc/incoming/internal/incoming-stored-result.shared.ts` (`LEGACY_KEYS`); BB11 | PASS |
| WB4 | BR4 | Two main folders byte-equal | `cmp` row | PASS |
| WB5 | BR5 | `20261222230000_qc_internal_sj` has the BR5 names | `apps/api/prisma/migrations/20261222230000_qc_internal_sj/migration.sql`; AC58 (1) catalog query | PASS |
| WB6 | BR6 | The repair renames old objects only when they exist and always sets the BR5 body | `apps/api/prisma/migrations/20261223100000_qc_internal_delivery_note_repair/migration.sql` (`DO $$` block with `current_schema()`, then `CREATE OR REPLACE FUNCTION`); BB7, BB8 | PASS |
| WB7 | BR7 | Main lessons renumbered | `docs/lessons/README.md` rows L648–L654; `lessons.ts check` ok | PASS |
| WB8 | BR8 | Staging-only behavior stays | Full API suite with the S12f and #1049 tests; `test:migration` 1419 pass; the four CI shards untouched (`.github/` not in the diff) | PASS |
| WB9 | BR9 | No reader or writer of the dropped fields; staging-only destructive posting removed | BB14; `apps/api/src/modules/application/qc/internal/goods-issue.shared.ts` holds no `special_test_id` or `special_sample_qty` (it did at `ee020374bb`); CODE r1 S1 point 5 | PASS |
| WB10 | BR10 | The #1085 folder byte-equal | `cmp` row | PASS |
| WB11 | BR11 | The repair folder sorts after the #1085 folder | `ls apps/api/prisma/migrations` ends with `20261223090000_qc_no_destructive_test`, `20261223100000_qc_internal_delivery_note_repair`; AC12 | PASS |

## Security review

- Backend evidence: [be-security](../reviews/2026-12-23-back-merge-qc-full-inspection-ba-sj-be-security.md), Status PASS (with the #1085 addendum).
- Frontend evidence: [fe-security](../reviews/2026-12-23-back-merge-qc-full-inspection-ba-sj-fe-security.md), Status PASS (with the #1085 addendum).
- The three new routes keep their main `requirePerm` keys (`qc.incomingRelease`, `qc.incomingDecide`, `qc.incomingCount`) and the QC
  category scope; the web reads moved from a Purchase key to the QC category key (CODE r1 S1, S3).
- `check:security` PASS on the head.

## Reviews

- DESIGN+PLAN: r1, r2 APPROVED; addendum r3 APPROVED.
- CODE: [r1](../reviews/2026-12-23-back-merge-qc-full-inspection-ba-sj-code-r1.md) APPROVED (three slices, no finding).

## Findings

None open. Notes:

- The build stopped once on a full Mac disk (Postgres PANIC "No space left on device"); the user freed space, and the suite ran again green.
- The first live run could not log in: the QA web ran without `VITE_API_URL`, so the browser called port 3000. A QA setup fault, not a product fault.

## Sign-off

QA: Mikael Aditya N, 2026-12-23. Every BB, LV, and WB row PASS; no open finding. Ready for the end stop.
