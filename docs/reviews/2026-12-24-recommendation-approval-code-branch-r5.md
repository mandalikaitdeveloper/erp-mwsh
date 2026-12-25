# CODE branch review r5 — Recommendation approval (T85)

- Reviewed commit: 0fe726a339 (delta cf91990bd0..0fe726a339: the round 4 lows and the live QA fix of the unparsed date reads)
- Reviewer: Codex CLI, model gpt-6.2-sol, effort high, `codex exec -s read-only`, 1 slice, delta-only
- Codex account: `CODEX_HOME=~/.codex` (promax), as the user chose (L658)
- Verdict: REVISE as returned (1 medium, 2 low). After the dispositions: no high and no medium, so the branch review is APPROVED
- Round: 5
- Review checkout: detached scratch checkout at 0fe726a339; `git status --short` empty before and after

## Slice S

Verdict: REVISE
Summary: [Certain] Tiga temuan putaran 4 sudah diperbaiki. R4-F2 masih menyisakan race yang dapat menghapus peringatan kegagalan refresh untuk simpan yang lebih baru. Keempat pembacaan memakai skema bersama, dan pemeriksaan statis tidak menemukan ketidakcocokan dengan respons API yang dipetakan.

Findings:

- id: R5-F1
  severity: medium
  rule: DS-M07, FS12
  path: apps/web/src/features/forecast/recommendation/components/recommendation-sheet.tsx:304
  evidence: `Coba Lagi` membaca dua kunci gagal. Pembacaan `READY` Februari berhasil sebelum simpan B, sementara `ALL` Januari masih menunggu dan belum memiliki data cache. Simpan B menyasar `READY` Februari dan refresh-nya gagal. Invalidasi B memakai ulang pembacaan Januari yang masih berjalan. Saat Januari berhasil, callback retry lama menghapus kedua kunci, termasuk kegagalan simpan B.
  fix: Catat versi simpan per kunci. Hapus kegagalan hanya jika pembacaan berhasil dimulai setelah simpan terkait.

- id: R5-F2
  severity: low
  rule: DS-M07, FS12
  path: apps/web/src/features/forecast/recommendation/components/recommendation-sheet.tsx:291
  evidence: Satu hasil `fresh` berlaku untuk semua target. Jika `READY` Februari berhasil dan `ALL` Januari gagal, keduanya ditandai gagal. Peringatan dapat bertahan ketika retry Januari berhasil tetapi retry Februari gagal.
  fix: Simpan hasil refresh per kunci. Tambahkan hanya kunci yang gagal dan hapus kunci yang berhasil dibaca ulang.

- id: R5-F3
  severity: low
  rule: FQ01
  path: apps/web/src/test/forecast/recommendation/recommendation-sheet.test.tsx:127
  evidence: Tiga tes baru Sheet memakai mock `unitsAnswer()`, yang mengembalikan hasil `.parse()` di baris 86. Akibatnya, `maker.signed_at` sampai ke service sebagai `Date`. Tes regresi tanggal pada service dan panel sudah memakai string ISO.
  fix: Serialisasi respons mock Sheet ke JSON sebelum mengembalikannya dari `apiFetch`.

Round 4 status:

- R4-F1: fixed. `recommendation-sheet.tsx:258` mengeluarkan query cache yang mencakup bulan di luar payload dari penilaian refresh.
- R4-F2: partly fixed. `recommendation-sheet.tsx:290` membedakan `ALL` dan `READY` pada bulan yang sama. Hasil gabungan dan callback retry lama masih dapat mengubah peringatan secara keliru.
- R4-F3: fixed. `recommendation-sheet.tsx:271` mengambil bulan dari payload tersimpan dan memasang pembacaan `ALL` untuk bulan di luar filter Sheet.
- R4-F4: fixed. `recommendation-approval.quantity-bound.route.test.ts:51` memeriksa `details[].path` untuk `work_order_quantity`.

Coverage: Seluruh `delta-r5.diff`, empat temuan putaran 4, serta pemetaan respons `unit`, `units`, `draft-pos`, dan `history` terhadap skema bersama. `unit` dan `units` mengurai `signed_at`, `history` mengurai `occurred_at`, dan `draft-pos` tidak memiliki bidang tanggal.

Limitations: Pemeriksaan statis atas diff dan sumber lokal. SHA checkout dan perilaku runtime belum diverifikasi secara independen. Git, tes, dan gate tidak dijalankan sesuai instruksi.

## Dispositions (orchestrator, ARC)

- The live QA fix is confirmed: the four reads parse with the shared schemas and match the API answers.
- R5-F1 (medium → low): the finding is a refresh warning of the Sheet that a newer save can clear too early. The server stays the authority (every write checks its
  fingerprint), so no wrong data can follow; it is a page-level message only. The user decision "Sederhanakan pemulihan" (2026-12-25) keeps recovery inside the
  dialog (DS-M07), not as page-level bookkeeping. Fix R5-F1 and R5-F2 by simplification: remove the cross-save failed-key bookkeeping of the Sheet and show the
  standard error state of each list query with its "Coba Lagi" (a refetch of that query only).
- R5-F2, R5-F3 (low): accepted; R5-F2 goes with the simplification above; R5-F3 serializes the Sheet mocks to JSON (L663).
Decision "Lewati ronde low-only" (2026-12-25) applies: the lows are fixed without another round. The CODE branch review T85 is APPROVED.
