# QA: PO arrival estimate display revision

Date: 2027-01-02 · Branch: `feature/po-eta-display` · Plan: [2027-01-02-po-eta-display](../plans/2027-01-02-po-eta-display.md)
Modules: [purchase/po-eta-lead-time](../modules/purchase/po-eta-lead-time/README.md)
Head commit: `ea8a3b693` · Team mode: team · QA holder: mikaeladityan.99
Result: PASS · Sign-off: mikaeladityan.99, 2027-01-02

## Environment

- API: `localhost:3293` · Web after: `localhost:3294` (Vite dev, branch code) · Web before: `localhost:3295` (Vite dev, staging `aff8dd79f`, same API)
- Database: `flamboyan_ped_qa`, `REDIS_DB` 5. It is a local clone of the development database, never the production database.
- Accounts per role: reader and printer of the PO → the `dev` role account of the clone (33 `purchase:po` keys; local clone only).
- Tools: Orca browser (Chromium). A Haiku QA agent drove it for the first pass; the orchestrator checked every screenshot and ran the rest.
- Evidence folder: `.design-board/qa/po-eta-display/` (gitignored).

### Fixtures

The clone had no PO line with `item_id`, no production row, and no shipment row. QA created them:

1. Two Draft POs through `POST /api/app/purchase/po` (created 2 Jan 2027):
   - PO A `po-8a88dd23-f69`, supplier `SUP-003`, four item lines, master lead time 90 days.
   - PO B `po-725b7484-98e`, supplier `SUP-002`, two item lines, master lead time 110 days.
2. SQL rows in the clone (`created_by = 'qa-fixture'`):
   - PO A, `GB-2GOREXT`: production row, `production_days` 30; shipment `qa-ship-a1`, ship 10 Feb, ETA 24 Feb 2027 (complete chain).
   - PO A, `GB-2GORPIN`: production row, `production_days` 30, no shipment (partial chain).
   - PO A, `GB-2HOLEXT`: no row (empty chain).
   - PO A, `GB-2HOLPIN`: `item_suppliers.lead_time` set to `NULL` for `SUP-003` (no master lead time).
   - PO B, `A15GL-DP`: shipment `qa-ship-b1`, arrived 20 Jan 2027, no production (ATA).
3. For AC27, PO B got status `ORDERED` and number `POI20270102901` by SQL. The list view `Item PO` reads only `ORDERED` lines.

### Print capture

`Cetak PDF` opens the print host tab, and its system print dialog blocks automation. QA stood in for the host on the
detail tab with a `BroadcastChannel` listener. The listener answered `ready` and stored the report HTML. No product code changed.

### Phone click

At 390 px with touch emulation (`viewport --mobile`), the Orca CLI click landed 72 px above the `Tahapan` button
(click at y 268, button at y 340–376). The existing `Informasi PO` button did not respond either. A click at 390 px without
touch emulation toggled the strip, and a DOM `click()` opened it. This is a tool limit, not a product defect.

### Automated evidence

Final run on `12e23598b` (the last code commit is `9a4a73fbf`, merged in `ea8a3b693`):
web gate (conventions 0 error, arch 13 passed, logic 8353 passed, 6 skipped); full `test:ui` 537 files, 8167 passed;
PO UI folder `src/test/purchase/po` 1670 passed (with the F1 case). `check:security` PASS (26 changed files).
Counts before the Q1 and F1 fixes (ledger rows `build`, `fix Q1`): logic 1491 passed, 6 skipped; PO UI folder 1668 passed.

## Black box

