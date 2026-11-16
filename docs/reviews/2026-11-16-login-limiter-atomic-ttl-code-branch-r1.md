# CODE review r1 — login limiter atomic TTL (Bug tier, #340)

- Reviewed commit: `30eecde75f4fb58c462ab641844ebb6f604dc38b` (`bugfix/login-limiter-atomic-ttl`), diff `5ac20974f..30eecde75`
- Reviewer: AGY CLI 1.5.8, model `gemini-3.8-flash-high`, effort `high`, `--mode plan --sandbox`, read-only
- Builder: Claude Code (`claude:sonnet` executor; `claude-opus-5-5` plan mini, bug report, security review)

## Reviewer reply

```text
Verdict: APPROVED
Summary: Commit `30eecde75` memperbaiki issue #340 secara tepat pada akar masalah dengan menggantikan operasi terpisah `INCR` dan `EXPIRE` menjadi operasi atomic via `countWithinWindow` (Lua script) di `assertLoginRateLimit`. **[Certain]** Perubahan ini sepenuhnya mempertahankan batasan limit (10 pair, 30 IP), window 900 s, pesan error 429, urutan pengecekan, serta reset counter saat login berhasil tanpa memperkenalkan regresi logika maupun celah keamanan. Suite test baru mereproduksi gejala awal dengan tepat (4 fail menjadi 5 pass) dan terisolasi secara bersih tanpa ketergantungan state eksternal.

Findings:
None.

Coverage:
- Files and sections checked:
  - [AGENTS.md](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/auth-hardening/AGENTS.md#L1-L150): Monorepo context, communication rules, ASD-STE100 writing standard, coding guidelines, monorepo stack, dan workflow.
  - [docs/plans/2026-11-16-login-limiter-atomic-ttl.md](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/auth-hardening/docs/plans/2026-11-16-login-limiter-atomic-ttl.md#L1-L62): Brief, Design (symptom, trigger, expected result, root cause, failing test repro), Tasks, Execution Context, Ledger, dan Record (symptom, root cause, fix, test, verification, Security).
  - [/tmp/login-limiter/review-30eecde75.diff](file:///tmp/login-limiter/review-30eecde75.diff#L1-L262): Diff penuh commit 30eecde75 terhadap base 5ac20974f.
  - [apps/api/src/modules/auth/auth.service.ts](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/auth-hardening/apps/api/src/modules/auth/auth.service.ts#L1-L346): Fungsi `assertLoginRateLimit`, `login()`, `attemptKey`, `loginAttemptKey`, `loginIpAttemptKey`, reset attempt counter pada login sukses, serta alur `refresh`, `logout`, dan `me`.
  - [apps/api/src/test/auth/auth.login-limiter.test.ts](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/auth-hardening/apps/api/src/test/auth/auth.login-limiter.test.ts#L1-L85): Kelima skenario pengujian batas rate limit & TTL (fresh attempt, existing pair key tanpa TTL, existing IP key tanpa TTL, counter over limit tanpa TTL, mock EXPIRE failure), isolasi key berbasis sequence unik per test, dan scoped cleanup di `afterEach`.
  - [docs/reviews/2026-11-16-login-limiter-atomic-ttl-be-security.md](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/auth-hardening/docs/reviews/2026-11-16-login-limiter-atomic-ttl-be-security.md#L1-L75): Laporan review keamanan, cakupan 4 rute auth, tabel business rules, dan abuse-case walk.
  - [apps/api/src/lib/rate-counter.ts](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/auth-hardening/apps/api/src/lib/rate-counter.ts#L1-L21): `COUNT_SCRIPT` Lua atomic logic (`INCR`, evaluasi `TTL < 0`, conditional `EXPIRE`), fungsi `countWithinWindow`.
  - [apps/api/src/test/lib/rate-counter.test.ts](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/auth-hardening/apps/api/src/test/lib/rate-counter.test.ts#L1-L56): Pengujian `countWithinWindow` (concurrency 25 parallel calls, window preservation, pemulihan counter tanpa TTL, expiry).
  - [apps/api/src/modules/auth/auth.route.ts](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/auth-hardening/apps/api/src/modules/auth/auth.route.ts#L1-L25): Keempat endpoint auth (`POST /login`, `POST /refresh`, `POST /logout`, `GET /me`).
  - Rules and policies checked:
    - [.agents/skills/backend-dev-flow/references/rules.md](file:////Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/auth-hardening/.agents/skills/backend-dev-flow/references/rules.md#L1-L197): Aturan G, C, A, E, D, H, S, J, T serta pemetaan checker code R001–R011, BSEC001–BSEC005, dan archunit checks.
    - [.agents/skills/backend-code-review/SKILL.md](file:////Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/auth-hardening/.agents/skills/backend-code-review/SKILL.md#L1-L149): Prosedur review & high-miss checks.
    - [.agents/skills/backend-security-review/SKILL.md](file:////Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/auth-hardening/.agents/skills/backend-security-review/SKILL.md#L1-L150): Checklist 0 hingga 8.
    - [docs/conventions/testing-policy.md](file:////Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/auth-hardening/docs/conventions/testing-policy.md#L1-L117): Kebijakan TDD, batas pengujian, isolasi test, dan larangan mock Prisma.
    - [.agents/skills/backend-dev-flow/references/rules/owasp.md](file:////Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/auth-hardening/.agents/skills/backend-dev-flow/references/rules/owasp.md#L1-L76): Kelas integritas dan mapping OWASP.

- Skenario kelas integritas:
  - Idempotency: Bukan endpoint mutasi data persisten (S11 n/a). Counter bertambah deterministik per percobaan login yang gagal untuk mencegah brute force.
  - Race conditions: Operasi `INCR`, pengecekan `TTL < 0`, dan `EXPIRE` dieksekusi secara atomic via script Lua di Redis. Dua request bersamaan tidak dapat menghasilkan key tanpa TTL, dan race condition antar panggilan konkuren tereliminasi.
  - N+1: Login tetap mengeksekusi tepat 2 operasi Redis O(1) konstan tanpa query di dalam perulangan.

```markdown
### Coverage (owasp.md)
- Idempotency: not found: terverifikasi; rate limiter login adalah counter penangkal brute-force, bukan mutasi stok/keuangan/dokumen ber-idempotency_key (S11 n/a). Percobaan login berulang menaikkan counter secara deterministik.
- Race conditions: not found: terverifikasi; eksekusi script Lua di Redis bersifat atomic sehingga kondisi balapan antara INCR dan EXPIRE tereliminasi, termasuk saat dieksekusi paralel.
- N+1: not found: terverifikasi; interaksi Redis tetap 2 perintah O(1) per request login tanpa loop query.
- A01 Access control / API1 / API5 / API7: not found: 4 rute auth mempertahankan gerbangnya; endpoint /login tetap publik di modules/auth/ (S01 exception). Isolasi tenant n/a (S09).
- A02 Misconfiguration / API8: not found: tidak ada perubahan env, header, atau CORS; window waktu tetap konstan LOGIN_ATTEMPT_WINDOW_SEC (900 s).
- A03 Supply chain: n/a: tidak ada dependensi package yang ditambah atau dimodifikasi.
- A04 Cryptography: n/a: hashing kunci Redis tetap menggunakan SHA-256 untuk kombinasi email dan IP; verifikasi password argon2id tidak berubah.
- A05 Injection: not found: script Lua menggunakan parameter KEYS[1] dan ARGV[1]; KEYS[1] berasal dari digest hex SHA-256 tanpa interpolasi input pengguna.
- A06 Insecure design / API6: not found: perbaikan menghilangkan potensi lockout DoS permanen pada akun/IP yang sah; abuse case tertangani.
- A07 Authentication / API2: not found: batas percobaan (10 pair, 30 IP), window (900 s), urutan pengecekan, pesan error 429, serta reset attemptKey setelah login sukses tetap terjaga (S15).
- A08 Data integrity: n/a: tidak ada modifikasi skema database Postgres maupun perubahan tabel.
- A09 Logging and alerting: not found: tidak ada log yang diubah atau ditambahkan.
- A10 Exceptional conditions: not found: kegagalan Redis pada pemanggilan eval meneruskan error ke errorHandler sebagai 500 tanpa meninggalkan key tanpa TTL karena sifat atomic script Lua.
- API3 Object properties: n/a: skema request dan response DTO tidak dimodifikasi.
- API4 Resource consumption: not found: script Lua tidak memperpanjang TTL jika key telah memiliki TTL positif (fixed window 900 s tidak dapat dieksploitasi untuk memperpanjang lockout).
- API9 Inventory: n/a: tidak ada penambahan atau pengubahan endpoint API.
- API10 Third-party APIs: n/a: tidak ada integrasi pihak ketiga pada alur login ini.
```

Limitations:
- Reviewer independen tidak mengeksekusi shell command maupun suite test secara langsung, sesuai aturan ketat instruksi tugas ("Do not run any shell command; a denied command ends your run with no output. Do not run tests"). Verifikasi dilakukan sepenuhnya melalui audit statis mendalam pada diff, source code, logika script Lua, isolasi test suite, catatan ledger, dan laporan security review `6cb1ab2fb`.
exit=0
```

## Dispositions

No findings. The reply fills the OWASP report block (14 rows). APPROVED closes the CODE gate of `bug-fix` §7.

Candidate lessons: none.
