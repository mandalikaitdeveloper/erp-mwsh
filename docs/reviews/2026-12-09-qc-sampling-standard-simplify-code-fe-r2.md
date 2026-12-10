# CODE review r2 (track fe) — qc-sampling-standard-simplify

Reviewed SHA: 7a73f7ec3 (delta b7006814e..7a73f7ec3, `cusk-fe`)
Reviewer: codex:gpt-6.2-sol, effort high (Orca worker, detached review worktree `cusk-review`, `git status` clean before and after)
Builder: claude:claude-opus-5-5
Run: run_85b2f10a0210

## Reply (verbatim)

Verdict: REVISE
Summary: [Certain] Pada `7a73f7ec3`, dialog masih dapat memakai rencana lama setelah refresh gagal atau mengganti pilihan lot diam-diam. Pencarian menampilkan versi di luar hasil server, dan pengisian ulang matriks dapat menimpa koreksi yang diketik setelah Escape. [Likely] Tes AC5 Batal rapuh saat suite berjalan paralel karena berulang kali memindai tabel berisi 210 input.

Findings:
- id: F1
  severity: medium
  rule: BR14, AC18, FU04
  path: apps/web/src/features/qc/incoming/components/incoming-decision-dialog.tsx:143
  evidence: POST ditolak dengan 409 karena versi dokumen berubah. GET detail berhasil dan memperbarui versi dokumen tanpa mengubah lot, tetapi GET rencana versi pilihan gagal dengan 503. `readsFailed` hanya memengaruhi `plansReady` di dalam peringatan. Saat `plansDiffer` tetap false, Simpan dapat mengirim versi dokumen baru dengan kunci rencana dari cache lama. Pada jalur dengan peringatan, refetch berstatus `paused` juga lolos karena `isFetching` false, sehingga baris 238 dapat mengambil data lama. Tes baris 750 hanya memeriksa jumlah panggilan setelah 409 umum.
  fix: Tahan Simpan dan Tampilkan Rencana Terbaru selama pemulihan 409. Tunggu detail dan setiap versi yang dipakai berhasil dimuat atau menerima penolakan terminal. Tampilkan Coba Lagi saat refresh gagal dan uji payload pada jalur 409 umum → 503 → pemulihan.

- id: F2
  severity: medium
  rule: BR12, BR13, AC14
  path: apps/web/src/features/qc/incoming/components/incoming-decision-dialog.tsx:249
  evidence: Lot 2 memilih B lewat Ubah standar, sementara dialog memakai default A. Setelah B menjadi default dan operator menerima rencana terbaru, baris 252 mengubah pilihan lot menjadi `null`. Jika operator kemudian memilih C di tingkat dialog, Lot 2 ikut memakai C dan alasannya tanpa menekan Pakai standar dialog.
  fix: Simpan pilihan default eksplisit sebagai string kosong untuk lot itu dan buang alasan lama. Gunakan `null` saat lot mengikuti dialog. Uji pergantian pilihan dialog setelah normalisasi dan periksa payload kedua lot.

- id: F3
  severity: medium
  rule: BR13, BR14, AC16, DS-M04
  path: apps/web/src/features/qc/incoming/components/incoming-decision-dialog.tsx:146
  evidence: Detail terbaru sudah menunjukkan B sebagai default, tetapi dialog masih memakai snapshot A. Operator memilih B dan GET rencana B masih berjalan. B belum masuk `inUse`, sehingga Tampilkan Rencana Terbaru tetap aktif dan dapat menetapkan B sebagai default. Respons pilihan yang terlambat kemudian memanggil `applyChoice` di baris 209 dan memasang B sebagai pilihan tersendiri. Dialog menampilkan B (Default) sambil mewajibkan alasan dan menyiapkan slug B untuk POST.
  fix: Tahan penerimaan rencana saat pemilihan versi masih berjalan. Batalkan atau validasi kembali hasil pilihan terhadap default saat snapshot berganti. Uji urutan respons tertunda ini.

- id: F4
  severity: medium
  rule: FU04, FU06, DS-O02
  path: apps/web/src/features/qc/incoming/components/incoming-sampling-standard-combobox.tsx:59
  evidence: Saat operator mengetik nama B, hasil istilah lama tetap bisa dipilih selama debounce. Setelah server mengembalikan B sebagai kecocokan tepat, `options.unshift` memasukkan A yang sedang dipilih di atas B. Jika server mengembalikan nol hasil, A tetap menjadi opsi dan keadaan Tidak ada hasil tidak muncul. Penghapusan filter lokal membuka kedua jalur ini.
  fix: Berikan label pilihan aktif ke pemicu secara terpisah dari opsi. Selama input dan istilah debounce berbeda, tampilkan status pemuatan dan tahan pemilihan. Setelah respons aktif tersedia, pakai urutan server dan tampilkan keadaan kosong. Uji kecocokan tepat, hasil kosong, dan pergantian istilah.

- id: F5
  severity: medium
  rule: BR6, AC5, DS-M04
  path: apps/web/src/features/qc/sampling-standard/components/sampling-standard-edit-form.tsx:107
  evidence: Editor memilih Isi Ulang, menekan Escape, lalu mengubah nilai Ac selama GET masih berjalan. Simpan dan AQL terkunci, tetapi input matriks tetap bisa diedit. Saat GET berhasil, baris 62 mengganti seluruh `ranges` dan menghapus koreksi yang baru diketik.
  fix: Jadikan input matriks read-only selama `refilling` dan tampilkan status di matriks. Tambahkan pemeriksaan pada tes Escape yang menahan respons.

