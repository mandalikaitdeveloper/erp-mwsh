# CODE review fe r1 — po-arrival-document-open-po

- Reviewed commit: 9fe90d2fb (track bugfix/po-arrival-document-open-po-fe; diff 5cd020597..9fe90d2fb, 3 slices)
- Reviewer: Codex CLI `codex exec -s read-only`, model gpt-6-luna, effort medium (detached worktree po-arrival-review-fe; git status clean before and after)
- Builder: Claude Code workers (claude-haiku)

## Slice fe-s1

Verdict: APPROVED  
Summary: [Certain] HEAD cocok dengan commit yang diminta (`9fe90d2fb`). Tidak ada temuan high atau medium pada slice FE yang ditinjau; pemeriksaan dilakukan tanpa mengubah berkas atau menjalankan tes dan gate.

Findings:
- Tidak ada.

Coverage: AGENTS.md; katalog aturan frontend; bagian DS-M07 di `docs/DESIGN.md`; checklist frontend-code-review dan frontend-security-review; `ui.md` bagian Tandai Tiba; BR1–BR2 dan AC1–AC6; plan dan bukti security; seluruh daftar berkas serta diff `fe-s1.diff`; form, pemisahan dokumen, layanan, hook, area upload, dan tes terkait. Pemisahan mempertahankan urutan relatif tiap jenis saat membentuk `sj_files` dan `packing_list_files`.

Limitations: Tes, gate, dan security scan tidak dijalankan sesuai instruksi. Pemeriksaan ini menilai kode dan bukti yang tersedia secara statis.
## Slice fe-s2

Verdict: REVISE
Summary: **[Certain]** HEAD cocok dengan `9fe90d2fb`. Satu finding medium terbuka: hasil `Periksa Data` yang mengonfirmasi penerimaan tetap meninggalkan dialog dalam status tidak pasti.

Findings:
- id: F1
  severity: medium
  rule: FS12, DS-M07
  path: apps/web/src/features/qc/incoming/components/incoming-detail.tsx:357
  evidence: Skenario: receive tersimpan, lalu `Periksa Data` memuat status `QUANTITY_CHECK`. `landed` melepas attempt di baris 359, tetapi status lokal outcome tetap `uncertain`; akibatnya dialog tidak menampilkan konfirmasi sukses, menyembunyikan Kirim Ulang, dan mengganti Periksa Data dengan Periksa Akses. Pengguna masih harus menutup dialog secara manual.
  fix: Perlakukan hasil reload yang menunjukkan status sudah diterima sebagai konfirmasi sukses. Tutup dialog dan tampilkan state sukses sesuai DS-M07.

Coverage: `AGENTS.md`; katalog frontend; checklist frontend code review dan security review; `docs/DESIGN.md` DS-M07; README, API, data, flow, dan UI modul; plan dan security evidence; seluruh 12 file pada diff FE S2, termasuk tes. Memeriksa multipart receive, syarat file SJ tersimpan, idempotency, guard delete BR5, izin UI, serta tes AC7–AC11 dan AC13–AC14.
Limitations: Tidak menjalankan tes atau gate sesuai instruksi. Backend runtime, route, activity log, dan hasil perilaku browser tidak diverifikasi.
## Slice fe-s3

Verdict: REVISE
Summary: [Certain] Teks PO Tracking, tampilan SJ kosong, dan kolom “Di QC” sesuai perubahan yang diperiksa. Tes stacking hanya memastikan class `isolate` terpasang; tes itu belum membuktikan AC25–AC26 saat halaman digulir.

Findings:
- id: F1
  severity: medium
  rule: AC25–AC26; FQ01
  path: apps/web/src/test/components/table/data-table-stacking.test.tsx:11
  evidence: Tes berlabel “AC25/AC26” hanya memeriksa bahwa class `isolate` ada. Tes tidak merender object page, menggulir tabel, atau memeriksa posisi header halaman dan header tabel. Skenario: pengguna menggulir tabel di detail PO atau transfer gudang; tes tetap lulus meski header tabel menutupi header halaman.
  fix: Tambahkan bukti browser untuk skenario gulir AC25 dan AC26, termasuk screenshot sebelum dan sesudah sesuai kriteria penerimaan.

Coverage: `AGENTS.md`; katalog aturan frontend dan checklist review kode serta keamanan; `docs/DESIGN.md`; `README.md` dan `ui.md` modul; rencana dan bukti keamanan; perubahan serta tes terkait PO Tracking, format SJ, kolom dan print Discontinue, serta DataTable. `rg` pada `apps/web/src` tidak menemukan teks “Pelacakan”; renderer print melakukan escape pada header dan sel. Perubahan `isolate` membatasi stacking context tabel; implementasi pinning tetap memakai sticky dan offset yang sudah ada.
Limitations: Tidak menjalankan tes, gate, atau browser sesuai instruksi. Perilaku visual AC25–AC26 dan screenshot tidak dapat diverifikasi dalam review ini.
## Dispositions

- fe-s2 F1 (medium, FS12, DS-M07): **accepted.** Fix dispatch: a "Periksa Data" reload that shows the incoming is no longer `AWAITING_RECEIPT` (the receive landed) resolves the attempt as a confirmed success: close the dialog, show the success toast, no Kirim Ulang; the same on the page notice. Reference: the tracking shipment sheet.
- fe-s3 F1 (medium, AC25–AC26): **rejected with evidence, label corrected.** README AC25 and AC26 name "browser check (before and after screenshots) + QA black box" as their cover; plan N4 puts the after screenshot at T22 (QA) and the before screenshot is the user screenshot of 2026-12-10 (ledger row "T17 before"). The jsdom test is a regression guard of the `isolate` class only; the fix dispatch renames it to "BR11 guard: the table box creates its own stacking context" so it no longer claims AC25/AC26.
- fe-s1: APPROVED, no findings.
