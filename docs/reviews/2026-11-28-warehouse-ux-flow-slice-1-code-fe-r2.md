# CODE review r2 — warehouse ux-flow slice 1, track fe

- Reviewed commit: 7cff58d56 (no code change since r1)
- Reviewer: codex:gpt-6-luna, effort medium (Orca workers)

## Slice fe-3 r2 — reply (verbatim, msg_987e0f92a529)

Verdict: APPROVED
Summary: [Certain] Saya membaca seluruh berkas implementasi, tes, dan elemen UI terkait untuk slice fe-3. Dua temuan round 1 tetap tertolak sesuai disposisi; saya tidak menemukan defect baru dengan bukti yang tersedia.

Findings:
- None.

Coverage: outlet-supply-dialog.tsx; outlet-supply.queries.ts; outlet-supply.service.ts; use.outlet-supply.ts; tiga test outlet-supply; elemen Jaringan Pasokan dan Dialog Ubah Outlet yang Disuplai di ui.md; aturan reset selection, last-save-wins, dan hak baca Outlet dari disposisi.
Limitations: Tidak menjalankan tes atau gate sesuai instruksi; pembacaan bagian Elements awal terpotong oleh batas output, lalu bagian dialog dibaca terpisah. Tidak memeriksa API backend di luar bukti disposisi.

Note: the first r2 attempt stopped after the SHA check (escalation `msg_rest_d6e2e890609ef4e9450a4807`); the same session got per-file read steps and then answered.

## Slice fe-4 r1 retry — reply (verbatim, msg_c5a268856fdc)

Verdict: REVISE
Summary: [Certain] Supply dialog filtering may omit valid options because it fetches only the first 500 warehouses; the edit workflow then cannot preserve existing targets outside that page. I reviewed the assigned slice and found one medium finding.

Findings:
- id: F1
  severity: medium
  rule: AC (warehouse supply options completeness)
  path: apps/web/src/features/warehouse/components/warehouse-supply-dialog.tsx:44
  evidence: Options are filtered from optionsQuery.data.items; the query requests only take: 500 (per security evidence), so valid STANDARD/type-compatible warehouses after the first 500 are unavailable, including existing selections that may be silently dropped on save.
  fix: Ensure the option query includes all eligible warehouses or preserve current selected slugs and support searching/pagination across the full set.

Coverage: Read AGENTS.md; reviewed assigned production files and tests, diff, and FE security evidence; assessed permission gates and supply schema alignment.
Limitations: Module docs and rules output was truncated during inspection; no tests or gates run as instructed.

## Dispositions

- fe-3: APPROVED; both r1 findings stay rejected with the r1 evidence.
- fe-4 F1 (medium): **rejected**. The option read `GET /api/app/warehouse?stock_role=STANDARD&take=500` is the approved supply design (`docs/modules/warehouse/supply/ui.md:91`), with the design decision "the option count is about 5–50 Warehouses (DS-O02)" (supply ui.md → Design decisions). This branch did not change the option query (`useWarehouseSupplyOptions` unchanged); it only made the dialog one-directional. The seed and the dev data hold 6 Warehouses. Recorded as an accepted low risk: revisit when a deployment passes 500 Warehouses.
