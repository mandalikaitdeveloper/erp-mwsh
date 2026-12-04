# DESIGN review r4 — QC sampling standard

- Reviewed commit: `39d69585a` (branch `feature/qc-aql-engine`)
- Stage: DESIGN, round 4 (delta `4f13ab235..39d69585a` and the round 3 dispositions)
- Reviewer: Codex CLI through Orca (dispatch `ctx_4f59feb7bdb5`, detached review worktree, no write)
- Model: `gpt-6.2-sol` · Effort: high
- Author: claude:fable (the session of Kujangga, positions `SA` and `ARC`)
- Verdict: REVISE (6 findings: 0 high, 1 medium, 5 low)
- `git status --short` in the review worktree after the review: clean, HEAD `39d69585a`
- Dispositions: 6 accepted, 0 rejected. No fix changes an approved `BR` rule. Fix commit: see the
  plan ledger row `review-DESIGN r4`.

## Reviewer reply (verbatim) with dispositions

Verdict: REVISE
Summary: [Certain] Delta menutup race seed dan celah parent matriks yang belum terlihat. F31 masih terbuka untuk lot yang masuk atau berhenti memenuhi syarat keputusan karena dialog memakai kriteria yang berbeda dari Incoming. AC38 cocok dengan kontrak unit baru, dan hasil AC39 untuk lot yang kehabisan HOLD sudah benar.

Findings:
- id: F36 (lanjutan F31)
  severity: medium
  rule: BR12, DS-M02, FS10
  path: docs/modules/qc/sampling-standard/ui.md:63
  evidence: Kondisi ketiga memeriksa lot baru dari detail, dan aksi pemulihan hanya mensyaratkan HOLD (ui.md:137). Incoming sekarang membatasi dialog ke `hold_qty > 0` dan `counted_at !== null` (apps/web/src/features/qc/incoming/components/incoming-decision-dialog.tsx:41–43). Jika detail memuat lot B yang masih HOLD dan belum dihitung, refresh dapat memblokir Simpan untuk lot A atau memasukkan B ke dialog sebelum B layak diputuskan. API menolak keputusan untuk lot yang belum dihitung (apps/api/src/modules/application/qc/incoming/incoming.service.ts:1492–1498). AC39 hanya menguji lot yang keluar karena HOLD habis.
  fix: Pakai himpunan lot yang sudah dihitung dan masih memiliki HOLD untuk membuka dialog, mendeteksi perubahan, dan menerima detail terbaru. Bandingkan keanggotaan berdasarkan slug. Tambahkan contoh B tetap di luar dialog sebelum dihitung, lalu masuk tanpa centang setelah dihitung dan dikonfirmasi.
  disposition: Accepted. The dialog already limits its lots to counted lots with HOLD (`incoming-decision-dialog.tsx:41-43`). `ui.md` now names that one set for the open, for each comparison, and for the action, compared by slug. A lot with HOLD that is not counted raises no `Alert` and never enters. New AC40. Lesson: L444 extended.

