# DESIGN review r5 — QC sampling standard

- Reviewed commit: `ae04c970d` (branch `feature/qc-aql-engine`)
- Stage: DESIGN, round 5 (delta `39d69585a..ae04c970d` and the round 4 dispositions)
- Reviewer: Codex CLI through Orca (dispatch `ctx_e2d824c0190c`, detached review worktree, no write)
- Model: `gpt-6.2-sol` · Effort: high
- Author: claude:fable (the session of Kujangga, positions `SA` and `ARC`)
- Verdict: APPROVED (4 findings: 0 high, 0 medium, 4 low)
- `git status --short` in the review worktree after the review: clean, HEAD `ae04c970d`
- Dispositions: 4 accepted, 0 rejected. The four low fixes are wording in `README.md` and `ui.md`.
  They start no new round (`orchestrator/references/review-loop.md`). The DESIGN loop is closed.

## Reviewer reply (verbatim) with dispositions

Verdict: APPROVED
Summary: [Certain] Review DESIGN ronde 5 memeriksa enam disposisi pada commit ae04c970d. F36–F39 dan F41 tuntas untuk skenario ronde 4. F40 masih perlu mempersempit 422 di AB8, dan ada tiga klarifikasi lain berseverity low.

Findings:

- id: F42 (lanjutan F40)
  severity: low
  rule: FS12, FQ08, DS-M07
  path: docs/modules/qc/sampling-standard/README.md:224
  evidence: AB8 menyatakan setiap 422 pada resend mempertahankan status belum pasti untuk empat mutasi standar. Jika jawaban publish hilang lalu resend mendapat 422 SAMPLING_STANDARD_INCOMPLETE, flow.md:64–69 dan use-command-outcome.ts:246–256 menetapkannya sebagai kegagalan terkonfirmasi. API juga mengembalikan 422 SAMPLING_STANDARD_EFFECTIVE_DATE_PAST setelah pemeriksaan replay. Baris AB8 sudah menambah FE logic test, tetapi skenario inputnya hanya menyebut 404 generik.
  fix: Sebut 422 VALIDATION_ERROR sebelum pemeriksaan replay secara eksplisit di AB8 dan ui.md:203. Uji bahwa kode itu dan NOT_FOUND generik mempertahankan key serta payload. Uji bahwa 422 domain publish yang terdaftar di postReplayCodes mengakhiri status belum pasti.
  disposition: Accepted. AB8 and `ui.md` → States name 422 `VALIDATION_ERROR` as the code before the key check. AB8 states that the two publish codes of 422 come after it and confirm a failure. No lesson: a one-step clarification.

- id: F43 (batas perilaku baru pada F36)
  severity: low
  rule: BR12, DS-M02
  path: docs/modules/qc/sampling-standard/ui.md:63
  evidence: Kondisi kedua meminta Alert ketika lot yang tampil kehilangan kelayakan. Kalimat berikutnya dan README.md:368 mengatakan lot dengan HOLD yang belum dihitung tidak pernah memicu Alert. Koreksi hitung dapat mengosongkan counted_at dan tetap menyisakan HOLD, misalnya pembalikan hitung terakhir dengan delta nol sebelum keputusan pertama (incoming.service.ts:1266–1273, 1325–1332). Lot itu keluar dari himpunan berdasarkan slug dan memenuhi kondisi kedua.
  fix: Batasi kalimat tanpa Alert pada lot yang berada di luar himpunan sebelum dan sesudah refresh. Nyatakan bahwa pembalikan hitung pada lot yang tampil memicu Alert dan mengeluarkannya setelah konfirmasi.
  disposition: Accepted. `ui.md` limits the sentence without an `Alert` to a lot outside the set before and after a reload. A reversed count on a lot of the dialog is case two. The README clarification follows. No lesson: a one-step clarification.

