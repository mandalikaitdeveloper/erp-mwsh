# CODE review be r2 — erp-sso-provider

- Reviewed commit: 96244f04 (delta 0d84d8c8..96244f04), 3 slices
- Reviewer: Codex CLI 0.169.0, model gpt-6-luna, effort medium, `codex exec -s read-only`, new session per slice

## Slice r2a

Verdict: REVISE  
Summary: [Certain] Temuan high: login membuat refresh token tanpa mengambil lock akun. Login yang lolos pemeriksaan sebelum suspend dapat membuat sesi baru setelah suspend mencabut token yang ada.

Findings:
- id: r2a-F1
  severity: high
  rule: D14
  path: apps/api/src/modules/auth/auth.service.ts:119
  evidence: Skenario: login membaca akun berstatus `ACTIVE`, lalu suspend mengambil lock akun, mengubah status, dan mencabut token. Setelah transaksi suspend selesai, login menjalankan `prisma.refreshToken.create` tanpa lock, lalu menerbitkan access dan refresh token untuk akun yang sudah suspended. Ini melewati serialisasi sesi yang ditambahkan dalam delta.
  fix: Buat refresh token login dalam transaksi yang mengambil `lockAccountSessions` terlebih dahulu. Baca ulang status akun di dalam transaksi sebelum membuat token; tolak login jika akun tidak lagi `ACTIVE`.

Coverage: [Certain] Membaca diff r2a, file layanan auth, user, RBAC account, SSO, dan worker logout, serta disposisi r1 dan SOP D14/S21. Memeriksa lock order yang tampak pada jalur perubahan, enqueue setelah commit, allowlist host, pinning alamat, `servername`, dan retry respons 4xx.


## Slice r2b

Verdict: APPROVED  
Summary: **[Certain]** Semua temuan r1 yang disentuh slice ini sudah diperbaiki. Saya tidak menemukan temuan high atau medium baru pada delta.

Findings:
- Tidak ada.

Coverage: **[Certain]** Membaca diff tersimpan, file yang berubah, disposisi r1, dan keputusan SOP D14 serta S21. Memeriksa lock akun dan urutan lock, batas transaksi dan enqueue, penanganan replay dan 4xx, chunk enqueue, allowlist host, pinning koneksi, TLS `servername`, serta uji transport HTTP nyata yang terlihat pada file uji.


## Slice r2c

Verdict: APPROVED  
Summary: [Certain] Tidak ada temuan high atau medium pada delta r2c. Tes baru mencakup temuan yang diterima dan tidak menunjukkan pelanggaran lock order atau kelemahan TLS yang terlihat.

Findings:
- Tidak ada.

Coverage: [Certain] Membaca keenam file delta dan memeriksa tes untuk account lock, fail closed saat penyimpanan kode gagal, retry 4xx, batas 100 aplikasi, allowlist host dan transport pinned, scanner revocation, serta chunk enqueue. Memeriksa skenario race dan bahwa tes memeriksa hasil serta efek database, bukan hanya pemanggilan unit. Tidak menjalankan tes atau Git.


## Dispositions

- r2a-F1 (high, outside delta, same class as b6-F1): accepted under the user decision of r1 (fix the auth races in this branch). `login` creates the refresh token without the account lock and without a status re-read, so a suspend between the password check and the insert leaves a session for a suspended account. Fix: create the login refresh token in one transaction that takes `lockAccountSessions` first and re-reads the account status; held-lock race test.

Verdict r2: REVISE (1 high open).

## Additional findings (worker-run review, out of process)

The be worker ran its own Codex review in parallel (outputs in `/tmp/erp-sso-provider/r2/`). That is
outside the flow: only the orchestrator launches reviewers, and the builder never reviews its own
code. The orchestrator checked each finding against the code and records them here:

- W-F1 (medium, BR4, AB2, D14): accepted. A replay that reads the code-use marker before the first
  exchange inserts its `SsoSession` ends nothing, and the first exchange then issues its token. Fix:
  the replay path takes the account lock (account id in the marker) before it ends the session.
- W-F2 (medium, S21): accepted. NAT64 prefixes (`64:ff9b::/96`, `64:ff9b:1::/48`) embed an IPv4
  address that the check does not decode (`64:ff9b::a9fe:a9fe` reaches the metadata address). Fix:
  decode the embedded IPv4 and apply the IPv4 rules.
- W-F3 (low, T06): accepted. The call-site scanner treats a `data` object with a spread as a
  possible revocation write.
- W-F4 (low): accepted. The security evidence still claims `listApps` has no cap and `Promise.all`
  enqueue; fix the stale lines.