- id: F37
  severity: low
  rule: -
  path: docs/modules/qc/sampling-standard/README.md:208
  evidence: Baris kosong setelah AC37 menutup tabel Markdown. AC38 dan AC39 tampil sebagai teks, sehingga kolom layar dan verifikasi terlepas dari tabel kriteria. [GFM Tables](https://github.github.com/gfm/#tables-extension-)
  fix: Hapus baris kosong di antara AC37 dan AC38.
  disposition: Accepted. The empty line between AC37 and AC38 is removed; AC38 to AC40 are table rows. No lesson: a one-step slip.

- id: F38 (batas klaim lock pada F20 dan F33)
  severity: low
  rule: D14
  path: docs/modules/qc/sampling-standard/data.md:184
  evidence: `SHARE ROW EXCLUSIVE` menahan DML penulisan standar dan lock yang sama. `SELECT … FOR UPDATE` untuk save atau publish memakai `ROW SHARE`, yang kompatibel. Publish dapat mengunci baris serta membaca draf sewaktu create atau seed memegang table lock, lalu menunggu ketika menjalankan UPDATE. Jadi klaim bahwa kedua operasi berjalan sepenuhnya bergantian terlalu luas. Protokol matriks di data.md:153 juga menyebut lock baris anak untuk semua operasi, padahal INSERT biasa belum memiliki baris anak untuk dikunci sebelum trigger. [PostgreSQL Locking Modes](https://www.postgresql.org/docs/18/explicit-locking.html#LOCKING-TABLES) [PostgreSQL Trigger Behavior](https://www.postgresql.org/docs/18/trigger-definition.html)
  fix: Nyatakan bahwa table lock menyerialkan pemilihan sumber create dengan seed dan perubahan data standar. Samakan SOP D14 di README.md:258 dengan urutan khusus create di flow.md:26. Sebut UPDATE dan DELETE saat menjelaskan lock baris anak.
  disposition: Accepted. `data.md` → Seed states what the table lock holds back (insert, update, delete, a second holder) and what it does not (reads, row locks, plan inserts), and that a publication can lock its draft and then waits at its `UPDATE`. The lock protocol names update and delete for the child row lock. SOP D14 of the README gives the order of a create. No lesson: a one-step clarification.

- id: F39 (cakupan F34)
  severity: low
  rule: H01, S22, T11
  path: docs/modules/qc/sampling-standard/README.md:229
  evidence: AB13 menyebut input yang panjangnya bukan 64 atau mengandung karakter nonheksadesimal. Key 64 karakter dengan A–F kapital tetap heksadesimal, tetapi api.md:115 mewajibkan huruf kecil. Contoh itu belum membuktikan pemisahan 422 karena format dan 409 karena digest berbeda.
  fix: Beri tiga input eksplisit di AB13: digest huruf kecil yang cocok, digest huruf kecil yang berbeda, dan digest 64 karakter dengan huruf kapital. Tetapkan hasil sukses, 409, dan 422.
  disposition: Accepted. AB13 lists the three inputs and their results: stored, 409, and 422. No lesson: a one-step clarification.

- id: F40
  severity: low
  rule: FS12, DS-M07, FQ08
  path: docs/modules/qc/sampling-standard/ui.md:178
  evidence: Baris 422 menyuruh operator memuat ulang halaman dan mencoba lagi tanpa membatasi pesan ke kegagalan terkonfirmasi. Validasi request berjalan sebelum replay (apps/api/src/modules/application/qc/incoming/incoming.route.ts:112, apps/api/src/lib/validator.ts:7–16). Saat resend, balasan itu harus mempertahankan status tak pasti dan percobaan di slot halaman. AB8 juga hanya mencantumkan uji API, padahal hasil untuk 404 generik mencakup status dialog.
  fix: Batasi pesan 422 ke kegagalan terkonfirmasi. Pada resend yang ditolak sebelum replay, pertahankan status tak pasti, key, dan payload. Tambahkan uji hook atau dialog untuk 422 pada keputusan dan 404 generik pada mutasi standar.
  disposition: Accepted. The 422 `Alert` of the decision holds for a first send only. A 422 or a generic 404 answer to a resend keeps the uncertain state, the key, and the payload (`ui.md` → Forms, States). AB8 adds the FE logic test. No new lesson: L305 holds the rule.

- id: F41 (cakupan F30)
  severity: low
  rule: D13, D14, T07, AB10
  path: docs/modules/qc/sampling-standard/README.md:226
  evidence: AB10 menambah dua transaksi, tetapi tidak menentukan kapan transaksi pembuat parent commit. Uji dapat hijau dengan guard lama jika FK masih belum melihat parent, atau jika guard sudah melihat status PUBLISHED. Dua hasil itu melewatkan celah ronde 3.
  fix: Tetapkan urutan uji: percobaan INSERT berjalan saat parent belum terlihat oleh guard, lalu parent commit sebelum titik pemeriksaan FK. Buktikan penolakan berasal dari guard. Pertahankan kasus DELETE cascade draf yang berhasil.
  disposition: Accepted. AB10 fixes the order: the range insert runs while the creating transaction is open, and the refusal must be the error of the matrix guard, not the FK error 23503. That separates the new guard from the old one without a timing window. The cascade case stays. No lesson: a one-step clarification of a test.

Coverage: Saya meninjau delta lima dokumen sampling-standard pada 4f13ab235..39d69585a dan seluruh 12 disposisi ronde 3. F31 belum tuntas (F36). F30, F1, F20, F33, dan F34 sudah memperbaiki perilaku inti. F38–F41 mencatat batas klaim atau contoh verifikasi yang masih kurang. F4, F32, F7, F16, F26, dan F35 tuntas. Saya mencocokkan temuan codebase yang relevan, SOP D14 dan S11, sumber data UI, consumer, izin pada baris yang berubah, serta referensi layar AC38 dan AC39.

AC38: ROLL → ML dan satuan kosong → ROLL mengubah teks unit di tuple `UNIT_NOT_PCS`. Key lama ditolak dengan 409 ketika submit mencapai pemeriksaan plan. Setelah konfirmasi ulang, keputusan tersimpan tanpa snapshot plan. AC39: untuk lot B yang kehabisan HOLD, A dan B tetap tampil sampai konfirmasi ulang. Submit diblokir sebelum konfirmasi, lalu hanya A dikirim dengan kuantitas yang sudah diketik.

PostgreSQL: create dan seed memakai lock tabel yang sama sebelum pembacaan sumber. Pada READ COMMITTED, pembacaan setelah lock melihat versi 1 yang sudah commit. Guard INSERT dan UPDATE membutuhkan parent terlihat, terkunci, dan DRAFT. Pengecualian DELETE mendukung cascade draf. Query baru dari trigger VOLATILE memperoleh snapshot baru. Save, publish, dan delete membaca `before_state` beserta matriks sesudah lock induk dan sebelum mutasi. [PostgreSQL Explicit Locking](https://www.postgresql.org/docs/18/explicit-locking.html) [PostgreSQL Transaction Isolation](https://www.postgresql.org/docs/18/transaction-iso.html#XACT-READ-COMMITTED) [PostgreSQL Function Volatility](https://www.postgresql.org/docs/18/xfunc-volatility.html)

### Coverage (owasp.md)
- Idempotency: found: F40. Normalisasi UUID, hash tanpa key, dan 404 domain sesudah replay sesuai desain. `VALIDATION_ERROR` dan 404 generik dapat datang sebelum replay.
- Race conditions: found: F36, F38, F41. Memeriksa seed dan create, visibilitas parent, lock dan snapshot event, serta refresh lot.
- N+1: not found: dialog memakai hasil satu detail Incoming. Tidak ada fetch baru per lot dalam delta. Jumlah query implementasi menunggu CODE.
- A01 Access control / API1 / API5 / API7: not found: baris UI yang berubah mempertahankan izin keputusan dan PO category grant. Tenant n/a (S09). Input URL n/a karena kontrak tidak menerimanya.
- A02 Misconfiguration / API8: not found: batas body tetap 64 KiB. Delta tidak mengubah CORS, header, atau konfigurasi debug.
- A03 Supply chain: n/a: delta tidak mengubah dependensi.
- A04 Cryptography: not found: SHA-256 menghasilkan key plan yang dihitung server. Kredensial dan TLS di luar delta.
- A05 Injection: not found: rancangan memakai pola advisory lock berparameter. Unit dan catatan adalah teks. Render serta SQL implementasi menunggu CODE.
- A06 Insecure design / API6: found: F36. Perubahan keanggotaan dialog belum memakai syarat kelayakan Incoming.
- A07 Authentication / API2: n/a: delta tidak mengubah autentikasi.
- A08 Data integrity: found: F38, F41. Urutan snapshot event sesuai. Batas lock perlu diperjelas dan skenario parent perlu menahan urutan yang tepat.
- A09 Logging and alerting: not found: perubahan menyatakan catatan terlihat oleh pembaca dan disimpan pada event. Omit body tetap berlaku pada rancangan. Alerting keamanan di luar delta.
- A10 Exceptional conditions: found: F40. Pesan 422 perlu mengikuti status percobaan.
- API3 Object properties: found: F39. Unit berasal dari plan server, dan bentuk key sudah ditetapkan. AB13 perlu membuktikan perbedaan 422 dan 409.
- API4 Resource consumption: not found: desain menetapkan batas key 64 karakter, body 64 KiB, dan 350 cell per versi terbit.
- API9 Inventory: not found: baris keputusan yang berubah tetap memakai endpoint Incoming yang sama. Pembaruan inventaris implementasi menunggu CODE.
- API10 Third-party APIs: n/a: tidak ada konsumsi API pihak ketiga dalam delta.

Limitations: Review baca saja pada HEAD 39d69585a. Saya tidak menjalankan test, build, atau gate. Ref origin/staging tidak tersedia untuk pemeriksaan posisi. PLAN belum ada pada tahap DESIGN. Hitungan unit dari salinan basis data produksi tidak dapat saya verifikasi.