- id: F44
  severity: low
  rule: BR12, FQ02
  path: docs/modules/qc/sampling-standard/README.md:209
  evidence: AC40 meminta submit A setelah refresh pertama, lalu melanjutkan dengan refresh kedua di dialog yang sama. Submit yang berhasil menutup dialog (incoming-decision-dialog.tsx:111–115). Jika keputusan menghabiskan HOLD, A juga hilang saat dialog dibuka kembali. Kondisi akhir A dengan kuantitas yang diketik perlu dimulai dari percobaan tersendiri.
  fix: Tulis dua skenario dengan fixture yang sama. Pada skenario pertama centang A dan verifikasi request hanya untuk A saat B masih belum dihitung. Pada skenario kedua isi dan centang A tanpa submit, lalu hitung B di sesi lain. Verifikasi pemblokiran submit dan hasil konfirmasi saat HOLD B masih positif.
  disposition: Accepted. AC40 holds two cases on one fixture: a submit of A while B is not counted, and an open dialog without a submit while B gets its count. No lesson: a one-step clarification.

- id: F45
  severity: low
  rule: H01, S10, T11
  path: docs/modules/qc/sampling-standard/README.md:229
  evidence: AB13 membuka tiga input dengan syarat key berbeda dari hasil server. Input pertama justru harus cocok. Frasa “The first is stored” juga membiarkan objek yang disimpan ambigu. API menetapkan penyimpanan rencana hasil perhitungan server dan hanya memakai key sebagai pembanding (api.md:118–123).
  fix: Hapus syarat pembuka bahwa semua key berbeda. Nyatakan bahwa digest yang cocok menyimpan keputusan dan snapshot yang dihitung server. Pertahankan 409 tanpa write untuk digest valid yang berbeda, dan 422 untuk digest 64 karakter yang memuat setidaknya satu huruf kapital A–F.
  disposition: Accepted. AB13 lists the three keys without the opening condition. The matching digest stores the decision with the plan that the server computed. No lesson: a one-step clarification.

Coverage: Delta README.md, ui.md, dan data.md pada 39d69585a..ae04c970d, dengan potongan api.md dan flow.md yang dirujuk untuk kontrak. Pemeriksaan mencakup BR12, pemetaan layar dan izin pada baris berubah, reuse detail Incoming dan use-command-outcome, SOP D14, serta AC40, AB8, AB10 dan AB13. Saya mencocokkan aturan backend dan frontend yang relevan, kebijakan pengujian, DS-M07, serta Known Deviations.

