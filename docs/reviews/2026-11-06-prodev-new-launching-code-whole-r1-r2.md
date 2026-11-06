# CODE review r1–r2 (scope: whole branch), Prodev New Launching

- Reviewed commit r1: 1040ee6c (diff 4d3bb092..1040ee6c, the merge base with main; 224 code files in 9 slices, w8 and w9 rerun as w8a, w8b, w9a, w9b)
- Reviewed commits r2 (fix-only): be 41d58de3 (diff 4a016c64..41d58de3), fe 9a979d17 (diff 489b2367..9a979d17)
- Reviewer: Codex CLI (codex-cli 0.167.0), model `gpt-6-luna`, effort high, `codex exec -s read-only`
- Specs and raw replies: `/tmp/prodev-new-launching/code-w-*.spec|out`, `/tmp/prodev-new-launching/code-w2-*.spec|out`

## Round 1 verdicts

| Slice | Scope | Verdict |
|---|---|---|
| w1 | contract, Prisma, migration, Postman, docs | REVISE (F1 medium) |
| w2 | Prodev backend module | REVISE (F1 medium, F2 low) |
| w3 | Prodev backend tests, contract tests | APPROVED (F1 low) |
| w4 | `lib/planning`, forecast changes | APPROVED |
| w5 | inventory FG, purchase candidates, PO `prodev-sources` | APPROVED (F1 low) |
| w6 | Prodev FE components | REVISE (F1 medium) |
| w7 | Prodev FE services, hooks, schemas | REVISE (F1 high) |
| w8 | PO, Forecast RM, RBAC FE | BLOCKED (incomplete read); rerun w8a, w8b APPROVED |
| w9 | routes, UI tests, stepper, sidebar | REVISE (F1 medium, incomplete read); rerun w9a, w9b APPROVED |

## Findings and dispositions

| Finding | Severity | Disposition |
|---|---|---|
| w1 F1 S12/D13: no CHECK on Prodev Work Order quantity and correction quantity | medium | accepted; fixed in 9cbc4bc6 (migration `20261106200000_prodev_quantity_checks` + migration test) |
| w2 F1 D12/BR22: forecast row version repeats after an edit deletes the rows (ABA) | medium | accepted; fixed in fd8d2499 (Projection version floor; run version = max(previous, projection version − 1) + 1) |
| w2 F2 BR1/S22: step-2 lookup cut at 100/200 rows without a signal | low | accepted; fixed in 41d58de3 (400 over the limit) |
| w3 F1 T09: the EXPLAIN test is no N+1 proof | low | rejected: T09 is a manual review (backend-verify); the test only checks the plan; the orchestrator records the N+1 review in the finish report |
| w5 F1 BR12: FG import uses `warnings`, docs said row error | low | accepted as docs: SEC-04 kept `warnings`; BR12, api.md, flow.md aligned in f06c33e9 |
| w6 F1 FD10: inactive list error shows on the detail | medium | accepted; fixed in 9a979d17 |
| w7 F1 BR15: a stale reference BOM response writes into another row | high | accepted; fixed in 3a949e11 |
| w9 F1 FD04: route loader `staleTime: "static"` overrides 30 s | medium | rejected: FD05 requires `context.queryClient.query({ ...opts, staleTime: "static" })` in loaders; the component observer keeps 30 s from the query factory (ui.md) |

## Round 2 (fix-only)

### Track be

Verdict: APPROVED  
Summary: **[Certain]** Ketiga temuan putaran pertama tertutup. Pemeriksaan kode tidak menemukan bug, regresi, atau tes penting yang masih hilang pada fix ini.

Round 1 status:  
w1 F1 — closed — Constraint CHECK membatasi kuantitas Work Order Prodev dan koreksi; tes migrasi mencakup INSERT dan UPDATE.  
w2 F1 — closed — Versi Projection melewati versi forecast tertinggi sebelum penghapusan; tes menguji PATCH lama setelah run baru.  
w2 F2 — closed — Lookup mengambil satu baris di atas batas dan mengembalikan 400 jika terlampaui; tes mencakup batas tepat dan batas terlampaui.

Findings:
- Tidak ada.


### Track fe

Verdict: APPROVED
Summary: [Certain] Kedua temuan ronde pertama tertutup oleh perubahan dan tes yang sesuai. Tidak ada bug atau regresi baru yang saya temukan pada diff FE.
Round 1 status:
w6 F1 — closed — `useProdevProjection` kini memakai status query aktif saja; tes mereproduksi error cache pada query daftar tak aktif.
w7 F1 — closed — respons BOM kini dibuang jika FG atau referensi berubah; tes mencakup kedua perubahan itu.

Findings:
- None.


## Loop result

Whole-branch CODE review gate closed: APPROVED in round 2 (cap 2). Merged as 5db40c09 (be) and 9e8d39bb (fe).

## Head moved after approval (Manual merge rule item 3)

- Diff 9b74a220..1d9bff98: PRD row `implemented`, L089–L090 with guards, test fix f3e26340 (grep 6d, FD05).
- Reviewer: codex `gpt-6-luna` high, `codex exec -s read-only`.

Verdict: APPROVED
Summary: [Certain] Tes tetap menyimpan error pada key list yang sama, lalu membuktikan state detail tetap sukses. Edit dokumentasi mengikuti standar penulisan dan tidak menambah izin worker yang tidak aman.

Findings:
- None.

