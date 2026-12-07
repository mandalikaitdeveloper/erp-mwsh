# DESIGN review r3 — QC sampling standard

- Reviewed commit: `4f13ab235` (branch `feature/qc-aql-engine`)
- Stage: DESIGN, round 3 (delta `44ca2b769..4f13ab235` and the round 2 dispositions)
- Reviewer: Codex CLI through Orca (dispatch `ctx_64976f139b46`, detached review worktree, no write)
- Model: `gpt-6.2-sol` · Effort: high
- Author: claude:fable (the session of Kujangga, positions `SA` and `ARC`)
- Verdict: REVISE (12 findings: 1 high, 5 medium, 6 low)
- `git status --short` in the review worktree after the review: clean, HEAD `4f13ab235`
- Dispositions: 12 accepted, 0 rejected. No fix changes the text of an approved `BR` rule. AB8,
  AB10, and AB13 get more cases with the same result. Fix commit: see the plan ledger row
  `review-DESIGN r3`.

## Reviewer reply (verbatim) with dispositions

Verdict: REVISE
Summary: [Certain] Delta 4f13ab235 masih memungkinkan range ditambahkan ke standar terbit karena guard menyamakan parent yang belum terlihat dengan cascade. Resend dapat dianggap gagal sebelum replay check, perubahan label satuan dapat luput dari konfirmasi, dan pembuatan draf bisa menyalin sumber lama saat seed berjalan. Angka AC17, AC29, AC35, AC36, dan AC37 sesuai aturan serta fixture yang disebut.