- F36: selesai untuk kasus ronde 4. Satu himpunan memakai counted_at dan HOLD positif saat buka, refresh, dan konfirmasi. Lot yang tetap belum dihitung tidak masuk. Lot yang baru dihitung masuk tanpa centang setelah konfirmasi. F43 dan F44 menjelaskan dua masalah rumusan pada delta.
- F37: selesai. AC38–AC40 berada dalam tabel yang sama dengan AC37 dan cakupan QA mencapai AC40. [GFM Tables](https://github.github.com/gfm/#tables-extension-)
- F38: selesai. SHARE ROW EXCLUSIVE berkonflik dengan ROW EXCLUSIVE untuk DML dan dengan pemegang mode yang sama. ACCESS SHARE untuk pembacaan biasa dan ROW SHARE untuk SELECT FOR UPDATE atau FOR SHARE kompatibel. Publish bisa mengunci draf, lalu menunggu pada UPDATE. INSERT biasa belum mempunyai baris anak sebelum trigger. UPDATE dan DELETE mengambil lock baris anak sebelum row trigger. NOWAIT berlaku pada lock baris induk. SOP README mengikuti urutan flow.md:26–29. [PostgreSQL Explicit Locking](https://www.postgresql.org/docs/18/explicit-locking.html#LOCKING-TABLES) [PostgreSQL SELECT](https://www.postgresql.org/docs/18/sql-select.html#SQL-FOR-UPDATE-SHARE) [PostgreSQL trigger implementation](https://raw.githubusercontent.com/postgres/postgres/REL_18_STABLE/src/backend/commands/trigger.c)
- F39: selesai. AB13 sekarang membedakan digest yang cocok, digest valid yang berbeda, dan kapital A–F. Ketiga hasil status sesuai api.md:115–120. F45 memperjelas objek yang disimpan dan syarat awal.
- F40: belum tuntas untuk cakupan 422 di AB8. Alert yang meminta muat ulang sudah khusus kiriman pertama. Resend yang terkena validasi request atau 404 router mempertahankan percobaan. AB8 sudah mencantumkan FE logic test. F42 mencatat pembedaan 422 berdasarkan kode.
- F41: selesai. AB10 meminta INSERT range dijalankan ketika transaksi pembuat parent masih terbuka. Dengan transaksi itu tetap terbuka sampai penolakan, parent belum terlihat pada READ COMMITTED. Uji harus membuktikan penolakan spesifik guard matriks. FK 23503 saja tidak meluluskan uji. DELETE cascade draf tetap berhasil. [PostgreSQL Read Committed](https://www.postgresql.org/docs/18/transaction-iso.html#XACT-READ-COMMITTED) [PostgreSQL Function Volatility](https://www.postgresql.org/docs/18/xfunc-volatility.html)

### Coverage (owasp.md)
- Idempotency: found: F42. Memeriksa scope, normalisasi UUID, replay sebelum guard status, konflik hash, dan retensi key serta payload saat hasil belum pasti.
- Race conditions: found: F43 dan F44 pada rumusan refresh dan skenario uji. Memeriksa lock create dan seed, visibilitas parent, penolakan guard, dan cascade draf.
- N+1: not found: dialog membaca satu detail Incoming dan membandingkan lot berdasarkan slug. flow.md:95–98 menetapkan pembacaan batch untuk unit dan standar.
- A01 Access control / API1 / API5 / API7: not found: requirePerm keputusan dan PO category grant tetap berlaku pada aksi yang berubah. Tenant n/a (S09). Input URL n/a karena tidak ada parameter URL dari operator.
- A02 Misconfiguration / API8: not found: batas body 64 KiB tetap berlaku. Delta tidak mengubah CORS, header, atau rute debug.
- A03 Supply chain: n/a: delta tidak mengubah dependensi.
- A04 Cryptography: not found: plan_key tetap berupa SHA-256 yang dihitung server. Kredensial dan TLS berada di luar delta.
- A05 Injection: not found: delta tidak menambah masukan SQL, HTML, atau konfigurasi sort. Rancangan tetap merujuk pola advisory lock berparameter.
- A06 Insecure design / API6: found: F43 dan F44. Memeriksa perubahan kelayakan lot dan perilaku submit setelah refresh. Delta tidak menambah endpoint atau aksi bisnis.
- A07 Authentication / API2: n/a: delta tidak mengubah autentikasi dan rotasi token.
- A08 Data integrity: not found: memeriksa perubahan guard matriks, urutan lock, cascade draf, dan pembekuan snapshot keputusan.
- A09 Logging and alerting: not found: delta mempertahankan event append-only dan activity log. Delta tidak mengubah konfigurasi alert keamanan.
- A10 Exceptional conditions: found: F42. Kode 422 sebelum replay dan 422 domain setelah replay memerlukan hasil UI yang berbeda.
- API3 Object properties: found: F45. Key pembanding berasal dari rencana yang ditampilkan. API tetap menjadi sumber nilai snapshot.
- API4 Resource consumption: not found: memeriksa batas key 64 karakter, body 64 KiB, dan 50 rentang atau 350 cell per versi terbit.
- API9 Inventory: not found: perubahan UI tetap memakai detail dan endpoint keputusan Incoming yang sama. Delta tidak menambah rute publik.
- API10 Third-party APIs: n/a: delta tidak menambah konsumsi API pihak ketiga.

Limitations: Review baca saja pada HEAD ae04c970d dengan worktree bersih. Saya memakai ref origin/staging lokal untuk memeriksa posisi karena team:whoami menjalankan git fetch. Uji, build, dan gate berada di luar penugasan ini. PLAN belum ada pada tahap DESIGN, dan statistik unit dari salinan basis data produksi tidak dapat saya verifikasi.