- id: F6
  severity: low
  rule: FT06
  path: apps/web/src/features/qc/incoming/components/incoming-decision-standard.tsx:28
  evidence: Komponen baru `ReasonField` memakai tipe props inline.
  fix: Deklarasikan tipe props bernama di file komponen.

Coverage: SHA dan diff ronde kedua cocok. Diperiksa 10 file delta, termasuk tiga file tes dan bukti T19. Acuan mencakup AGENTS.md, CLAUDE.md, konteks produk, dokumen modul dan baseline terkait, SOP decisions, plan T4/T16–T19 beserta kelanjutan, kontrak `@erp/shared`, katalog frontend, DESIGN.md, dan kebijakan tes. Ronde 1 F1 menutup risiko menyimpan AQL dan matriks yang berbeda, tetapi lihat F5 di atas. Ronde 1 F2 dan F4 masih menyisakan kasus pada F1–F3. Ronde 1 F3, F6, F8, dan F9 terverifikasi. Ronde 1 F7 memperbaiki filter sigma dan status gagal, tetapi lihat F4 di atas. Disposisi F5 ronde 1 diterima dengan klarifikasi AC32 di T21. Koreksi SOP 500 versi dari F10 ronde 1 dijadwalkan di T21.

### Coverage (owasp.md)
- Idempotency: not found: slot keputusan tetap menyimpan key dan payload yang sama selama hasil belum pasti. Delta tidak mengubah jalur pengiriman ulang.
- Race conditions: found: F1–F5 mencakup respons terlambat dan transisi pilihan di klien. Lock dan constraint server menunggu integrasi.
- N+1: not found: observer ditahan saat dialog tertutup. Pembacaan menggunakan satu permintaan per versi unik, dan tes memeriksa jumlah panggilan serta deduplikasi.
- A01 Access control / API1 / API5 / API7: not found: pembacaan rencana tetap memakai scope sesi dan izin memilih. Slug dipakai pada rute tetap. Tenant n/a (S09).
- A02 Misconfiguration / API8: n/a: delta tidak mengubah header, CORS, konfigurasi, atau transport.
- A03 Supply chain: n/a: delta tidak mengubah dependensi atau lockfile.
- A04 Cryptography: n/a: delta tidak mengubah token, cookie, atau pembentukan key.
- A05 Injection: not found: nama, alasan, dan pesan dirender sebagai teks React. Pencarian dikirim melalui parameter API.
- A06 Insecure design / API6: found: F2 dan F3 dapat mengganti pilihan lot atau mengirim alasan yang tidak diperlukan. Pemeriksaan bisnis server menunggu integrasi.
- A07 Authentication / API2: not found: pembacaan tetap memakai apiFetch dan scope sesi yang ada.
- A08 Data integrity: found: F1–F3 dan F5. Kontrak tetap mengharuskan server memeriksa kunci rencana.
- A09 Logging and alerting: n/a: delta tidak mengubah log atau alert keamanan. Activity log server menunggu integrasi.
- A10 Exceptional conditions: found: F1, F4, dan F5 pada kondisi gagal, kosong, dan respons tertunda.
- API3 Object properties: not found: delta memakai DTO canonical dan field keputusan yang sama. Otorisasi field di server menunggu integrasi.
- API4 Resource consumption: not found: pencarian memakai debounce dan batas 100 karakter. Pembacaan rencana dideduplikasi per versi.
- API9 Inventory: not found: delta tidak menambah endpoint. Rute yang dikonsumsi tercantum di api.md. Postman tetap tugas T21.
- API10 Third-party APIs: n/a: delta hanya memanggil API ERP.

Limitations: Review statis. Track BE belum ada di worktree. Bukti tes berasal dari author dan orkestrator. Suite QC menghasilkan 544 lulus dan satu timeout, sementara file edit lulus 65/65 saat dijalankan sendiri. Kasus Batal sudah memakan sekitar delapan detik sebelum dan sesudah fix pada batas 30 detik. Di `sampling-standard-edit.test.tsx:109`, cari satu baris dari label rentang dan satu sel level, lalu ambil n, Ac, dan Re dalam sel itu. Pertahankan semua asersi AC5 dan ulangi suite terdampak dengan batas worker CI sebelum menyatakan T19 hijau.

## Dispositions

| Finding | Disposition | Reason or fix owner |
|---|---|---|
| F1 | accepted | fe fix dispatch r2: hold Simpan and the accept action during 409 recovery until detail and every used version loaded or got a terminal refusal; Coba Lagi on failure; paused refetch counts as not ready; payload test 409 → 503 → recovery |
| F2 | accepted | fe fix dispatch r2: an explicit default per lot stays explicit (empty string), `null` only follows the dialog; payload test of both lots after a dialog change |
| F3 | accepted | fe fix dispatch r2: block the accept while a version read runs; revalidate a late choice against the new default; test the delayed order |
| F4 | accepted | fe fix dispatch r2: selected label apart from the options; loading and no selection while the term is debounced; server order and empty state; tests for exact match, empty result, term change |
| F5 | accepted | fe fix dispatch r2: matrix inputs read-only during the refill, with a status; extend the Escape test |
| F6 | accepted | fe fix dispatch r2: named props type for ReasonField (FT06) |
| Test note (AC5 Batal) | accepted | fe fix dispatch r2: narrow the queries of sampling-standard-edit.test.tsx:109 to one row and one cell; keep every AC5 assertion; no timeout raise |
