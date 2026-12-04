# DESIGN review s1, round 1

Reviewed commit: 0e02f00240898b20e802aa4ff46b4a62296976d4 · Reviewer: codex-cli 0.172.0, gpt-6.2-sol, effort high, read-only · Author: claude-opus-5.5
Slice files: see `/tmp/skill-guidance-fixes/files-s1.txt` (listed below)

- .agents/skills/backend-dev-flow/references/app-and-state.md
- .agents/skills/backend-dev-flow/references/bootstrap.md
- .agents/skills/backend-dev-flow/references/rules.md
- .agents/skills/backend-dev-flow/references/rules/jobs.md
- .agents/skills/backend-dev-flow/references/rules/owasp.md
- .agents/skills/backend-dev-flow/references/rules/security.md
- .agents/skills/backend-dev-flow/references/rules/testing.md
- .agents/skills/backend-dev-flow/references/rules/typescript-code.md
- .agents/skills/backend-database/references/schema-design.md
- .agents/skills/backend-database/references/soft-delete.md

## Reviewer reply

Verdict: REVISE
Summary: [Certain] Pada commit `0e02f00240898b20e802aa4ff46b4a62296976d4`, panduan replay stok, inisialisasi queue, redaksi log, dan cakupan OIDC masih berbeda dari kode. Tabel checker juga belum mencakup perilaku R012 dan R013 secara akurat. Keputusan yang sudah disetujui dalam plan tetap berlaku.

Findings:
- id: F1
  severity: medium
  rule: S11
  path: .agents/skills/backend-dev-flow/references/rules/security.md:162
  evidence: Langkah 5 menyuruh mengambil row lock sebelum replay. `reject.service.ts:244–265` memeriksa replay sebelum `resolveLocation` dan `postStockEntries`, sedangkan `stock.service.ts:531–537` mengambil item lock sebelum replay. Contoh pada baris 171 juga melewati pemeriksaan awal pada `reject.service.ts:234–239` yang mencegah permintaan tidak valid menghabiskan nomor dokumen.
  fix: Jelaskan urutan replay per operasi. Tambahkan pemeriksaan awal sebelum alokasi nomor pada contoh `RJF`. Pecah langkah 5 yang berisi 27 kata.

- id: F2
  severity: medium
  rule: S03
  path: .agents/skills/backend-dev-flow/references/rules/security.md:62
  evidence: Kalimat baru menyebut setiap pergantian huruf besar atau kecil sebagai pemisah dan mengatakan logger meredaksi key. `logger.ts:13–28` hanya memisahkan transisi huruf kecil atau angka ke huruf besar, mempertahankan nama key, mengganti nilainya, dan berhenti pada `depth > 5`. `request.logger.ts:35–46` juga dapat mencatat data mentah saat hasil validasi tidak tersedia, sementara `app.ts:77–84` menetapkan pengecualian body.
  fix: Uraikan aturan pemisahan, batas kedalaman, dan pengecualian body dalam kalimat pendek. Selaraskan ringkasan S03 di `rules.md:144` agar pembaca memahami kapan penamaan field cukup untuk memicu redaksi. Kalimat tokenizer saat ini berisi 35 kata.

- id: F3
  severity: medium
  rule: J01
  path: .agents/skills/backend-dev-flow/references/rules/jobs.md:12
  evidence: Kalimat 28 kata itu menyimpulkan bahwa `import app` tidak membuka socket BullMQ. Rantai impor aplikasi mencapai `supplier-import.queue.ts:5`, yang membuat `new Queue` saat modul dimuat. Paragraf yang sama mengakui queue tersebut masih eager. `backend-jobs/references/setup.md:103–104` masih mengulang klaim umum itu.
  fix: Nyatakan lazy initialization sebagai aturan untuk queue baru. Jelaskan bahwa queue lama masih dapat membuka koneksi saat `app` diimpor. Selaraskan `setup.md` dengan kondisi tersebut.

- id: F4
  severity: medium
  rule: S21
  path: .agents/skills/backend-dev-flow/references/rules/security.md:336
  evidence: Bagian yang diperbarui masih mengatakan ERP hanya menghubungi host tetap dan menyebut pemeriksaan URL konfigurasi sebagai pola untuk fitur pertama. `sso-session.service.ts:358–394` sudah mengirim logout ke `sso_backchannel_logout_uri` milik client setelah memeriksa alamat tujuan. Klaim host tetap juga ada di `rules.md:162`.
  fix: Cantumkan `deliverBackchannelLogout` sebagai jalur yang sudah memakai URL konfigurasi. Sebutkan pemeriksaan tujuan dan penolakan redirect. Selaraskan ringkasan S21.

