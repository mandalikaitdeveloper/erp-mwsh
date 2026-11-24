# Review: api-test-speed DESIGN+PLAN round 1

Reviewed commit: `fb1041494` · Reviewer: Codex CLI 0.172.0, `gpt-6-luna`, effort high · Author: Claude Code (claude-opus-5-5)

## Reply

Verdict: REVISE
Summary: **[Certain]** Ada satu celah guard berisiko tinggi: target database atau Redis jarak jauh masih bisa menerima operasi destruktif. AC1 juga menetapkan jumlah tes yang bertentangan dengan tes baru yang direncanakan.

Findings:
- id: F1
  severity: high
  rule: -
  path: docs/plans/2026-11-24-api-test-speed.md:181
  evidence: BR5 meminta target lokal, tetapi verifikasi T10 hanya mencakup nama database, port Redis, indeks, dan penolakan database development. `assertTestEnvironment` memeriksa nama database dan perbedaannya dari database development, tetapi tidak memeriksa hostname database atau Redis (`apps/api/src/test/test-environment.ts:9-30`). Skenario: `.env.test` menunjuk ke host jarak jauh dengan nama database `_test`; runner tetap dapat memigrasi atau menghapus database itu, lalu `FLUSHDB` pada Redis jarak jauh port 6380.
  fix: Wajibkan URL database lokal melalui `isLocalTestDatabaseUrl` sebelum migrasi atau penghapusan. Validasi hostname Redis sebagai loopback sebelum `flushdb`. Tambahkan tes penolakan kedua target tersebut sebelum operasi tulis.
- id: F2
  severity: medium
  rule: -
  path: docs/plans/2026-11-24-api-test-speed.md:69
  evidence: AC1 mensyaratkan jumlah tes tetap `7755`, sedangkan T10–T12 menambahkan tes guard, wrapper, dan isolasi. Dengan tes baru, jumlah total tidak bisa tetap sama tanpa mengecualikannya; pengecualian itu tidak dinyatakan.
  fix: Bandingkan jumlah tes lama yang dipertahankan dan hasil serial-versus-paralel pada commit yang sama. Nyatakan bahwa tes infrastruktur baru menambah jumlah total yang diharapkan.
- id: F3
  severity: medium
  rule: -
  path: docs/architecture/0010-parallel-api-tests.md:54
  evidence: Nama database pekerja dan indeks Redis ditentukan hanya oleh nama database dasar dan nomor worker. Dua pemanggilan `test` bersamaan dengan `.env.test` yang sama dapat menghapus database pekerja dan mengosongkan indeks Redis yang sedang dipakai pemanggilan lain. Testing policy meminta satu runner per pasangan database dan indeks Redis, tetapi ADR dan task T11 tidak menetapkan atau menegakkan batasan itu.
  fix: Cegah runner bersamaan dengan lock yang melindungi seluruh siklus migrasi, clone, dan tes; atau dokumentasikan batasan satu runner sebagai prasyarat eksekusi dan tambahkan pemeriksaan yang menolak pemanggilan kedua.

Coverage: Membaca `AGENTS.md`, ADR 0010 dan 0002, seluruh plan, testing policy, katalog aturan backend, serta semua sumber yang ditentukan. `HEAD` cocok dengan commit `fb1041494`. Klaim Bun parallel diperiksa pada [dokumentasi Bun](https://bun.com/docs/test/parallel); semantik clone dan pengaturan database diperiksa pada [dokumentasi PostgreSQL](https://www.postgresql.org/docs/18/sql-createdatabase.html).
Limitations: Tidak menjalankan tes atau gate sesuai instruksi. Tidak memeriksa seluruh 515 berkas tes untuk menemukan kemungkinan berbagi status file atau singleton lain.
## Dispositions

- F1 (high): accepted. AC11 added; T10 and T11 require a local Postgres URL and a loopback Redis host on the parallel path (plan N4, ADR Guards). The serial guard stays, so the CI URL still passes.
- F2 (medium): accepted. AC1 reworded: serial and parallel on one commit report the same count; new infra tests add to the base count (N3).
- F3 (medium): accepted. AC10 added; the wrapper takes a session advisory lock keyed by the test database name (ADR Run lock, plan N5).

Candidate lesson: a test guard that checks only the database name accepts a remote host. Write it with the T10 fix commit (L032).
