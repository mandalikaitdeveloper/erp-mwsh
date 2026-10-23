# CODE review r1 — PO negotiated exchange rate (whole branch)

Reviewer: Codex CLI `gpt-6.1-sol`, effort medium, `codex exec -s read-only`, two slices (L002). Builder: Claude Code (claude-opus-5.5). Reviewed commit: `dbbe553e` (base `0653b9bd`). Diffs: `/tmp/po-negotiated-rate/review-dbbe553e-A.diff` (backend, shared, docs; 20 files), `/tmp/po-negotiated-rate/review-dbbe553e-B.diff` (apps/web; 26 files).

## Slice A

Verdict: REVISE
Summary: [Certain] Dua celah baru: termin dapat menyimpan snapshot kurs lama, dan query merge draft tidak dibatasi. Ada pula celah replay lama pada Add To PO serta contoh Postman yang tidak valid.

Findings:

- id: F1
  severity: medium
  rule: S12, T01, PRD §18, plan N4
  path: apps/api/src/modules/application/purchase/po/amend/amend.service.ts:154
  evidence: Termin dihitung ulang hanya jika `payment_terms` dikirim. Contoh: tagihan JPY 0.05, termin nominal 0.02/0.03, kurs 100.249 → 100.251. Total IDR tetap 5.01, sehingga request tanpa termin diterima. Snapshot termin tetap 2.00/3.01; kalkulator amend pada kurs baru menghasilkan 2.01/3.00. Pembayaran berikutnya memakai snapshot lama.
  fix: Saat kurs berubah tanpa payload termin, hitung ulang termin dari nominal, slug, dan tanggal tersimpan. Pertahankan aturan termin wajib saat tagihan berubah. Tambahkan regresi untuk total IDR yang tetap setelah pembulatan.

- id: F2
  severity: medium
  rule: S22, D10
  path: apps/api/src/modules/application/purchase/po/suppliers/suppliers.service.ts:25
  evidence: `findMany` mengambil seluruh DRAFT supplier, termasuk bulan dan mata uang lain. Batas 500 berlaku pada supplier, bukan jumlah draft. Supplier dengan 10.000 draft menyebabkan seluruh draft dan relasi item dimuat pada compare maupun Add To PO. Sebelumnya pemilihan memakai maksimal dua `findFirst`.
  fix: Pilih pemenang per supplier di database, dengan prioritas draft bulan berjalan yang memuat RM. Gunakan query batch yang mengembalikan maksimal satu pemenang per supplier. Tambahkan pemeriksaan bentuk query.

- id: F3
  severity: medium
  rule: S11, T08
  path: apps/api/src/modules/application/purchase/po/candidates/candidates.service.ts:398
  evidence: Celah lama pada jalur yang disentuh: request Add To PO tidak memiliki `idempotency_key`. Dengan sisa WO 100, POST qty 10 berhasil tetapi respons hilang. Replay identik mengambil versi PO terbaru lalu menambah qty menjadi 20. Lock supplier hanya mengurutkan request; versi WO tidak membedakan replay.
  fix: Tambahkan deduplikasi berdasarkan operation, actor, key, dan request hash dalam transaksi efek. Replay harus mengembalikan hasil pertama tanpa tambahan qty atau activity log. Uji replay, konflik payload, dan request paralel.

- id: F4
  severity: low
  rule: H02, plan T9
  path: apps/api/docs/postman/erp-flamboyan.postman_collection.json:10994
  evidence: Contoh amend baru mengirim `"expected_version": "{{purchase_po_version}}"`. Setelah substitusi menjadi `"3"`, shared schema tetap menolak karena membutuhkan angka. Contoh juga memakai `purchase_po_term_slug`; variabel koleksi yang tersedia bernama `purchase_payment_term_slug`.
  fix: Kirim versi sebagai angka JSON dan gunakan nama variabel termin yang tersedia. Nyatakan prasyarat PO serta termin untuk contoh tersebut.

Coverage: Membuka 20 file slice A, termasuk seluruh hunk berubah dan tes terkait. Membaca AGENTS.md, CLAUDE.md, product context, plan lengkap, PRD §5/§18, business flow, security evidence, katalog backend, serta checklist review/security/auth. Memeriksa D1–D4, T1–T4/T9, re-export shared, permission, SoD, activity log, lock, audit, dan tes 401/403. SOP decisions pada module README: n/a, Standard memakai legacy PRD.

## Slice B

Verdict: REVISE
Summary: [Certain] Slice B pada `dbbe553e` memiliki tiga temuan medium dan empat low. Reload konflik dapat menimpa kurs tersimpan; tampilan merge dan tanggal sumber kurs juga perlu diperbaiki.

Findings:

- id: F1
  severity: medium
  rule: FT05; plan N5
  path: apps/web/src/features/purchase/po/components/form/use-negotiated-rate.ts:24
  evidence: Editor awal IDR menerima 409. Reload mengembalikan draft USD dengan kurs 15.800. `form.reset(...)` mengisi kurs tersebut, tetapi effect mendeteksi perubahan currency lalu menghapusnya. Effect berikutnya mengisi master 16.000. Kurs tersimpan berubah saat reload.
  fix: Pisahkan perubahan currency oleh pengguna dari reset data server. Reset harus mempertahankan pasangan currency, kurs, dan tanggal tersimpan. Tambahkan regresi reload lintas currency.