- id: F5
  severity: medium
  rule: S24, S26
  path: .agents/skills/backend-dev-flow/references/rules/security.md:404
  evidence: S24 masih membatasi rute publik pada `/health` dan modul auth. `app.ts:145–149` juga memasang `/api/oidc`. `oidc.routes.ts:10–13` memasang discovery, JWKS, token, dan logout. Discovery dan JWKS secara eksplisit publik. S26 pada baris 464 juga menyatakan API tidak mengirim redirect, padahal `logout.controller.ts:47–55` mengembalikan 302.
  fix: Cantumkan permukaan OIDC dan pemeriksaan masing-masing endpoint. Dokumentasikan redirect logout yang divalidasi di `logout.service.ts:69–78`. Selaraskan S24 di katalog dan checklist keamanan.

- id: F6
  severity: low
  rule: G06, R012
  path: .agents/skills/backend-dev-flow/references/rules.md:33
  evidence: Baris baru hanya menyebut callee yang menangani error. `r012-void-best-effort.ts:114–122` dan `:189–201` juga menerima chain dengan `.catch()` yang aman, termasuk `.finally()` yang aman setelahnya. `docs/conventions/check-conventions.md:25` menyebut kedua jalur.
  fix: Cantumkan kedua jalur yang diterima checker. Pertahankan panduan G06 sebagai aturan penulisan apabila aturannya lebih ketat daripada checker.

- id: F7
  severity: low
  rule: D07, R013
  path: .agents/skills/backend-dev-flow/references/rules.md:34
  evidence: Baris baru hanya menyebut pengecualian folder. `r013-decimal-rounding.ts:229–233` juga menerima `R013_EXEMPT` per file dan member dengan alasan. Daftar operasi yang diperiksa terbatas pada `round`, `floor`, `ceil`, dan `trunc` dari global `Math`, serta bentuk `Number#toFixed` yang didukung.
  fix: Sebutkan operasi yang diperiksa dan kedua jenis pengecualian, sesuai `docs/conventions/check-conventions.md:26`.

- id: F8
  severity: low
  rule: A04, D1
  path: .agents/skills/backend-dev-flow/references/rules.md:90
  evidence: Baris D1 yang baru sesuai dengan `layers.arch.test.ts:44–71`. Namun A04 dan `AGENTS.md:248` masih berbunyi “only the service imports `config/prisma`”. `backend-database/SKILL.md:10–11` menyebut pengecualian, dan `stock-document-number.ts:2` menunjukkan contoh impor dari `src/lib/`.
  fix: Pertahankan baris D1. Jelaskan di A04 bahwa pembatasan berlaku pada lapisan fitur, beserta pengecualian yang didokumentasikan. Catat ketidaksesuaian ringkasan `AGENTS.md` sebagai tindak lanjut karena file itu di luar cakupan plan.

- id: F9
  severity: low
  rule: T06
  path: .agents/skills/backend-dev-flow/references/rules/testing.md:66
  evidence: T06 dan tabel `bootstrap.md:83–85` menyebut `test` sebagai run paralel dan `test:serial` sebagai “whole suite”. `test-parallel.ts:70–85` memilih run serial jika diberi path. Kedua perintah mengecualikan migration tests, yang punya skrip tersendiri di `apps/api/package.json:29`.
  fix: Sebutkan tiga mode secara eksplisit. `test` tanpa path menjalankan suite reguler secara paralel. `test <path>` dan `test:serial` berjalan serial. `test:migration` menjalankan suite migrasi.

- id: F10
  severity: low
  rule: S14, H05
  path: .agents/skills/backend-dev-flow/references/rules/security.md:231
  evidence: Status 403 sesuai keputusan B9, dan status 400 pada QC handover sesuai `handover.service.ts:658` serta `qc.shared.ts:30`. Frasa “keep it until that module changes” tidak menjelaskan apakah perubahan QC yang tidak terkait approval juga harus mengubah status.
  fix: Nyatakan 403 sebagai aturan. Catat 400 sebagai perilaku kontrak QC handover saat ini. Kaitkan perubahan status dengan perubahan kontrak approval yang disetujui.

