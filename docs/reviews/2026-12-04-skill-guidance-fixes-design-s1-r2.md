# DESIGN review s1, round 2 (delta)

Reviewed commit: d3037ba247839c78b5e010c8337750a818744605 · Reviewer: codex-cli 0.172.0, gpt-6.2-sol, effort high, read-only · Author: claude-opus-5.5

## Reviewer reply

Verdict: REVISE
Summary: [Certain] Delta ronde 2 masih memerlukan koreksi pada urutan lock dan replay stok, redaksi log, serta pola pemeriksaan URL keluar. Penolakan perubahan `AGENTS.md` sesuai dengan non-goals plan.

Findings:
- id: F1
  severity: medium
  rule: S11
  path: .agents/skills/backend-dev-flow/references/rules/security.md:170
  evidence: Kutipan “`reject.service.ts` re-checks first” berlaku untuk `create`. Pada `reverse`, `reject.service.ts:299–306` mengambil lock dokumen sebelum `findReplay`. Contoh RJF di baris 181 juga melewatkan pemeriksaan tanggal dan periode melalui `resolveOccurredOn` pada `reject.service.ts:234`.
  fix: Sebutkan urutan lock dan replay untuk `create`, `reverse`, dan penyesuaian stok. Tambahkan pemeriksaan tanggal dan periode sebelum alokasi nomor RJF.

- id: F2
  severity: medium
  rule: S03
  path: .agents/skills/backend-dev-flow/references/rules/security.md:63
  evidence: `request.logger.ts:37–46` membaca JSON mentah saat body tervalidasi tidak tersedia, termasuk pada rute tanpa validator JSON. `logger.ts:22–28` melewati objek pada `depth > 5`. Instruksi di baris 74 dan ringkasan di `rules.md:144` masih membolehkan nama field yang cocok sebagai perlindungan tanpa syarat kedalaman.
  fix: Jelaskan syarat fallback JSON, termasuk batas ukuran dan pengecualian 413. Andalkan nama field hanya dalam jangkauan serializer. Gunakan `OMIT_BODY` untuk rute dengan rahasia di luar jangkauan itu.

- id: F3
  severity: medium
  rule: S21
  path: .agents/skills/backend-dev-flow/references/rules/security.md:360
  evidence: Pola meminta pembaca menyalin `checkDeliveryHost` untuk menerapkan HTTPS dan allowlist host. Pada `sso-session.service.ts:119–129`, daftar host hanya mengatur pengecualian alamat privat. Pemeriksaan skema berada di `isDeliverableUrl` pada baris 337–343 dan mengizinkan HTTP untuk `localhost` di luar produksi.
  fix: Rujuk `checkDeliveryHost` untuk pemeriksaan alamat tujuan. Nyatakan pemeriksaan HTTPS dan allowlist host sebagai langkah tersendiri untuk fitur baru. Catat pengecualian OIDC pada deskripsi perilaku saat ini.

- id: F4
  severity: low
  rule: S21
  path: .agents/skills/backend-dev-flow/references/rules.md:162
  evidence: Klaim “The only configured URL today” juga muncul di `rules/security.md:348`. `apps/api/src/lib/s3.ts:5–10` mengatur endpoint melalui `S3_ENDPOINT`, lalu baris 18–29 memakai client itu untuk operasi penyimpanan.
  fix: Sebut OIDC sebagai contoh URL yang dikonfigurasi per client. Sebut endpoint S3 sebagai konfigurasi deployment.

- id: F5
  severity: low
  rule: G06, R012
  path: .agents/skills/backend-dev-flow/references/rules.md:33
  evidence: Frasa “ends in a safe `.catch(h)` chain” masih ambigu untuk rantai yang berakhir dengan `.finally(f)`. `r012-void-best-effort.ts:114–122` menerima bentuk itu saat kedua callback aman.
  fix: Cantumkan `.catch(h)` dan `.catch(h).finally(f)` secara eksplisit. Pertahankan ketentuan G06 untuk penulisan kode.

- id: F6
  severity: low
  rule: T06
  path: .agents/skills/backend-dev-flow/references/rules/testing.md:66
  evidence: T06 menyebut tiga mode `bun run test`, termasuk `test:serial`. `test-parallel.ts:70–80` memilih dua mode. `apps/api/package.json:27–29` mendefinisikan `test:serial` sebagai skrip tersendiri.
  fix: Jelaskan dua mode `bun run test`. Sebut `bun run test:serial` dan `bun run test:migration` sebagai perintah terpisah.

- id: F7
  severity: low
  rule: S26
  path: .agents/skills/backend-dev-flow/references/rules/security.md:483
  evidence: Kalimat tentang `redirectTarget` juga mengatribusikan fallback login ke fungsi itu. `logout.service.ts:69–78` mengembalikan `null` saat target ditolak. `endSessionByHint` memilih `loginUrl()` pada baris 117.
  fix: Sebut pemeriksaan origin pada `redirectTarget` dan pemilihan URL login pada `endSessionByHint`.

Coverage: Ketujuh file delta s1, seluruh disposisi F1–F11, Writing standard, plan mini, dan audit §A1. Saya memeriksa sumber stok, logger, queue, OIDC, Prisma, QC, checker, dan runner tes pada commit yang direview. Saya mencari kontradiksi di `.agents`, `AGENTS.md`, `docs/conventions`, dan `docs/ai-development-flow.md`.

Limitations: Pemeriksaan statis. Tes dan gate tidak dijalankan sesuai instruksi. `team:whoami` tidak dapat membaca `origin/main`. Commit dan sumber yang diperlukan tersedia secara lokal.
## Dispositions

F1: accepted — `rules/security.md` S11 step 5 now says the lock and re-check order differs per operation and tells the reader to read the service it copies (no per-path list). The RJF snippet pre-check comment now names date and period (`resolveOccurredOn`) before item, location, and balance.
F2: accepted — `rules/security.md` S03: the raw re-read happens when no validated body exists (failed validation or no JSON validator; `mayReadRawBody`). The instruction adds "at nesting depth 5 or less" and sends a route with a secret outside that reach to `OMIT_BODY`. `rules.md` S03 already names `OMIT_BODY`.
F3: accepted — S21 Pattern no longer says "copy `checkDeliveryHost`"; it lists https + allowlist as the rule and cites `checkDeliveryHost` only for the resolved-address step. Current state records that `isDeliverableUrl` accepts `http` on `localhost` outside production (`sso-session.service.ts`).
F4: accepted — `rules.md` S21 now gives the OIDC back-channel URI as an example of a per-client URL and calls the S3 endpoint deployment config; `rules/security.md` Current state says "fixed or deployment-configured hosts, plus one per-client URL".
F5: accepted — `rules.md` R012 row names `.catch(h)` and `.catch(h).finally(f)` with safe callbacks (`r012-void-best-effort.ts`).
F6: accepted — `rules/testing.md` T06 lists two `bun run test` modes and names `bun run test:serial` and `bun run test:migration` as separate scripts.
F7: accepted — S26 line: `redirectTarget` checks the origin and returns `null`; `endSessionByHint` then uses `loginUrl()` (`logout.service.ts`).
