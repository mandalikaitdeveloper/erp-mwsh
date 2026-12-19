# Item S12c-2 — rehearsal on the production clones

Status: implemented ([plan](../../../plans/2026-12-19-item-s12c2-rehearsal.md), branch `feature/item-s12c2-rehearsal`). Rules: [README](README.md) BR13, BR20, BR21. Gate steps: [runbook.md §6](runbook.md#6-release-gate-steps). Development result: [gap-analysis.md](gap-analysis.md).

This file records the run on clones of the production databases, dumped read-only on 2026-12-19. It holds counts, codes, and timings only: no person, customer, or supplier name, no price, and no connection value (plan note N9).

## 1. Result

| Deployment | Release gate, FG Forecast mode | Release gate, RM Issuance mode | Script control totals | Mode of production |
|---|---|---|---|---|
| `mandalika` | **0 GAP** | **0 GAP** | 59 of 59 equal | PERCENTAGE, FG Forecast active |
| `flamboyan` | **0 GAP** | **0 GAP** | 73 of 73 equal | MODEL, FG Forecast off |
| `performance` | **0 GAP** | **0 GAP** | 56 of 56 equal | MODEL, FG Forecast active |

The 0 GAP result holds with the mapping file of each deployment (§3), which also carries the data steps of Q34, Q36, Q37 as `PAIR`, `UNIT`, and `OTHERS` rows (Q42): production data is not changed before the window. In the final run (T32), clone B is the raw production dump plus the mapping file; its legacy rows are unchanged after the apply. Clone A simulates the same steps through the `main` endpoints, on the local clone only, so the gate compares equal states. Every class of difference that the runs found is decided by the user (README Q33–Q41) and covered by a gate rule (plan T24, T29) or by a data step. The final run (T27) uses the carried stock balance of BR9 (Q38) and skips the balance of an item in Trash (Q40).

Build under test: side A `origin/main` at `3a20e5205` (production runs `210467dea`, which differs only by a test fix). Side B: this branch, all 36 `staging` migrations that production lacks, then `item:migrate --apply`. Rule `ID1` (no value relation) removed 0 rows in every report.

## 2. Source and target per deployment

| Item | `mandalika` | `flamboyan` | `performance` |
|---|---|---|---|
| Last migration of production | `20261214130000_tracking_production_batches` | same | same |
| Dump size (custom format) | 2.38 MB | 0.79 MB | 0.94 MB |
| FG / RM / paired before the pre-window steps | 374 / 467 / 77 | 603 / 81 / 0 | 147 / 252 / 12 |
| Paired after the pre-window steps | 85 | 0 | 20 |
| Items planned (FG + RM) | 756 (374 + 382) | 684 (603 + 81) | 379 (147 + 232) |
| Unique categories | 60 | 18 | 14 |
| Supplier rows / recipes (lines) | 689 / 256 (1,283) | 0 / 0 | 250 / 104 (518) |
| Issuance rows | 11,060 | 2,145 | 640 |
| Stock rows in the cutover month | 1,093 | 0 | 40 |
| Keys carried from an earlier month (Q38) | 211 RM, 2,838,742 units (the S12e audit of 2026-12-19 also counts 39 FG keys last in 2026-07 to 2026-09, 557,225 units, 10 paired: 250 keys in all; [parity-audit-mandalika.md](parity-audit-mandalika.md)) | 0 | 0 (the 2 FG keys are in Trash) |
| Keys skipped for Trash (Q40) | 0 | 0 | 2 FG, 25,000 units |

## 3. Blockers and mapping files

| Deployment | First dry run | Resolved by | Mapping file rows |
|---|---|---|---|
| `mandalika` | 17: `SKU_COLLISION` 8, `SKU_MISSING` 2, `SUPPLIER_NO_PREFERRED` 3, `SUPPLIER_LEAD_TIME_INVALID` 4 | Q34, Q42: the 8 collisions are FGs also used as RM: `PAIR` rows. The rest by the other mapping kinds | 17: `SKU` 2, `PREFERRED_SUPPLIER` 3, `LEAD_TIME` 4, `PAIR` 8 |
| `flamboyan` | 0 | – | header only |
| `performance` | 8: `SKU_COLLISION` 8 | Q36, Q37, Q42: `PAIR` rows, `UNIT` rows (PCS) for 3 SKUs, `OTHERS` rows for 17 paired FG | 29: `PAIR` 8, `UNIT` 4, `OTHERS` 17 |

The mapping files hold no secret. They stay in the deploy owner's storage and are not committed (runbook §5). The final run uses the file of the rehearsal.

## 4. Classes found and their decisions

| Class | Deployment, mode | Rows (first run) | Cause | Decision | Gate rule |
|---|---|---|---|---|---|
| P | `mandalika`, FG Forecast | 74 | An FG item with "Rencanakan Pembelian" allocates its gross forecast against its stock, then its open PO, before its components (rm-items BR26a) | Q35 intended | `forecast/rm-items#ID9`, `#ID9-RECOMMENDATION` |
| R | `mandalika`, RM Issuance | 3 | A paired FG without the stock flag counts its own item stock (rm-items ID5) | Q35 intended | `forecast/rm-items#ID5-R` |
| ID3 | `performance`, both | 12 + 12 | One item category per name, case folded (BR5) | Q8 (existing) | `ID3` |
| X1-MODEL | `performance`, FG Forecast | 23 | Whole-unit floor of `main` with the MODEL M1 read (rm-items ID6) | Q29 (existing) | `forecast/rm-items#ID6-X1` with the M1 read |
| O | `performance`, RM Issuance | 1 | The item takes Others from its FG; safety = average × 0% | Q37 data step: remove the Others flag of 17 paired FG | none |
| S | `performance`, RM Issuance | 1 | A paired FG outside ACTIVE and FAVOURITE counts its own issuance in the safety (BR24) | Q37 intended | `forecast/rm-items#ID10` |
| Stock months | all (found by the QA black box) | not a gate class | BR9 read the cutover month only: a key without a cutover-month row started at 0 | Q38: carry the latest balance (BR9 changed, plan T25, T26) | – |
| Trash stock | `performance` | apply refused | The carried balance held stock of 2 FG in Trash; the item ledger refuses it | Q40: skip and list (plan T28) | – |
| C | `mandalika`, RM Issuance | 38 | `main` plans with the current-month stock only; items count the carried balance | Q41 intended | `forecast/rm-items#ID11` |

"Corrected lines (Q30)": 63 KT member lines on `mandalika` (none elsewhere). The old value is 1 / yield (0.00391, 0.00431, 0.006944) except KTP-PEL with 0.001724, the data error known since S12c-1.

## 5. Timing (local Mac, Apple Silicon, PostgreSQL 18.4)

| Step | `mandalika` | `flamboyan` | `performance` |
|---|---|---|---|
| `prisma migrate deploy` (36 migrations) | 0.82 s | 0.65 s | 0.64 s |
| `item:migrate` dry run | 0.34 s | 0.18 s | 0.21 s |
| `item:migrate --apply` | 1.46 s | 0.47 s | 0.53 s |
| Gate export per side and mode | about 3–5 s | about 3 s | about 3 s |

The script needs seconds at production size. The window is set by the deploy steps and the queue drain, not by the script.

## 6. What the rehearsal changed in the tools and docs

- Gate rules P, R, S, ID3, and the MODEL M1 read; the export holds the M1 inputs, the Di QC of side A, and the build settings (plan T24). Rule C and the tolerance of R, S, C (T29).
- The script carries the latest stock balance up to the cutover month and skips the balance of an item in Trash (BR9, Q38, Q40; plan T25, T26, T28).
- Lesson L575: a clone build reached the real Google Sheet of a deployment through its production sheet ids; nothing was written. Every clone process now runs with external IO off.
- Runbook §2 gained the mapping rows of Q34, Q36, Q37 (Q42), the role rename after the release (Q39), and the Trash list of Q40.
- The script gained the mapping kinds `PAIR`, `UNIT`, `OTHERS` (plan T30) and the gate reads the mapped pairs (T31).
