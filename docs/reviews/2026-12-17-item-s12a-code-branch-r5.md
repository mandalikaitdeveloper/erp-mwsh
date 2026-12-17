# Item S12a — CODE review branch r5 (QA fixes)

Reviewed SHA: 62c4221bc · Reviewer: codex exec -s read-only, gpt-6-luna, effort high · Diff: git diff ba974caf8..62c4221bc (scripts and tests) · 3 slices · Verdict: REVISE

## Slice q1

Verdict: REVISE  
Summary: [Certain] Perubahan memberi label stabil pada beberapa blocker dan refusal, tetapi blocker `SKU_MISSING` masih memakai format lama.

Findings:
- id: F1
  severity: low
  rule: -
  path: apps/api/scripts/item-migration/blockers.ts:146
  evidence: Pesan `SKU_MISSING` menghasilkan `RM tanpa barcode: <name> (id:<uuid>)`, bukan label stabil `RM tanpa barcode <name> (id:<uuid>)`. Tes baru tidak memeriksa teks blocker ini.
  fix: Gunakan `rmWithoutBarcodeLabel(item.name, item.source_id)` untuk pesan ini, lalu tambahkan assertion untuk blocker `SKU_MISSING`.

Coverage: Membaca kedua berkas diff lengkap dan meninjau helper label, blocker, serta refusal staging. Tidak menjalankan tes sesuai instruksi.

Limitations: Diff slice ini tidak memuat perubahan untuk Q1–Q3; saya tidak dapat menilai perbaikannya dari berkas yang diberikan.

## Slice q2

Verdict: REVISE  
Summary: **[Certain]** Q1 is covered, including the exact 409 check, continued RM read, and per-side run state. Q2 still loses RM identity in forecast results; ID7 misses mapping values for paired RMs; Q4’s missing-barcode blocker still uses a different label.

Findings:
- id: F1
  severity: medium
  rule: Q2
  path: apps/api/scripts/item-gate/compare.ts:98-100
  evidence: RM result records call `rename` with `id: null`. A no-barcode RM result therefore cannot match an `RM,id:<uuid>` mapping row and can produce false GAPs.
  fix: Preserve the RM source ID on result rows and pass it to `renameSku`.
- id: F2
  severity: medium
  rule: Q3
  path: apps/api/scripts/item-gate/mapping.ts:53-66
  evidence: Mapping values are keyed by the mapping row’s source SKU. But side A supplier rows for a paired RM use the paired FG code as their SKU [export-data.ts](/private/tmp/claude-501/s/147391391358/scratchpad/rv-branch/apps/api/scripts/item-gate/export-data.ts:94). ID7 values mapped from that RM therefore do not match those rows.
  fix: Resolve ID7 values to the effective item SKU for paired RM sources, using the side A source identity.
- id: F3
  severity: low
  rule: Q4
  path: apps/api/scripts/item-migration/blockers.ts:146
  evidence: The no-barcode blocker uses `RM tanpa barcode: <name> (id:<uuid>)`; the requested stable label is `RM tanpa barcode <name> (id:<uuid>)`.
  fix: Build this blocker message with `rmWithoutBarcodeLabel`.

Coverage: Read all five saved diff chunks in order. Reviewed the API error handling, result export, source-aware mapping, intended ID7 rules, report header, relevant tests, and the no-barcode blocker label.  
Limitations: Did not run tests or inspect git state, as instructed.

## Slice q3

Verdict: REVISE  
Summary: [Certain] Perilaku Q1–Q3 sesuai implementasi dan tes pada delta. Q4 belum konsisten: blocker SKU_MISSING masih memakai teks label lama.

Findings:
- id: F1
  severity: low
  rule: -
  path: apps/api/scripts/item-migration/blockers.ts:146
  evidence: Blocker SKU_MISSING menghasilkan `RM tanpa barcode: ${item.name} (id:...)`, bukan label stabil `RM tanpa barcode <name> (id:<uuid>)`.
  fix: Gunakan `labelOf(item)` untuk teks blocker agar format label konsisten tanpa mengubah jenis blocker atau resolver.

Coverage: Membaca keempat chunk berurutan; meninjau implementasi dan tes terkait Q1–Q4, termasuk kasus negatif Q1–Q3 dan label blocker.
Limitations: Tes tidak dijalankan sesuai instruksi.

## Dispositions

- Q4 label (low, q1-F1 = q2-F3 = q3-F1): accepted; `SKU_MISSING` uses the stable label.
- q2-F1 (medium): accepted; side A maps the API result `rm_slug` to the RM id with SQL on clone A, so an `id:` mapping row joins RM results.
- q2-F2 (medium): accepted. `resolveMapping` accepts LEAD_TIME and PREFERRED_SUPPLIER rows of a paired RM and resolves them to the FG item (`blockers.ts:249-262`), while side A reports paired rows as FG; ID7 must key on the effective item.