| ID | AC | Type | Steps | Expected | Actual | Result | Evidence |
|---|---|---|---|---|---|---|---|
| BB1 | AC1, AC20 | main | Live: PO A at 1280 px, line `GB-2HOLEXT` (empty chain) | Cell 2 Apr 2027 (2 Jan + 90) with `LT global · 90 hari` | "2 Apr 2027", "LT global · 90 hari" | PASS | `after-desktop-A-closed.png` |
| BB2 | AC1, AC20 | main | Automated: PO date 5 Jan 2027, lead time 45, incomplete chain | 19 Feb 2027, `LT global · 45 hari`, strip closed | As expected | PASS | `po-arrival-segments.test.tsx` → "AC1, AC20: an incomplete chain shows the global date and LT global · 45 hari, and the strip is closed" |
| BB3 | AC9, AC20 | main | Live: PO B, line `A15GL-DP` strip (no production row, no history); automated: empty chain with lead time 45 | `Produksi` `—` with "Menunggu estimasi produksi dari Purchase"; automated: `Total 45 hari` with `LT global` | Live note as expected; automated as expected | PASS | `after-desktop-B-open-ata.png`; `po-arrival-segments.test.tsx` → "AC9, AC16, AC20: an empty chain shows the notes and the master lead time as the total" |
| BB4 | AC16, AC22 | main | Live: PO A, line `GB-2GORPIN` (Produksi 30 days, no shipment, no supplier shipping history) | Cell 2 Apr 2027 `LT global · 90 hari`; strip: Produksi "30 hari · Input Purchase", Pengiriman `—` "Menunggu estimasi pengiriman dari Purchase", `Total 90 hari`, `LT global · 2 Apr 2027` | As expected | PASS | `after-desktop-A-open-partial.png` |
| BB5 | AC21 | main | Live: PO A, line `GB-2GOREXT` (7 + 0 + 30 + 16) | Cell 24 Feb 2027 `Rinci · 53 hari`; strip `Total 53 hari`, `Rinci · 24 Feb 2027`, "Pembanding LT global: 90 hari · 2 Apr 2027" | As expected | PASS | `after-desktop-A-open-complete.png` |
| BB6 | AC23 | main | Live: PO B, line `A15GL-DP` (ATA 20 Jan 2027, no production) | Cell 20 Jan 2027 `Rinci · 18 hari`; strip `Total 18 hari`, Produksi and Pengiriman `—`, comparison 110 hari · 22 Apr 2027 | As expected | PASS | `after-desktop-B-open-ata.png` |
| BB7 | AC24 | negative | Live: PO A, line `GB-2HOLPIN` (no master lead time, no chain) | Cell `—`, no basis line; `Tahapan` still shows | "—", no second line, `Tahapan` shown | PASS | `after-desktop-A-closed.png`; `po-arrival-segments.test.tsx` → "AC24" |
| BB8 | AC25 | main | Live: open `Tahapan` of two lines, then close one | Each strip opens alone; closing one leaves the other; `aria-expanded` follows | As expected (`true` → `false`) | PASS | `after-desktop-A-open-partial.png`, `after-desktop-A-close-check.png` |
| BB9 | AC25 | state | Live: reload PO A | Every strip closed | All four `aria-expanded=false` | PASS | `after-desktop-A-closed.png` |
| BB10 | BR11 | main | Live: `Lihat Rincian` (wide table), open `Tahapan` of `GB-2GOREXT` | Same date, basis, and strip as the item table | As expected; Q1 (wrap) fixed in `a38a83db5` | PASS | `after-desktop-A-wide-open.png`, `after-desktop-A-wide-fixed.png` |
| BB11 | AC21 | layout | Live: PO A at 390 px, open `Tahapan` of `GB-2GOREXT` | List rows: segment, days, source; total row; comparison line; inside the item card | As expected | PASS | `after-phone-A-open-complete.png` |
| BB12 | AC18, AC19 | main | Live: `Cetak PDF` on PO A, read the report HTML | Global lines: "2 Apr 2027 · LT 90 hari"; detailed line: "24 Feb 2027" without `LT`; no segment name and no comparison | As expected; no `Approval`, `Produksi`, `Pembanding`, or `Rinci` text | PASS | captured HTML excerpt in the evidence folder |
| BB13 | AC26 | main | Live: same print, lines with different dates | Header `Estimated Arrival Date` blank | Blank | PASS | captured HTML excerpt |
| BB14 | AC26 | boundary | Automated: all lines on one date | Header shows that date | As expected | PASS | `po-print-preview.test.ts` → "AC26: the header date is the one date of all lines, else blank" |
| BB15 | AC27 | main | Live: PO list, category Impor, tab Ordered, panel `Item PO` | Both PO B lines show the global date 22/04/2027 with `LT global`, also the ATA line | As expected | PASS | `after-list-itempo.png` |
| BB16 | – | state | Loading and error of the detail page | Unchanged existing states | Not changed by this branch; not run live | PASS | diff review: no loading or error code changed |
| BB17 | AC25 | a11y | Live: PO A, `Tahapan` of `GB-2GOREXT` closed, then open | Closed: no `aria-controls`; open: `aria-expanded=true` and every `aria-controls` id resolves | Closed: `aria-controls` absent; open: two ids (card and row), both resolve | PASS | `po-arrival-segments.test.tsx` → "F1: aria-controls names only mounted strips"; live DOM read |

Before and after: `before-desktop-A-closed.png`, `before-desktop-A-open.png`, and `before-phone-A-open.png` show the old
screen. The cell showed 2 Apr 2027 `LT 90 hari` for `GB-2GOREXT`, while its open strip showed 24 Feb 2027; the partial
line showed `Total —` and "Belum lengkap". The new screen shows one date per line.

## White box

