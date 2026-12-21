# DESIGN+PLAN review r3 — qc BA number and defect photos

- Reviewed commit: `d2f3d8d41` (delta `cb35b40c8..d2f3d8d41`)
- Reviewer: Codex CLI, model gpt-6.3-astra, effort high, `codex exec -s read-only`
- Author: Claude Code (claude:opus-5.5)

## Reply

Verdict: REVISE

Summary: [Certain] Enam dari delapan temuan ronde 2 sudah diperbaiki. Pemulihan pengiriman ulang lintas versi dan pemetaan bukti QA masih memiliki celah.

Findings:
- id: R3-F1
  severity: high
  rule: S11, FS12, T08
  path: docs/plans/2026-12-19-qc-ba-number-photos.md:102-103
  evidence: `incoming.decision.service.ts:168-173` membaca replay sebelum transaksi. `incoming-lock.shared.ts:75-79` memeriksa ulang replay setelah memperoleh lock. Permintaan lama dengan enam foto dapat masih berjalan ketika server baru menerima pengiriman ulang. N3 mengembalikan 422 sebelum pemeriksaan kedua. T14 menganggap penolakan tersebut pasti, padahal transaksi lama masih dapat berhasil.
  fix: Pastikan penolakan baru menunggu penyelesaian permintaan lama yang identik. Alternatifnya, tetapkan prosedur deployment yang menyelesaikan seluruh permintaan lama sebelum mengaktifkan aturan baru. Uji skenario konkurensi lintas versi.

- id: R3-F2
  severity: medium
  rule: S11, FS12, H06
  path: docs/plans/2026-12-19-qc-ba-number-photos.md:102-103
  evidence: N3 masih memerintahkan penggunaan `QC_DEFECT_PHOTO_INVALID` untuk fungsi baru. Kalimat berikutnya menetapkan `QC_HOLD_PHOTO_REQUIRED` dan `QC_DEFECT_PHOTO_LIMIT`. T9, T14, dan `final-decision/api.md:22` menggunakan kedua kode baru. Instruksi N3 bertentangan dengan kontrak tersebut.
  fix: Hapus instruksi penggunaan `QC_DEFECT_PHOTO_INVALID` untuk fungsi baru. Pertahankan kode tersebut untuk pemeriksaan foto lama yang relevan.

- id: R3-F3
  severity: medium
  rule: FS10, FS12, FQ08
  path: docs/plans/2026-12-19-qc-ba-number-photos.md:57
  evidence: `apps/web/src/hooks/use-command-outcome.ts:171` menyalin daftar `postReplayCodes` saat pengiriman pertama. Baris 246 dan 295 menggunakan daftar tersimpan tersebut. Halaman lama yang kehilangan respons tidak mengenali kedua kode baru. Memuat ulang halaman juga melepaskan percobaan lama melalui `apps/web/src/features/qc/use.qc-command.ts:65-69`. T14 belum menjelaskan pemulihan kasus ini.
  fix: Tentukan strategi kompatibilitas untuk halaman lama yang masih menyimpan pengiriman tidak pasti. Uji pengiriman dengan daftar kode lama, replay berhasil, penolakan baru, penolakan struktural, dan konflik payload.

- id: R3-F4
  severity: low
  rule: -
  path: docs/plans/2026-12-19-qc-ba-number-photos.md:123-126
  evidence: N8 menggunakan kembali BR1–BR47 dan menyebut pengujian ulang AC8 serta lot-inspection BR51. `docs/qa/2026-12-19-qc-supplier-batch.md:157` mencatat WB10 dengan hasil “photo optional”. BR50 mengubah kondisi tersebut untuk HOLD. N8 belum memasukkan WB10 dalam pengecualian bukti lama.
  fix: Masukkan WB10/BR10 secara eksplisit dalam pengujian ulang T20. Petakan hasilnya ke BR50, BR53, AC65, AC66, dan AC71.

- id: R3-F5
  severity: low
  rule: H06, BR53
  path: docs/modules/qc/lot-inspection/api.md:169
  evidence: Tabel menetapkan `QC_DEFECT_PHOTO_INVALID` untuk lebih dari 30 foto. Sebanyak 31 file baru dengan posisi 1–31 gagal pada `incoming-decision.schema.ts:35` sebelum `checkDecisionPhotos`. `incoming-multipart.shared.ts:79-81` menghasilkan `VALIDATION_ERROR`. Sebanyak 31 slug berbeda dapat mencapai pemeriksaan `named.size` dan menghasilkan kode lainnya.
  fix: Bedakan posisi file yang melanggar schema dari jumlah referensi foto yang melampaui batas struktural. Cantumkan kode dan path masing-masing.

Round 2 check:
R2-F1: fixed
R2-F2: not fixed
R2-F3: fixed
R2-F4: not fixed
R2-F5: fixed
R2-F6: fixed
R2-F7: fixed
R2-F8: fixed

Limitations: [Certain] Tinjauan statis terbatas pada delta `cb35b40c8..d2f3d8d41`, disposisi sebelumnya, dan referensi terkait. HEAD sesuai commit target. Posisi tim belum terverifikasi karena `origin/main` tidak terjangkau. Tes dan gate tidak dijalankan sesuai instruksi. Tidak ada berkas yang diubah, dibuat, atau dihapus.

## Dispositions

- R3-F1: accepted. The new rules run in `checkLot` after `lockDecidableLot`, which reads the replay again under the locks; a resend that waits for a running identical request replays (plan N3, AB26).
- R3-F2: accepted. N3 no longer names `QC_DEFECT_PHOTO_INVALID` for the new function.
- R3-F3: accepted with a recorded decision. A page loaded before the change shows the new codes as an uncertain outcome until a reload; no save repeats (README SOP "Old pages during the change"). T14 tests the new code list, the structural refusal, and the payload conflict.
- R3-F4: accepted. N8 re-runs WB10 and maps it to BR50, BR53, AC65, AC66, AC71.
- R3-F5: accepted. lot-inspection api.md separates a file position above 30 (`VALIDATION_ERROR`) from more than 30 named photos.
