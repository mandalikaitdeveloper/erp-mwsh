# PO below Work Order and gap marker FE UIT

Status: partly run 2026-11-06 (coordinator Playwright run, user go-ahead in the session).
FE source: branch `feature/po-wo-qty-gap`, commits `b9a99ecf` (T3), `c1045573` (T4), `1b9c7b86` (T7); API fix `796e6ae0` (T6).
Plan: [`2026-11-06-po-wo-qty-gap`](../plans/2026-11-06-po-wo-qty-gap.md).

## Scope and environment

- FE routes: `/forecast/rm?group=FFO` (General Recommendation), `/purchase/candidates/fragrance`, `/purchase/po/<slug>` (Ubah Draf).
- FE: Vite dev server on port 3001; API on port 3000, both from the worktree.
- Database: `flamboyan_po_wo_gap`, a disposable clone of the local development database. Never use the development or production database for write cases.
- Storage, queue, or sheet targets: none.

## Actors and permissions

The 2026-11-06 run used the seeded system Developer account. A system position passes every permission check (L054),
so the permission cases stay `Not run`.

| Actor | Permission keys | Use |
| --- | --- | --- |
| A0 system developer | all (system) | 2026-11-06 run |
| A1 purchasing staff | `purchase:fragrance:read`, `purchase:fragrance:write` | draft edit |
| A2 RM planner | `forecast:read`, `forecast:rm:read` | Open PO marker |

## Fixtures

| ID | Data | How to create |
| --- | --- | --- |
| F1 | RM FO-GOR: General WO Oct 2026 `APPROVED` 25 000; PO `ORDERED` dated Oct 2026 with one line 10 000 allocated to it | SQL on the disposable database (ledger row "visual") |
| F2 | RM FO-GOR: General WO Nov 2026 `APPROVED` 20 000; draft PO from "Tambah ke PO", no destination warehouse | SQL for the WO; "Detail" → "Tambah ke PO" on `/purchase/candidates/fragrance` |

## Case matrix

| ID | Actor | Steps | Expected result | Result |
| --- | --- | --- | --- | --- |
| U-01 | A0 | F1; open `/forecast/rm?group=FFO` at 1440×900 | Open PO cell Okt 2026 has the "≠ WO" pill and a warning border; other months unchanged | Pass (`/tmp/po-wo-qty-gap/visual/hover-1440.png`) |
| U-02 | A0 | F1; hover the Okt 2026 cell | Tooltip "PO 10.000 · WO 25.000 · selisih -15.000"; the cell label carries the same text | Pass |
| U-03 | A0 | F1; same at 390×844 | Pill not clipped; tooltip readable | Pass (`hover-390.png`) |
| U-04 | A0 | F2; Ubah Draf, Qty Pesan 5000 | No "Qty Pesan tidak boleh lebih kecil dari total alokasi Work Order"; hint "Alokasi Work Order dipotong menjadi 5.000. Sisa Work Order tetap terbuka." | Pass (`form-hint-1440.png`; the number format was fixed in T7 and re-checked in U-05) |
| U-05 | A0 | F2, no warehouse; Qty Pesan 4000; Simpan Perubahan | PUT 200; stored ordered 4 000, manual 0, allocation 4 000; WO stays 20 000 `APPROVED`; hint shows "4.000" | Pass |
| U-06 | A1 | F2; same as U-05 | Same result with a non-system account | Not run |
| U-07 | A2 | F1; open `/forecast/rm?group=FFO` | Marker visible read-only; click behavior of the Open PO cell unchanged | Not run |
| U-08 | A0 | Amend drawer on an `ORDERED` PO line with a WO allocation; lower the quantity below the WO | No WO-quantity error; floor is cancelled + received + Incoming | Not run (path unchanged by this branch) |

## Evidence

Automated coverage: `apps/web/src/test/purchase/po/form/po-form-wo-cut.test.ts`, `apps/web/src/test/forecast/rm/work-order-po-gap.test.ts`,
`apps/web/src/test/forecast/rm/components/recommendation-columns.test.tsx`, `apps/api/src/test/forecast/rm/rm-forecast.read.shared.test.ts`,
`apps/api/src/test/purchase/po/po.routes.test.ts`. Browser results: U-01 to U-05 above; screenshots in `/tmp/po-wo-qty-gap/visual/` (scratch, not committed).
