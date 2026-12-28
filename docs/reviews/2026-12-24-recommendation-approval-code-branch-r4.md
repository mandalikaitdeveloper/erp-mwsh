# CODE branch review r4 — Recommendation approval (T85)

- Reviewed commit: cf91990bd0 (delta 1e5eef6306..cf91990bd0: the fixes of round 3)
- Reviewer: Codex CLI, model gpt-6.2-sol, effort high, `codex exec -s read-only`, 1 slice, delta-only
- Codex account: `CODEX_HOME=~/.codex` (promax), as the user chose (L658)
- Verdict: APPROVED (4 low)
- Round: 4
- Review checkout: detached scratch checkout at cf91990bd0; `git status --short` empty before and after

## Slice S

Verdict: APPROVED
Summary: [Certain] Perbaikan HTTP 422, pemblokiran pratinjau, dan tipe props sudah sesuai. Empat temuan low tersisa pada target refresh Sheet dan cakupan tes kontrak.

Findings:

- id: R4-F1
  severity: low
  rule: DS-M07, FS12
  path: apps/web/src/features/forecast/recommendation/components/recommendation-sheet.tsx:261
  evidence: Saat layar menampilkan Maret dan payload hanya memuat Februari, `.some()` tetap memasukkan query cache Januari–Februari. Kegagalan query itu dapat memunculkan peringatan meski pembacaan Februari berhasil.
  fix: Jadikan pembacaan bulan payload sebagai target wajib. Keluarkan query cache yang juga memuat bulan di luar payload dari penilaian refresh.

- id: R4-F2
  severity: low
  rule: DS-M07, FS12
  path: apps/web/src/features/forecast/recommendation/components/recommendation-sheet.tsx:280
  evidence: Refresh `ALL` Januari untuk simpan A gagal. Simpan B pada tab `READY` Januari berhasil, lalu menghapus peringatan A meski query `ALL` masih gagal.
  fix: Simpan target gagal berdasarkan query key. Hapus target setelah pembacaan yang dimulai sesudah simpan terkait berhasil.

- id: R4-F3
  severity: low
  rule: DS-M07, FS12
  path: apps/web/src/features/forecast/recommendation/components/recommendation-sheet.tsx:268
  evidence: Buka kembali percobaan `Setujui Semua yang Siap` untuk Januari setelah Sheet beralih ke Februari. `Periksa Data` mewajibkan query `ALL` Januari, tetapi `sheetDialogMonths()` mengembalikan `[]` untuk `approve-all`. Jika query `ALL` Januari belum ada di cache, pemeriksaan gagal meski query lain berhasil.
  fix: Sertakan bulan dari payload tersimpan saat memasang `RecommendationUnitReadKeeper`.

- id: R4-F4
  severity: low
  rule: T02
  path: apps/api/src/test/purchase/po/recommendation-approval/recommendation-approval.quantity-bound.route.test.ts:48
  evidence: Tes memeriksa status, kode, dan teks batas. Tes tetap lulus jika `details[].path` hilang atau menunjuk ke field yang salah.
  fix: Periksa bahwa `details` memuat issue dengan `path: ["work_order_quantity"]`.

Round 3 status:

- R3-F1: fixed — `recommendation-approval.service.ts:317` memetakan penolakan satu unit ke HTTP 422 dengan detail `work_order_quantity`. Tes route mencakup satu unit dan batch.
- R3-F2: partly fixed — Hook memakai unit dari payload aktual di `use.recommendation.ts:243`. Query cache dengan cakupan bulan campuran masih bisa membawa bulan yang dikeluarkan.
- R3-F3: partly fixed — Callback menangkap unit tiap simpan di `use.recommendation.ts:233`. Sheet masih menghapus kegagalan berdasarkan bulan saja di `recommendation-sheet.tsx:280`.
- R3-F4: fixed — `recommendation-approve-dialog.tsx:141` menonaktifkan query pratinjau saat `readFailed`. Payload tersimpan tetap tersedia untuk `Kirim Ulang`.
- R3-F5: fixed — `recommendation-sheet-dialogs.tsx:44` mendeklarasikan `RecommendationUnitReadKeeperProps`.

Coverage: Seluruh `delta-r4.diff` untuk `cf91990bd0` dan kelima temuan ronde 3. Dialog batal PO D9 serta dialog amend, approve, dan submit tetap memakai jalur `onRefreshResult` yang sama.

Limitations: Pemeriksaan statis berdasarkan diff dan sumber lokal. SHA checkout dan perilaku runtime belum diverifikasi secara independen. Git, tes, dan gate tidak dijalankan sesuai instruksi.

## Dispositions (orchestrator, ARC)

Decision "Lewati ronde low-only" (2026-12-25) applies: R4-F1 to R4-F4 are fixed without another round. The CODE branch review T85 is APPROVED at round 4.