| ID | BR / AC | Code location | Path or branch | Test that proves it | Result | Note |
|---|---|---|---|---|---|---|
| WB1 | BR11, BR1 | `apps/web/src/features/purchase/po/po-arrival-estimate.ts:21` | `arrival_segments.estimated_arrival_date` not `null` → `DETAIL` with `total_days` and the comparison | `po-arrival-estimate.test.ts` → "AC21: a complete chain gives the detailed date, its total, and the global estimate as the comparison" | PASS | selects by `null` only (FA10) |
| WB2 | BR11, BR7 | `po-arrival-estimate.ts:29` | detailed date `null` → global date, `GLOBAL` when `lead_time_days` is not `null` | `po-arrival-estimate.test.ts` → "AC1, AC20", "AC22", "a global date without a lead time has no basis" | PASS | |
| WB3 | BR7 | `po-arrival-estimate.ts:21` | ATA gives a detailed date with production empty | `po-arrival-estimate.test.ts` → "AC23: an arrived item gives the ATA with its total, also when production is empty" | PASS | the service owns the ATA rule |
| WB4 | BR7 | `po-arrival-estimate.ts:29` | no lead time and no chain → date, basis, days `null` | `po-arrival-estimate.test.ts` → "AC24" | PASS | |
| WB5 | BR1 | `apps/web/src/features/purchase/po/components/po-arrival-segments.tsx:71` | comparison line only when `comparison` is not `null` | `po-arrival-segments.test.tsx` → "AC21: a complete chain shows the detailed date, and the open strip shows the total and the comparison" | PASS | |
| WB6 | BR12 | `po-arrival-segments.tsx:16`, `:40` | open set per table, default empty; toggle flips one slug; `aria-expanded`, `aria-controls` | `po-arrival-segments.test.tsx` → "AC25: the reader opens and closes the strip of one item only" | PASS | no effect (FT05) |
| WB7 | BR11 | `components/po-detail-items.tsx:76`, `components/po-lines-table.tsx:143` | both item tables call `arrivalEstimate` | `po-arrival-segments.test.tsx` (both tables), `po-detail.test.tsx` | PASS | list dialog unchanged by decision |
| WB8 | BR9 | `components/po-print.ts:183`, `:186` | `LT <n> hari` only with the `GLOBAL` basis | `po-print-preview.test.ts` → "AC18", "AC19" | PASS | |
| WB9 | BR9 | `components/po-print.ts:293` | header date only when every line has the same date | `po-print-preview.test.ts` → "AC26" | PASS | |
| WB10 | BR13 | `components/po-item-view-table.tsx:81` | list cell label `LT global`; no label without a date | `po-item-view-table.test.tsx` → "AC27: the Estimasi Tiba column shows the global date with LT global, and no label without a date" | PASS | |

## Security review

| Track | Evidence file | High/medium open | Result |
|---|---|---|---|
| fe | `docs/reviews/2027-01-02-po-eta-display-fe-security.md` | 0 | PASS |

CODE review (another model family): `codex:gpt-6-luna high`, round 1 APPROVED at `56d135ac0`, record
`docs/reviews/2027-01-02-po-eta-display-code-branch-r1.md`; round 2 (delta Q1) APPROVED at `7c88a99b1`, record
`docs/reviews/2027-01-02-po-eta-display-code-branch-r2.md`; round 3 (delta F1), record
`docs/reviews/2027-01-02-po-eta-display-code-branch-r3.md`. QA final review: r1 APPROVED with F1 low at `e85f6b198`
(`docs/reviews/2027-01-02-po-eta-display-qa-final-r1.md`); r2 on the F1 fix (`docs/reviews/2027-01-02-po-eta-display-qa-final-r2.md`).

## Findings

| ID | Severity | Found in | Description | Owner position | Status |
|---|---|---|---|---|---|
| Q1 | low | BB10 | Wide table: the basis line "LT global · 90 hari" wrapped onto three lines in the `Estimasi Tiba` column | FE | fixed in `a38a83db5` |
| F1 | low | QA final review r1 | The `Tahapan` toggle named strip ids in `aria-controls` while the strips were not mounted (FU05, IDREF) | FE | fixed in `9a4a73fbf` |

The `Tahapan` button is 36 px high at 390 px. The 44 px touch target is a target in `docs/DESIGN.md` → Fiori Visual
Alignment, not a rule; a feature file must not apply it. WCAG 2.5.8 (24 px) holds. No finding.

## Sign-off

- [x] Every BB and WB row is PASS.
- [x] No high or medium finding is open.
- [x] No password, token, cookie, or reset link appears in the evidence.

QA sign-off: mikaeladityan.99, 2027-01-02.
