# CODE review r2 — Recommendation approval, merge phase (combined review)

- Reviewed commit: 1fe3f666fc (delta 54713bd0df..1fe3f666fc)
- Reviewer: Codex CLI, model gpt-6.2-sol, effort high, `codex exec -s read-only`, 1 slice, delta-only
- Codex account: `CODEX_HOME=~/.codex` (promax), as the user chose (L655)
- Verdict: REVISE (1 medium, 1 low)
- Round: 2
- Review checkout: detached scratch checkout at 1fe3f666fc; `git status --short` empty before and after

## Slice S

Verdict: REVISE
Summary: [Certain] Satu temuan medium masih terbuka. Kedua respons penghambat dapat menampilkan satuan yang berbeda dari detail PO setelah nama satuan master berubah.

Findings:
- id: R2-F1
  severity: medium
  rule: BR15, BR24, PO QC Items BR23
  path: apps/api/src/modules/application/forecast/recommendation/recommendation.read.shared.ts:161
  evidence: Pembacaan unit dan respons 409 di `recommendation.revise.shared.ts:70` memakai `COALESCE(unit.name, poi.rm_uom_snapshot)`. Detail PO di `apps/api/src/modules/application/purchase/po/po.service.ts:280` mendahulukan snapshot. Setelah satuan master diubah dari `KG` ke `GRAM`, penghambat dapat menampilkan `10 GRAM` untuk baris yang masih tercatat sebagai `10 KG` di PO.
  fix: Dahulukan `rm_code_snapshot` dan `rm_uom_snapshot` pada kedua pembacaan. Gunakan data master saat snapshot kosong. Uji baris dengan nama satuan snapshot yang berbeda dari nama master.
- id: R2-F2
  severity: low
  rule: "-"
  path: apps/web/src/features/purchase/po/candidates/components/candidates-list.tsx:244
  evidence: Saat filter aktif dan hasilnya memuat harga tersembunyi, keterangan subtotal kehilangan jumlah kandidat sebelum filter. Untuk 3 dari 20 kandidat, cabang baru hanya menampilkan jumlah kandidat yang dihitung dan dikecualikan dari 3 hasil tersebut.
  fix: Tampilkan juga `3 dari 20 kandidat` saat filter aktif, bersama jumlah kandidat yang dihitung dan dikecualikan.

Round 1 status:
- m1-R1-F1: fixed. `material.service.ts:462–467` menerapkan Priority sebelum memeriksa keanggotaan pilihan.
- m1-R1-F2: partly fixed. Kontrak, dialog, dan indikator membawa SKU dan satuan per baris. Prioritas snapshot masih salah pada kedua pembacaan, sesuai R2-F1.
- m1-R1-F3: fixed. `candidates-list.tsx:242–246` dan `candidates-print.ts:154` memberi label subtotal dan menampilkan kedua jumlah.
- m1-R1-F4: fixed. `planning-report.ts:150` mengambil label Priority dari `PRIORITY_OPTIONS`.
- m1-R1-F5: fixed. `recommendation.controller.ts:93` mengambil alasan dari hasil validasi skema bersama.
- m1-R1-F6: fixed. Kedua berkas tes menyisakan satu `useApprovalRelease()` di tingkat berkas, pada `po.allocation-gate.test.ts:23` dan `candidates.approvers.test.ts:43`.
- m2-R1-F1: fixed. Baris terpilih yang keluar dari filter Priority memicu pemeriksaan 409 di `material.service.ts:467`.
- m2-R1-F2: partly fixed. Kedua respons mengirim rincian per baris PO, tetapi satuan dapat berbeda dari detail PO, sesuai R2-F1.
- m2-R1-F3: fixed. `recommendation-sheet-table.tsx:57` membuka Rincian untuk satu penghambat dengan beberapa baris. Tes di `recommendation-sheet.test.tsx:228` memeriksa kedua kuantitas.
- m2-R1-F4: fixed. Kedua dialog memakai `normalizedTextLength`. `text.area.tsx:51` melepas batas teks mentah saat penghitung normalisasi dipakai.
- m2-R1-F5: fixed. Renderer PDF aktif menampilkan `Non-Priority` melalui pemetaan di `planning-report.ts:150`.
- m2-R1-F6: fixed. Pemanggilan `useApprovalRelease()` di dalam kedua blok `describe` sudah dihapus.

Coverage: Seluruh delta ronde 2 dan 12 temuan ronde 1. Pemeriksaan mencakup kontrak bersama, kedua pembacaan penghambat PO, detail PO, ekspor, subtotal, formulir, dan perubahan tes terkait.

Limitations: Tinjauan statis atas delta dan berkas yang tersedia. SHA mengikuti informasi pengguna. Git, tes, dan gate tidak dijalankan.

## Dispositions (orchestrator, ARC)

- R2-F1 (medium): accepted. Both blocker reads take the PO line snapshots first (`rm_code_snapshot` for the SKU, `rm_uom_snapshot` for the unit), like the PO detail
  (`po.service.ts:280`), and the master values only when a snapshot is empty. Test a line whose snapshot unit differs from the master unit name.
- R2-F2 (low): accepted. With a filter on, the subtotal note also says "<n> dari <total> kandidat".