- id: F2
  severity: medium
  rule: plan T8, D4; PRD §18
  path: apps/web/src/features/purchase/po/candidates/components/candidate-rate-input.tsx:29
  evidence: Supplier USD A memiliki draft kurs 15.500, sedangkan B belum memiliki draft. `mergeDraftFor` mengembalikan null sehingga tujuan merge A tidak ditampilkan. Input bersama dapat menunjukkan 16.000 meskipun A memakai 15.500. Bila keduanya memiliki draft berbeda, hanya draft pertama ditampilkan. Baris supplier asing tidak menampilkan tujuan karena `rm-supplier-compare-dialog.tsx:319` membatasi label ke IDR.
  fix: Tampilkan draft tujuan dan kurs efektif pada setiap baris supplier yang melakukan merge. Pertahankan input bersama untuk pembuatan draft baru. Uji kombinasi merge/new dan dua draft berbeda.

- id: F3
  severity: medium
  rule: plan N6; PRD §18
  path: apps/web/src/features/purchase/po/candidates/components/rm-supplier-compare-dialog.tsx:149
  evidence: Default kurs dapat berasal dari snapshot Work Order melalui `rateForRow`. Namun tanggal selalu mengambil `rateSnapshot.fetched_at`. Contoh: kurs terkunci 15.000 tanggal 9 Oktober, master 16.000 tanggal 11 Oktober → draft baru menyimpan kurs 15.000 dengan tanggal 11 Oktober.
  fix: Bawa tanggal bersama sumber kurs default. Gunakan tanggal snapshot terkunci, tanggal master, atau tanggal input sesuai sumber sebenarnya. Tambahkan assertion payload tanggal.

- id: F4
  severity: low
  rule: FU04; plan T6
  path: apps/web/src/features/purchase/po/components/actions/approve-dialog.tsx:131
  evidence: Saat master tidak memiliki snapshot, endpoint master melempar 503. `rates` tetap undefined sehingga kondisi notice gagal. Approve tetap tersedia tanpa pesan bahwa pembanding tidak tersedia. Tes hanya mensimulasikan respons sukses dengan USD bernilai nol.
  fix: Tangani loading dan error query master. Setelah gagal, tampilkan notice pembanding tidak tersedia tanpa memblok approve. Uji respons 503.

- id: F5
  severity: low
  rule: FD08
  path: apps/web/src/features/purchase/po/components/po-timeline.tsx:59
  evidence: `toLocaleString("id-ID")` memakai maksimum tiga desimal. Perubahan kurs valid `15800.1234 → 15800.12349` ditampilkan sebagai `15.800,123 → 15.800,123`. Riwayat menyembunyikan perubahan sebenarnya. Tampilan approve juga memakai format serupa.
  fix: Gunakan formatter bersama dengan maksimum enam desimal untuk kurs pada timeline, approve, dan label kurs baru.

- id: F6
  severity: low
  rule: plan T5; PRD §18
  path: apps/web/src/features/purchase/po/components/form/po-exchange-rate-panel.tsx:22
  evidence: Pengguna mengosongkan input kurs. `negotiatedRate` menjadi undefined, `differs` menjadi false, dan tombol “Pakai kurs master” dinonaktifkan. Tombol reset tidak dapat memulihkan input kosong.
  fix: Aktifkan reset ketika master tersedia dan input kosong atau berbeda. Tambahkan kasus kosong → reset.

- id: F7
  severity: low
  rule: FF01; FF06
  path: apps/web/src/features/purchase/po/components/actions/amend-rate-field.tsx:21
  evidence: Field amend baru memakai `Input` dan state eksternal, bukan `InputForm`. `amendFieldPath` juga tidak mengenali `exchange_rate`. Validasi field kurs tidak terhubung ke pesan error field.
  fix: Hubungkan field melalui wrapper form kanonis. Petakan error `exchange_rate` ke field tersebut sambil mempertahankan kalkulasi preview.

Coverage: Seluruh 26 file slice B dibuka, termasuk tes. Diff, plan penuh T1–T9/N1–N8, PRD §5/§7/§18, security evidence, katalog frontend, checklist auth/security, testing policy, dan DESIGN diperiksa. Kontrak, hook/service, route permission, serta penyimpanan kurs backend dibaca sebagai konteks. SOP decisions module README tidak berlaku untuk Standard tier ini.

## Dispositions

- A-F1 accepted. Reproduced with rates 15800.008315 → 15800.008334 (payable IDR 23.700,01 both; 60% term 9.480,00 → 9.480,01). Fix: a rate change re-resolves stored terms at the new rate when the client omits them. Test red first. `eb2d9a6c`.
- A-F2 accepted. Fix: `findMergeDrafts` uses `DISTINCT ON (supplier)` and returns one row per supplier; test with 30 drafts. `eb2d9a6c`.
- A-F3 accepted (pre-existing; user chose to fix on this branch). Fix: required `idempotency_key`, key table + migration, key row in the draft transaction, replay/conflict/race tests, FE key per dialog open. `6d470d12`, `954eb110`.
- A-F4 accepted. Postman amend example uses a numeric version and `purchase_payment_term_slug`; Add To PO example sends `idempotency_key`. `954eb110`.
- B-F1 accepted. Only a user currency change clears the rate; a 409 reload keeps currency and rate. Test red first. `954eb110`.
- B-F2 accepted. Each merging supplier row shows its draft and rate; the shared input stays for new drafts. `954eb110`.
- B-F3 accepted. The default rate is dated by its source (Work Order locked snapshot or master); a typed rate by today. `954eb110`.
- B-F4 accepted. The comparison notice shows once the master query settles without a rate (error or missing). `954eb110`.
- B-F5 accepted. `formatExchangeRate` (max 6 decimals) in timeline, approve, editor, amend, and Add To PO. `954eb110`.
- B-F6 accepted. "Pakai kurs master" is enabled when the rate is empty. `954eb110`.
- B-F7 accepted. Amend rate field uses `InputForm`; `exchange_rate` server error maps to it. `954eb110`.
