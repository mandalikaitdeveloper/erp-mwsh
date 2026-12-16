# Review — item slice S9 QA fix delta, CODE round 1

- Stage: CODE (QA fix delta `a5f68b1b4..ed9935cfe`: QA fixes Q1, Q2, Q3 and a security Re-review line)
- Reviewed SHA: ed9935cfe
- Reviewer: codex:gpt-6-luna, effort low (start bundle), cli `codex exec -s read-only`, detached review checkout; `git status --short` empty after
- Result: REVISE (1 medium rejected with live evidence, 1 low accepted as a risk)

Verdict: REVISE
Summary: [Certain] Perbaikan Q1 dan Q3 menangani penyebab yang terlihat di kode, dan tesnya memeriksa perilaku terkait. [Certain] Tes Q2 tidak membuktikan reproduksi yang disebut QA: klik sintetis dan `flushSync` bukan verifikasi klik native yang menjalankan aksi default browser.

Findings:
- id: F1
  severity: medium
  rule: FQ01 / FU04
  path: apps/web/src/test/prodev/ui/projection-modal.test.tsx:804
  evidence: Tes Q2 memakai `fireEvent.click` untuk mencapai langkah BOM, lalu memanggil `.click()` dan memasang listener dokumen yang menjalankan `flushSync`. Pola ini memaksa commit React sebelum aksi default; tes tidak membuktikan bahwa klik pengguna yang memicu masalah akan menghindari submit. Karena itu, klaim tes ini gagal tanpa `key` belum dibuktikan.
  fix: Ganti tes dengan interaksi yang mereproduksi urutan klik pengguna dan transisi tombol, lalu pastikan create tidak dipanggil dan langkah Periode tampil tanpa listener yang memaksa commit.

- id: F2
  severity low
  rule: -
  path: apps/web/src/features/item/item-messages.ts:143
  evidence: `startsWith("Item dikelola Prodev")` menerima setiap pesan 409 dengan awalan itu, termasuk pesan tanpa nama Proyeksi atau pesan yang kebetulan berbagi awalan. Tes hanya mencakup pesan lengkap yang diharapkan, jadi batas penerimaan lebih luas daripada kasus Q1.
  fix: Periksa kode error backend yang khusus untuk konflik Prodev jika tersedia; jika tidak, cocokkan format pesan lengkap yang didokumentasikan dan uji pesan yang hanya berbagi awalan.


## Dispositions
| Finding | Disposition |
|---|---|
| F1 (medium) | rejected — the defining proof of Q2 is the live browser run on the real Chromium click (Orca browser, 2026-12-16, after the fix): one native click on "Lanjut" at step 3 showed step 4 PERIODE with the "Simpan" button and no create toast (screenshot f4); one click on "Simpan" then created the Projection (f5b) and the list loaded (f6). Before the fix the same native click saved at step 3 (r4). jsdom has no native default-action ordering, so the unit test reproduces the mechanism (React flushes the discrete update before the default action) with flushSync; it fails without the keys and passes with them (worker RED → GREEN). |
| F2 (low) | accepted risk — the backend sends no specific error code for BR14 (ConflictError CONFLICT, PRODEV_MANAGED_MESSAGE `apps/api/src/lib/recipe-write.ts:49`); no other 409 message starts with "Item dikelola Prodev". Recorded under Accepted risks |