- id: F11
  severity: low
  rule: "-"
  path: .agents/skills/backend-dev-flow/references/rules/security.md:337
  evidence: B12 dan Design langkah 2 meminta penggantian nomor baris dengan simbol. Beberapa kutipan hanya menghapus nomor baris. Contohnya, baris 338 tidak menyebut `buildRateUrl`, baris 425 tidak menyebut `login`, dan baris 463 tidak menyebut `getAttachmentDownload`. Selain itu, `rules/typescript-code.md:5` menunjuk “Checker code”, sementara judul bagian di `rules.md:14` adalah “Checker codes”.
  fix: Tambahkan nama simbol pada kutipan B12 yang masih berupa nama file saja. Gunakan judul bagian yang tepat pada rujukan tabel checker.

Coverage: Seluruh diff s1 dan daftar 10 filenya. Saya membaca Writing standard, Backend rules, dan Frontend rules di `AGENTS.md`, serta Brief, Design, Decisions, dan Ledger pada plan mini. Saya memetakan audit §A untuk B1–B6, B8–B10, dan B12, memeriksa seluruh sumber yang disebutkan untuk s1, serta membandingkan panduan terkait di `.agents`, `docs/conventions`, dan `docs/ai-development-flow.md`.

Limitations: Review ini terbatas pada slice s1 dan pemeriksaan statis. Tes dan gate tidak dijalankan sesuai instruksi. `team:whoami` tidak dapat membaca `origin/main`. Commit yang direview dan sumbernya tersedia secara lokal.
## Dispositions

# Dispositions — slice s1 (round 1)

F1: accepted — `rules/security.md` S11 step 5 now says the lock and re-check order differs per operation (`stock.service.ts` locks first with `lockStockItem`, `reject.service.ts` re-checks first); the RJF example names the read-only pre-checks before `nextStockDocumentNumber`; step 5 split into short sentences.
F2: accepted — `rules/security.md` S03 rewritten in short sentences: validated body preferred, small invalid body re-read raw, `OMIT_BODY` paths, `serializeLogValue` keeps the key and redacts the value, split rule (lowercase or digit before uppercase), depth limit 5. `rules.md` S03 row aligned (word of `SENSITIVE_WORDS`, or the path in `OMIT_BODY`).
F3: accepted — `rules/jobs.md` J01 and `backend-jobs/references/setup.md` now state lazy creation as the rule for new queues and that older eager queue files can still open a connection on `import app`.
F4: accepted — `rules/security.md` S21 Current state adds `deliverBackchannelLogout` (`isDeliverableUrl`, `checkDeliveryHost`, `OIDC_BACKCHANNEL_ALLOWED_HOSTS`, pinned address, timeout, no redirect); Pattern points to `checkDeliveryHost`. `rules.md` S21 row aligned.
F5: accepted — S24 public routes add `/api/oidc` (discovery and JWKS public, token checks client credentials, logout checks `id_token_hint`) in `rules/security.md`, `rules.md`, and the `backend-security-review` checklist. S26 now names the OIDC logout 302 and `redirectTarget` origin check.
F6: accepted — `rules.md` R012 row names both accepted forms (safe `.catch(h)` chain or a self-catching callee), as `docs/conventions/check-conventions.md`.
F7: accepted — `rules.md` R013 row names the four `Math` functions, `Number#toFixed`, `R013_EXCLUDED_SCOPES`, and `R013_EXEMPT` entries.
F8: accepted (partly) — `rules.md` A04 now limits "only the service" to feature modules and names the `src/lib/`, worker, and bulk-upsert exceptions. The `AGENTS.md` summary line: rejected — out of plan scope; recorded as step-2 follow-up.
F9: accepted — `rules/testing.md` lists the three modes of `bun run test` and that all skip `src/test/migration/` (`test:migration`); `bootstrap.md` rows say "regular suite" and name the scoped serial run.
F10: accepted — `rules/security.md` S14 Test states 403 as the rule, 400 `QC_APPROVAL_ACTOR_INVALID` as the current QC handover contract, changed only in an approved change to that approval contract.
F11: accepted — symbols added: `buildRateUrl`, `login`, `getAttachmentDownload`; `typescript-code.md` cites `rules.md` → Checker codes.