Findings:
- id: F30
  severity: high
  rule: BR2, BR5, D13, D14, AB10
  path: docs/modules/qc/sampling-standard/data.md:153
  evidence: Guard mengizinkan setiap operasi saat parent tidak terlihat. A membuat standar, mengisi matriks, lalu menerbitkannya dalam satu transaksi. Sebelum A commit, guard INSERT range di B belum melihat standar dan mengizinkan INSERT. Jika A commit sebelum pemeriksaan FK di akhir statement B, FK melihat parent dan lulus. Range tambahan dapat ikut commit di bawah standar terbit, tanpa tujuh cell dan tanpa diperiksa oleh publish guard. [PostgreSQL Trigger Behavior](https://www.postgresql.org/docs/18/trigger-definition.html) [PostgreSQL RI trigger snapshots](https://raw.githubusercontent.com/postgres/postgres/REL_18_STABLE/src/backend/utils/adt/ri_triggers.c)
  fix: Batasi pengecualian parent tidak terlihat ke DELETE akibat cascade. Untuk INSERT dan UPDATE, wajibkan parent yang terlihat, terkunci, dan berstatus DRAFT. Tambahkan kasus dua transaksi saat FK baru melihat parent setelah guard, serta kasus cascade draf yang tetap berhasil.
  disposition: Accepted. A guard and the FK check of one statement can read two snapshots at `read committed`. Fix: an insert or an update of a range or a cell needs a parent standard that the trigger can see, lock, and read as `DRAFT`; only a delete passes without a visible parent, for the cascade of a draft delete (`data.md` → Data rules, matrix guard). AB10 adds the two-transaction case and the cascade. Lesson: L468.

- id: F1
  severity: medium
  rule: S11, T08, FS12, DS-M07
  path: docs/modules/qc/sampling-standard/flow.md:60
  evidence: Daftar postReplayCodes memuat NOT_FOUND. Handler global juga mengirim 404 NOT_FOUND ketika rute tidak tersedia (apps/api/src/app.ts:153–165). Jika write pertama commit dan jawabannya hilang, resend ke instance sebelum rute baru tersedia menerima kode yang sama sebelum service berjalan. Hook menganggap kode itu bukti kegagalan (apps/web/src/hooks/use-command-outcome.ts:246–249).
  fix: Pakai kode domain khusus untuk standar yang tidak ditemukan oleh mutasi setelah replay check, atau keluarkan NOT_FOUND dari postReplayCodes. Uji 404 dari handler global dan 404 domain setelah pemeriksaan key.
  disposition: Accepted. The router sends 404 `NOT_FOUND` for a path without a route (`app.ts:152-165`), before any service runs. Fix: a missing standard answers 404 `SAMPLING_STANDARD_NOT_FOUND` (`api.md` → Error cases); only that code is a `postReplayCodes` value, and the generic code keeps the outcome uncertain (`flow.md` → Idempotency). AB8 adds the case. No new lesson: L305 holds the rule ("exclusively after the replay check"); the author did not check the global handler.

- id: F4
  severity: medium
  rule: BR7, BR11, BR12, BR13, S10
  path: docs/modules/qc/sampling-standard/api.md:110
  evidence: Tuple non-applicable hanya memuat state dan kode alasan. Rename unit fallback dari ROLL ke ML mengubah teks dari “Satuan ROLL” ke “Satuan ML” (ui.md:133–136), tetapi kedua tuple tetap UNIT_NOT_PCS. Refetch tidak memperingatkan operator dan POST menerima key lama. Ini juga bertentangan dengan klaim bahwa rename unit mengubah key (flow.md:103–105). AC37 hanya meliputi PCS ke ROLL.
  fix: Sertakan nilai unit efektif untuk UNIT_NOT_PCS dalam identitas dan data yang dibekukan dialog. Uji rename antarunit non-PCS serta perubahan dari satuan kosong ke non-PCS.
  disposition: Accepted. The `UNIT_NOT_PCS` state now carries `unit`, the effective unit text that the reason shows, and the key tuple holds it (`api.md` → Sampling plan, Plan key). The dialog reads the unit from the confirmed plan (`ui.md`). New AC38: `ROLL` to `ML`, and an empty unit to `ROLL`. Lesson: L461 extended (L267 was cited and not applied in full).

- id: F20
  severity: medium
  rule: BR3, BR15, D14, T07
  path: docs/modules/qc/sampling-standard/data.md:177
  evidence: SHARE ROW EXCLUSIVE menahan INSERT standar, tetapi pembacaan untuk memilih sumber draf bisa berjalan sebelum seed commit. Dokumen membolehkan draf hasil template setelah seed menerbitkan versi 1 (data.md:192–194), sedangkan flow.md:21 mewajibkan salinan versi aktif bila tersedia. Jika create terjadi lebih dahulu, seed harus melewati draf yang sudah ada. Jika seed terjadi lebih dahulu, create harus menyalin versi 1. Hasil yang didokumentasikan tidak sesuai dengan kedua urutan tersebut. [PostgreSQL Table-Level Locks](https://www.postgresql.org/docs/18/explicit-locking.html#LOCKING-TABLES)
  fix: Serialkan pemilihan sumber draf dengan seed sebelum create membaca versi. Uji seed dan create dalam kedua urutan. Selaraskan hasilnya di data.md dan flow.md.
  disposition: Accepted. Fix: "Buat Versi Baru" takes the table lock of the seed (`SHARE ROW EXCLUSIVE`) before it reads the source of its copy (`flow.md` → transitions, lock order; `data.md` → Seed). The seed table gives both orders: create first, the seed does nothing; seed first, the create copies version 1. The sentence that allowed a template draft is removed. Lesson: L463 extended.

- id: F31
  severity: medium
  rule: BR12, DS-M02, FS10
  path: docs/modules/qc/sampling-standard/ui.md:63
  evidence: Alert hanya ditetapkan ketika reload memberi key lain atau API mengirim 409. Jika operator mencentang A dan B, lalu sesi lain menghabiskan HOLD B, B tidak memiliki key live lagi (api.md:90,103). Dialog sekarang menyaring lot tanpa HOLD dan syncRows membuang baris yang hilang sebelum submit (incoming-decision-dialog.tsx:42–43,78–99). Delta belum menetapkan bahwa hilangnya B membatalkan konfirmasi. Request bisa memutuskan A saja tanpa operator meninjau perubahan pilihan. Lot baru yang dapat diputuskan juga belum memiliki key yang dikonfirmasi saat dialog dibuka.
  fix: Perlakukan key yang hilang dan lot yang baru dapat diputuskan sebagai perubahan di dialog. Bekukan submit sampai operator meninjau daftar dari reload yang sukses. Pertahankan payload asli selama outcome masih uncertain. Tambahkan contoh multi-lot dengan HOLD B habis saat reload.
  disposition: Accepted. The confirmed state of the dialog now holds its list of lots too. A lot without HOLD after a reload, and a lot that the dialog does not hold, raise the same `Alert` and block "Simpan" until "Tampilkan Rencana Terbaru" on a loaded detail (`ui.md` → Screen design decisions, States). An uncertain attempt keeps its first payload. New AC39 with two lots. Lesson: L461 extended.

- id: F32
  severity: medium
  rule: S11, D14, T08
  path: docs/modules/qc/sampling-standard/flow.md:35
  evidence: Kolom UUID menyamakan huruf besar dan kecil, tetapi lock berbasis teks hanya menyamakan bentuk yang diterima jika key dikanonisasi. Dengan dua ejaan UUID yang sama, dua request bisa mengambil lock berbeda dan melewati replay read. Sesudah request pertama commit, request kedua dapat menerima STALE_VERSION sebelum benturan UNIQUE. Rujukan stock-document.service.ts:151–152 menurunkan huruf secara eksplisit, sedangkan langkah flow hanya menyebut scope dan key. [PostgreSQL UUID Type](https://www.postgresql.org/docs/18/datatype-uuid.html)
  fix: Tetapkan satu representasi UUID untuk lock, lookup, dan persistence. Keluarkan idempotency_key dari hash payload atau pakai bentuk kanonisnya. Uji resend dan kiriman paralel dengan kedua ejaan.
  disposition: Accepted. The service turns the key into lower case once; the lock, the read, and the stored row use that form. The request hash leaves the key out (`flow.md` → Idempotency). AB8 adds the two letter cases. Lesson: L469.

- id: F7
  severity: low
  rule: D11, BR12, AB12
  path: docs/modules/qc/sampling-standard/data.md:198
  evidence: Cleanup scoped sudah terpisah. Kalimat precondition masih menyimpulkan bahwa fixture tidak akan membuat plan hanya karena fixture itu tidak menerbitkan standar. Standar aktif dari setup lain dalam database yang sama cukup untuk menyimpan plan dan membuat delete qCDecision di tracking.fixture.ts:75 ditolak oleh FK.
  fix: Nyatakan precondition sebagai keputusan milik fixture tidak memiliki snapshot. Pastikan skenario Tracking yang melakukan keputusan berjalan tanpa standar aktif yang berlaku untuk lot tersebut.
  disposition: Accepted. The precondition now reads: no decision of a Tracking scenario holds a plan row. The reset removes every standard before each test file (`preload.ts:39-44`), and no Tracking test creates one (`data.md` → Data rules). No lesson: a one-step wording fix.

- id: F16
  severity: low
  rule: H04, S03
  path: docs/modules/qc/sampling-standard/api.md:46
  evidence: Email aktor dan siapa yang boleh membacanya sudah jelas. Klaim “only personal data” tetap tidak terjamin. Catatan menerima teks bebas dan disimpan dalam detail serta snapshot event (api.md:62–70, data.md:105). Isian nama atau nomor kontak staf ikut tersimpan walau request logger sudah mengabaikan body.
  fix: Selaraskan api.md dan README C10. Sebut email aktor sebagai field identitas yang ditetapkan, lalu jelaskan perlakuan privasi Catatan dalam data versi dan audit.
  disposition: Accepted. `api.md` → Version response calls the email the one identity field. It states that "Catatan" is free text, visible to every reader and kept by the events. The form gets a hint under "Catatan" (`ui.md`). README C10 follows. No lesson: a one-step wording fix.

- id: F26
  severity: low
  rule: S14, S17, D14
  path: docs/modules/qc/sampling-standard/flow.md:22
  evidence: Append-only dan jenis snapshot sudah ditetapkan. Data.md:169 mengharuskan before_state dibaca di bawah lock. Flow memberikan lock dari UPDATE untuk Simpan dan menyebut DELETE kondisional dengan cascade untuk Hapus. Membaca setelah aksi itu memberi header baru untuk UPDATE atau kehilangan matriks untuk DELETE.
  fix: Tulis urutan eksplisit lock draf, cek state dan expected_version, baca before_state lengkap, mutasi, lalu simpan event. Tambahkan contoh perubahan header dan penghapusan matriks yang memeriksa snapshot awal.
  disposition: Accepted. One explicit order for a save, a publish, and a delete: lock the draft `FOR UPDATE`, check the status and `expected_version`, read `before_state` with the matrix, change, insert the event (`data.md` → Data rules; `flow.md` → transitions). The examples are plan tests of T11 and T12. No lesson: a one-step clarification.

- id: F33
  severity: low
  rule: D14, AB10
  path: docs/modules/qc/sampling-standard/data.md:147
  evidence: FOR SHARE NOWAIT menolak konflik row lock. PostgreSQL tetap menunggu table lock ROW SHARE yang dibutuhkan statement tersebut. Data.md:162 juga menyebut urutan induk dahulu berlaku selalu, walau data.md:148 menyebut baris anak lebih dulu dikunci oleh SQL langsung. [PostgreSQL SELECT Locking Clause](https://www.postgresql.org/docs/18/sql-select.html#SQL-FOR-UPDATE-SHARE)
  fix: Batasi jaminan NOWAIT ke konflik row lock dan urutan induk dahulu ke service. Nyatakan bahwa publish guard memakai kueri internal VOLATILE setelah lock untuk snapshot READ COMMITTED yang baru. [PostgreSQL Function Volatility](https://www.postgresql.org/docs/18/xfunc-volatility.html)
  disposition: Accepted. `data.md` limits `NOWAIT` to row lock conflicts, names the table lock wait, limits the parent-first order to the service, and states that the guard functions are `VOLATILE` and take a new snapshot per query at `read committed`. No lesson: a one-step clarification.

- id: F34
  severity: low
  rule: H01, S22
  path: docs/modules/qc/sampling-standard/api.md:105
  evidence: SHA-256 menentukan digest 32 byte, tetapi kontrak teks plan_key dan sampling_plan_key belum menentukan encoding atau batas input. API dan shared schema belum punya satu bentuk wire yang bisa diperiksa bersama.
  fix: Tetapkan bentuk kanonis, misalnya 64 karakter heksadesimal huruf kecil. Tambahkan contoh key valid, key salah format, dan key valid yang tidak cocok.
  disposition: Accepted. `plan_key` and `sampling_plan_key` are 64 hexadecimal characters in lower case. Another form answers 422; a right form that differs answers 409 (`api.md` → Plan key, Error cases; AB13). No lesson: a one-step clarification.

- id: F35
  severity: low
  rule: BR5, BR15, C01
  path: docs/modules/qc/sampling-standard/README.md:283
  evidence: C10 masih menyebut 105 cell per versi. Publish guard baru mengizinkan 50 range dan mewajibkan tujuh cell per range (data.md:138–142). Versi dengan 350 cell lulus AB10.
  fix: Tulis 105 cell untuk template versi 1 dan maksimum 350 cell untuk versi terbit.
  disposition: Accepted. README C10 reads: 105 cells in the template, at most 350 cells in a published version. No lesson: a one-step slip.

Coverage: Saya meninjau delta README.md, ui.md, api.md, data.md, dan flow.md antara 44ca2b769 dan 4f13ab235. Saya mencocokkan disposisi ronde 2, klarifikasi BR12, Codebase findings, SOP decisions, consumer endpoint, izin, sumber data UI, serta rujukan layar AC yang berubah. Istilah sampling_standard_slug dan SAMPLING_STANDARD_CHANGED sudah hilang dari lima dokumen.

Disposisi r2: F1 memperbaiki kiriman paralel biasa dan hash slug, tetapi masih terbuka pada kode 404 generik dan ejaan UUID (F32). F2 menutup siklus row lock yang dilaporkan, dengan batas jaminan di F33 dan celah baru di F30. F4 menyelesaikan contoh versi berubah dan PCS ke ROLL, tetapi masih terbuka pada label unit dan keanggotaan lot (F31). F7 memperbaiki cakupan reset, dengan perbaikan kecil pada precondition. F16 menetapkan label aktor, dengan klaim privasi yang masih perlu dibatasi. F20 masih terbuka pada create bersamaan dengan seed. F26 menetapkan append-only dan isi event, dengan urutan pembacaan yang perlu diperjelas. F6, F14, F24, F25, F27, F28, dan F29 ditutup oleh delta. F24 menetapkan penolakan isolasi selain READ COMMITTED. F29 memberlakukan batas publikasi 50 range dan menguji 50 serta 51.

Hitungan: AC17 memakai cell khusus 20/1. Lot 18 melewati limit 3 dan memenuhi syarat n cell, sehingga 18/1/2 dengan LOT_NOT_ABOVE_SAMPLE. AC29 menghasilkan satu draf biasa, nol draf setelah draf itu diterbitkan atau dihapus, dan nol efek tambahan dari replay. AC35 memakai Level III 3.201–10.000: versi 1 menghasilkan 315/21/22 dan cell versi 2 yang diberikan menghasilkan 200/14/15. AC36 memakai cell khusus 5/2 dan limit 3. Lot 2 menghasilkan 2/1/2, lot 1 menghasilkan 1/0/1, keduanya LIMIT. AC37 memakai Level III 91–150: 150 PCS menghasilkan 32/3/4. ROLL menghasilkan UNIT_NOT_PCS dan keputusan berikutnya tidak menyimpan plan.

### Coverage (owasp.md)
- Idempotency: found: F1, F32. Memeriksa ulang scope, hash, lock, replay, dan klasifikasi resend.
- Race conditions: found: F4, F7, F20, F26, F30, F31, F32, F33. Memeriksa visibilitas parent dan FK, lock matriks, seed berbarengan, snapshot audit, dan refetch dialog.
- N+1: not found: pemuatan standar aktif, histori, dan unit lot berbentuk batch. Jumlah statement dan panggilan apiFetch menunggu CODE.
- A01 Access control / API1 / API5 / API7: not found: izin baca Incoming, PO category grant, dan izin mutasi khusus tetap dicantumkan. Tenant n/a (S09). Input URL n/a karena desain tidak menerima URL.
- A02 Misconfiguration / API8: not found: body limit standar 64 KiB. CORS, header, dan konfigurasi debug di luar perubahan desain.
- A03 Supply chain: n/a: tidak ada perubahan dependensi.
- A04 Cryptography: not found: SHA-256 mengidentifikasi plan dan server tetap menghitung nilainya. Kredensial dan TLS n/a untuk delta ini.
- A05 Injection: not found: rancangan mengikuti query advisory lock berparameter dan urutan list tetap. Tidak ada SQL implementasi untuk diperiksa.
- A06 Insecure design / API6: found: F4, F20, F30, F31. Memeriksa penegakan BR12, aturan bootstrap, dan integritas matriks terbit.
- A07 Authentication / API2: n/a: mekanisme dan identitas autentikasi tidak berubah.
- A08 Data integrity: found: F20, F26, F30, F33. Memeriksa pengisian audit, transisi seed, dan guard status serta matriks.
- A09 Logging and alerting: found: F16. Omit body untuk standar diterapkan pada desain untuk request diterima dan ditolak. Alerting di luar delta.
- A10 Exceptional conditions: found: F1, F31. Memeriksa penolakan resend dan pemulihan setelah reload.
- API3 Object properties: found: F4, F16, F34. Memeriksa nilai plan dari server, sumber alasan pada UI, bentuk wire, dan pemaparan data versi.
- API4 Resource consumption: found: F34, F35. Batas body 64 KiB, jendela list, dan 50 range telah dicantumkan.
- API9 Inventory: not found: dua endpoint Incoming yang berubah dan endpoint standar memiliki consumer UI. Pembaruan bukti inventaris menunggu PLAN/CODE.
- API10 Third-party APIs: n/a: tidak ada panggilan ke pihak ketiga.

Limitations: Review baca saja terhadap desain pada HEAD 4f13ab235. Test, build, dan gate tidak dijalankan sesuai instruksi. PLAN belum ada pada tahap DESIGN, dan angka unit salinan produksi berada di database lokal yang tidak dapat saya baca.
