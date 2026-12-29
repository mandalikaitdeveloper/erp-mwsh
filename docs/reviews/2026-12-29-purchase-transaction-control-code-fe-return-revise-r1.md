# CODE review r1 — purchase transaction control, fe-return-revise track

- Reviewed commit: `c18a6a8c72` (diff `9b05ef0511..c18a6a8c72`, 29 files)
- Reviewer: codex `gpt-6-luna`, effort high, read-only cli, detached review worktree `/tmp/purchase-revision/PU3/rv-fe-ret`
- Author: claude-sonnet-5-5 workers (T61–T64), orchestrated by claude-opus-5-5
- Slices: c2-s1 (T61 dialog, T64 evidence), c2-s2 (T62, T63)
- Verdict: REVISE (c2-s1: 1 medium, 1 low; c2-s2: 1 medium, rejected)

## c2-s1

Verdict: REVISE  
Summary: **[Certain]** Satu temuan medium: tombol tetap aktif saat preview memakai hasil tersimpan dan sedang dimuat ulang. Ini memungkinkan pengiriman tanpa menunggu dampak terbaru.

Findings:
- id: c2-s1-F1
  severity: medium
  rule: DS-M07, FQ07
  path: apps/web/src/features/purchase/po/work-order-return/components/work-order-return-dialog.tsx:292
  evidence: `isLoading` pada preview bersama bernilai false jika query sudah punya data, meskipun refetch masih berjalan. Saat pilihan WO yang pernah dipreview dipilih lagi, pengguna dapat mengirim sementara jawaban lama tampil dan preview terbaru masih berjalan.
  fix: Nonaktifkan tombol selama preview sedang fetching, termasuk refetch dengan data tersimpan. Atau pastikan status preview menunjukkan “siap” hanya setelah jawaban untuk input aktif selesai dimuat.
- id: c2-s1-F2
  severity: low
  rule: FQ07
  path: apps/web/src/test/purchase/po/work-order-return/work-order-return-dialog.test.tsx
  evidence: Tes menunggu preview pertama selesai dan memeriksa tombol disabled saat preview tanpa data sedang dimuat. Tes belum mencakup input yang pernah dipreview lalu dipilih kembali ketika refetch berjalan.
  fix: Tambahkan kasus tersebut dan pastikan tombol tetap disabled sampai preview untuk input aktif selesai.

Coverage: Membaca penuh diff c2-s1 dalam segmen 150 baris; memeriksa berkas fitur dan tes terkait; task row T61 dan T64; bagian WO return pada `ui.md`, `api.md`, `data.md`, dan `flow.md`; aturan frontend FA01, FF01–FF02, FS10, FS12, FQ07–FQ08; checklist review dan security frontend; `docs/DESIGN.md`; serta berkas bukti security. Memeriksa preview debounce dan jawaban usang, panggilan API persis, alasan, penanganan 400/409, idempotency, Alert penghapusan, dan alur hasil tidak pasti.

Limitations: Tidak menjalankan tes atau gate sesuai instruksi. Otorisasi pada mount dialog belum termasuk slice ini; bukti security menyebut pemeriksaan mount pada T76 setelah integrasi.

## c2-s2

Verdict: REVISE
Summary: **[Certain]** Perubahan UI dan kontrak yang diperiksa sesuai dengan aturan yang disetujui. AC20 belum punya tes yang membuktikan teks 409 tampil pada dua jalur edit WO di RM.

Findings:
- id: c2-s2-F1
  severity: medium
  rule: -
  path: apps/web/src/features/forecast/rm/components/recommendation-work-order-panel.tsx:44
  evidence: `failureMessage` kini memanggil `workOrderLinkedMessage(error)`, tetapi diff tidak menambahkan tes untuk jalur ini atau `work-order-dialog.tsx`; tes AC20 yang ditambahkan hanya merender `WorkOrderSaveDialog` di jalur Discontinue. Respons 409 pada edit WO RM karenanya bisa berhenti ditampilkan dengan pesan yang disyaratkan tanpa membuat tes slice ini gagal.
  fix: Tambahkan tes untuk kedua jalur edit WO RM yang mengirim `WORK_ORDER_LINKED_TO_PO` dan memastikan nomor PO serta instruksi tampil.

Coverage: Membaca AGENTS.md dan `.agents/prompt-review.md`; membaca penuh diff `/tmp/purchase-revision/PU3/review/c2-s2.diff` dalam potongan 150 baris; membaca baris rencana T62 dan T63; memeriksa ketentuan `ui.md` U15, layar Recommendation unit panel dan Bell popover, matriks izin, daftar tipe notifikasi di `enums.ts` dan schema notifikasi, serta aturan frontend, checklist security frontend, dan token desain. Memeriksa tes yang ditambahkan untuk dialog revisi, Status PO, hasil approve, error WO, dan navigasi bell.

Limitations: Tidak menjalankan tes atau gate sesuai instruksi. Route backend tidak tersedia pada branch ini; pemeriksaan otorisasi route, perilaku backend, dan bukti hasil tes worker tidak dapat dilakukan.

## Dispositions

- c2-s1-F1 (medium): accepted. The button reads `isLoading`, which stays false during a refetch with cached data. Fix dispatched to the track owner.
- c2-s1-F2 (low): accepted, fixed with F1 (test of the refetch of an earlier input).
- c2-s2-F1 (medium): rejected. Both RM WO edit paths have an AC20 test of the 409 text in the slice diff: `apps/web/src/test/forecast/rm/components/recommendation-work-order-panel.test.tsx:56` (panel correction form) and `apps/web/src/test/forecast/rm/components/work-order-dialog.test.tsx:239` (WorkOrderDialog, toast text and the dialog stays open).


## Tail (log audit)

The c2-s2 reader stopped at diff line 620 of 788. Slice c2-s2t read lines 621-788 at `7f41993a72` (the files of this slice are unchanged since `c18a6a8c72`): APPROVED, no finding.

Verdict: APPROVED  
Summary: **[Certain]** Tidak ada temuan high atau medium pada perubahan slice ini. Bell membuka tujuan yang sesuai untuk kedua tipe notifikasi, dan pesan konflik WO memakai `po_numbers` dengan fallback saat detail tidak tersedia.

Findings:
- Tidak ada.

Coverage: Membaca diff **621–700** dan **701–788**; baris plan **T62** dan **T63**; `AGENTS.md` dan `.agents/prompt-review.md`; aturan frontend serta checklist frontend code-review dan security-review. Memeriksa bagian terkait di `docs/modules/purchase/transaction-control/{README.md,ui.md,api.md,data.md,flow.md}`, `docs/DESIGN.md`, shared notification schema dan enum, serta implementasi dan tes dalam diff untuk revise, Status PO, hasil approval, pesan 409 WO, navigasi bell, dan permission `forecast:rm:submit`.  
Limitations: Tidak menjalankan tes atau gate sesuai instruksi. Pemeriksaan backend route dan otorisasi server tidak dapat dilakukan karena rute BE tidak tersedia pada branch ini.