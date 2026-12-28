# CODE branch review r3 — Recommendation approval (T85)

- Reviewed commit: 5cdf031615 (delta c8c333d9c6..5cdf031615: the fixes of round 2, merged from three branches)
- Reviewer: Codex CLI, model gpt-6.2-sol, effort high, `codex exec -s read-only`, 1 slice, delta-only
- Codex account: `CODEX_HOME=~/.codex` (promax), as the user chose (L658)
- Verdict: REVISE (1 medium, 4 low)
- Round: 3
- Review checkout: detached scratch checkout at 5cdf031615; `git status --short` empty before and after

## Slice S

Verdict: REVISE
Summary: [Certain] Persetujuan satu unit di atas batas kuantitas mengembalikan HTTP 500. Hasil merge classifier mempertahankan pembulatan sisa dan pemeriksaan batas untuk batch. Empat temuan low tersisa di frontend.

Findings:

- id: R3-F1  
  severity: medium  
  rule: BR8, BR28  
  path: apps/api/src/modules/application/purchase/po/recommendation-approval/recommendation-approval.service.ts:317  
  evidence: Classifier menghasilkan `SKIPPED` dengan `QUANTITY_OVER_LIMIT`. Untuk payload satu unit, baris 381 memanggil `refusalOf`. Fungsi itu belum menangani kode baru, sehingga cabang `default` melempar `Error` dan API mengembalikan 500.  
  fix: Petakan `QUANTITY_OVER_LIMIT` ke validasi 422 sesuai kontrak satu unit. Tambahkan tes melalui endpoint `POST approve` dengan satu unit di atas batas.

- id: R3-F2  
  severity: low  
  rule: DS-M07, FS12  
  path: apps/web/src/features/forecast/recommendation/components/recommendation-sheet.tsx:254  
  evidence: Target refresh berasal dari snapshot dialog, termasuk bulan yang dikeluarkan dari payload. Saat Sheet menampilkan Februari dan pengguna membatalkan pilihan Januari di dialog, keeper tetap membaca Januari. Kegagalan Januari dapat memunculkan peringatan setelah persetujuan Februari dan refresh Februari berhasil.  
  fix: Bentuk target dari unit dalam payload yang dikirim atau disimpan untuk Kirim Ulang.

- id: R3-F3  
  severity: low  
  rule: FS12  
  path: apps/web/src/features/forecast/recommendation/components/recommendation-sheet.tsx:276  
  evidence: Simpan A memulai refresh Januari. Simpan B kemudian menimpa `committedMonths.current` dengan Februari. Jika refresh Januari gagal setelah refresh B selesai, callback A mencatat Februari. `Coba Lagi` dapat melewatkan Januari.  
  fix: Ikat target ke refresh masing-masing. Simpan target yang gagal sampai pembacaan ulang target tersebut berhasil.

- id: R3-F4  
  severity: low  
  rule: BR8  
  path: apps/web/src/features/forecast/recommendation/components/recommendation-approve-dialog.tsx:140  
  evidence: Saat jawaban approve belum pasti dan konflik daftar bertahan, `heldEntries` membuat `previewBody` tetap aktif walau `readFailed` terpasang. Konfigurasi pratinjau mengaktifkan refetch saat fokus kembali, sehingga pratinjau baru dan hitungan Draft PO masih dapat muncul bersama pesan gagal baca.  
  fix: Nonaktifkan query pratinjau selama `readFailed`. Pertahankan payload tersimpan untuk Kirim Ulang.

- id: R3-F5  
  severity: low  
  rule: FT06  
  path: apps/web/src/features/forecast/recommendation/components/recommendation-sheet-dialogs.tsx:44  
  evidence: Komponen baru `RecommendationUnitReadKeeper` mendeklarasikan tipe props secara inline.  
  fix: Deklarasikan tipe `RecommendationUnitReadKeeperProps` di file komponen.

Round 2 status:

- BE-R2-F1: fixed — `recommendation-group-move.shared.ts:233` mencari pemilik General WO setelah penulisan. Baris 246 menolak grup aktual yang berbeda dengan `RECOMMENDATION_LOCK_SET_CHANGED`.
- BE-R2-F2: fixed — `recommendation.read.shared.ts:300` dan `recommendation-approval.classify.shared.ts:311` memakai `floorToItemUnit`. Tes mencakup sisa FG 0,5 dan 1,5 PCS.
- BE-R2-F3: partly fixed — `material.service.ts:286` membatasi kuantitas hasil hitung. Classifier melewati unit tersebut dalam batch. Endpoint satu unit masih menghasilkan 500.
- BE-R2-F4: fixed — `recommendation-cross-track.d9-fraction.test.ts:97` menjalankan dua pembatalan, memeriksa alokasi efektif 9,5 PCS, lalu menjalankan revisi dan approve tanpa Draft PO baru.
- BE-R2-F5: fixed — `recommendation-cross-track.revise-races.test.ts:306` memeriksa identitas item sebelum membuat receipt.
- FE-R2-F1: fixed — `recommendation.rate-remainder.test.ts:72` memeriksa bahwa detail dan daftar bebas `RATE_MISSING` untuk sisa 0,5 PCS. Baris 74 memeriksa status siap.
- FE-R2-F2: fixed — `recommendation-sheet-dialogs.tsx:90` menyertakan cakupan bulan dan konflik. Baris 108 mengabaikan hasil percobaan lama.
- FE-R2-F3: partly fixed — Pratinjau berhenti saat pembacaan gagal sebelum permintaan dikirim. Payload tersimpan masih dapat memicu pratinjau baru.
- FE-R2-F4: partly fixed — `recommendation-sheet.tsx:255` menyediakan pembacaan bulan di luar filter setelah cache kedaluwarsa. Target masih dapat mencakup bulan di luar payload atau tertukar antar-refresh.
- FE-R2-F5: fixed — `recommendation-sheet.test.tsx:1224` menunggu jumlah query unit yang sedang dimuat mencapai nol.
- FE-R2-F6: fixed — `po-cancelled-sources.tsx:7` mendeklarasikan `PurchaseOrderCancelledSourcesProps`.

Coverage: Delta ronde 3 untuk `5cdf031615`, seluruh temuan ronde 2, dan jalur yang langsung memakai hasil perbaikan. Merge classifier diperiksa dari pembulatan sisa hingga pemeriksaan batas, pratinjau, dan respons approve. Pembacaan unit tanpa blocker kuantitas mengikuti keputusan ARC.

Limitations: Pemeriksaan statis berdasarkan diff dan sumber lokal. SHA checkout dan perilaku runtime belum diverifikasi secara independen. Git, tes, dan gate tidak dijalankan sesuai instruksi.

## Dispositions (orchestrator, ARC)

- R3-F1 (medium): accepted. The single-unit approve maps `QUANTITY_OVER_LIMIT` in `refusalOf` to the 422 of the single-unit contract; test it through `POST approve`.
- R3-F2 to R3-F5 (low): accepted as their fix lines say.
