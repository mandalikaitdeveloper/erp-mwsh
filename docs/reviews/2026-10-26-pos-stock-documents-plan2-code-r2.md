# CODE review r2 — POS stock documents plan 2 (branch feature/pos-stock-documents-plan2)

Reviewer: Codex CLI `gpt-6.1-sol`, effort medium, `codex exec -s read-only` (user roster choice). Builder: Claude Code (claude-opus-5-5). Reviewed commit: `17199480` (fix commit `ea328331`; earlier reviewed commit `5e556610`, base `79e860fe`). Scope: the r1 fix diff, 15 files (`/tmp/pos-stock-documents-plan2/sliceR2.txt`).

Verdict: REVISE
Summary: [Certain] B-F2 belum tertutup: panduan cutover masih melewatkan prasyarat tidak adanya baris stok bulan berikutnya. Delapan disposisi lainnya dapat ditutup dalam cakupan ronde ini.

Findings:
- id: F1
  severity: medium
  rule: BR10, flow.md#cutover-runbook
  path: docs/integration/README.md:223
  evidence: Panduan hanya meminta import QTY 0 pada bulan berjalan. Runbook di docs/modules/integration/stock-document/flow.md:81 mensyaratkan “no later month may hold a row”. Skenario: saldo Oktober dan November masing-masing 42. Import Oktober menjadi 0 tidak mengubah November. Total delta POS +50 menghasilkan Oktober 50 dan November 92, karena postStockEntries mengubah setiap bulan sesudahnya. Rekonsiliasi Oktober lolos, tetapi saldo November tetap salah.
  fix: Tambahkan pemeriksaan bahwa tidak ada baris stok bulan berikutnya sebelum assignment dan relay. Arahkan operator menyelesaikan kondisi tersebut sesuai runbook sebelum melanjutkan.

Round-1 dispositions:
- A-F1 -> closed: Pemeriksaan setelah lock menghasilkan 404 sebelum insert. Tes held-lock akan mendeteksi P2003 tanpa perbaikan.
- A-F2 -> closed: Kedua hitungan mendahului kode. Dengan batas kode client 40 karakter, keduanya aman dari pemotongan 255 karakter. Assertion kode panjang mendeteksi format lama.
- A-F3 -> closed: Tes PUT mencakup 401, token read-only 403, dan assignment yang tetap sama. Bukti mutation test tercatat pada disposisi.
- A-F4 -> closed: Bukti penolakan benar. Outlet list memakai pencarian yang sama; migration pertama membuat indeks trigram, migration kedua menghapusnya. Defek lama diterima sebagai pekerjaan terpisah.
- B-F1 -> closed: Hook meneruskan isError dan refetch. Picker menampilkan kegagalan serta retry saat terbuka, sehingga tombol tidak memanggil query skipToken.
- B-F2 -> open: Urutan ledger lengkap, import nol, assignment, dan relay sudah diperbaiki. Prasyarat bulan berikutnya masih hilang; lihat F1.
- B-F3 -> closed: Dua lookup batch menghasilkan kode outlet dan FG setelah loop. Warning lain tetap dipertahankan, hasil diteruskan ke job, dan master hilang memakai fallback ID. Assertion baru mendeteksi pesan lama.
- B-F4 -> closed: Actor A3 kini memiliki inventory:fg-stock:read.
- B-F5 -> closed: Detail test memakai mock modul hook. Diff ronde 1 membuktikan mock service pada dialog sudah ada sebelum plan 2; pengecualian cakupannya beralasan.

Coverage: Membuka seluruh 15 file sliceR2.txt dan membaca seluruh fix diff. Memeriksa kedua review ronde 1, plan, lima dokumen modul, katalog aturan terkait, dan testing policy. Memeriksa lookup outlet serta kedua migration yang disebut. Menelusuri truncation activity log, propagasi hasil import, fallback master hilang, picker retry, mock detail, bukti historis dialog, dan perilaku stok lintas bulan.

Limitations: Tidak menjalankan tes, gates, git, atau browser sesuai instruksi. Klaim RED/GREEN berasal dari catatan builder; kemampuan assertion mendeteksi regresi dinilai secara statis.

## Dispositions

- F1 (B-F2 still open): accepted, fixed in `85fa7454`. Confirmed: the FG import sets only its own month, and `postStockEntries` changes every later month. Cutover step 3 of the consumer guide now checks the months after the current month and zeroes them with an import of QTY 0 for that month; `flow.md` runbook step 4 says the same. Documentation only: no test or gate runs (`docs/conventions/testing-policy.md`).
