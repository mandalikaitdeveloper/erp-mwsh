# PLAN review r1 — auth-credential-hardening

- Reviewer: Codex CLI 0.172.0, `gpt-6-luna`, effort `high`, read-only
- Reviewed commit: 58420fb99
- Verdict: REVISE

## Reviewer reply

```text
Verdict: REVISE  
Summary: [Certain] Ada tiga celah dalam urutan verifikasi: AC16 menunggu lock yang salah, AC26 hanya menguji login, dan verifikasi D13 tidak mencakup trigger Jabatan. HEAD cocok dengan commit yang ditinjau.

Findings:
- id: F1
  severity: medium
  rule: D14
  path: docs/plans/2026-11-24-auth-credential-hardening.md:156
  evidence: AC16 menyatakan role edit menunggu account lock. Namun N2 di baris 312–314 menetapkan lock exchange sebagai account lock lalu `RBAC_GRANT` shared; `updateRolePermissions` mengambil `RBAC_GRANT` di [role.service.ts:203](/Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/shiner/apps/api/src/modules/application/rbac/role/role.service.ts:203). Skenario AC16 tidak sesuai dengan lock yang benar-benar mengurutkan kedua operasi.
  fix: Ubah AC16 agar role edit menunggu `RBAC_GRANT` yang ditahan exchange, lalu verifikasi kedua urutan commit tersebut.
- id: F2
  severity: medium
  rule: BR4b
  path: docs/plans/2026-11-24-auth-credential-hardening.md:165
  evidence: BR4b mencakup `iat` login dan refresh, tetapi AC26 hanya menguji login. T8 di baris 284 juga memverifikasi AC26 tanpa menyebut kasus refresh. Jika refresh menerbitkan `iat` pada atau sebelum waktu revokasi, access token hasil refresh langsung ditolak.
  fix: Tambahkan kasus AC atau verifikasi eksplisit untuk refresh di bawah account lock, termasuk kondisi waktu yang sama dan `iat` minimal 1 ms setelah revokasi.
- id: F3
  severity: medium
  rule: D13
  path: docs/plans/2026-11-24-auth-credential-hardening.md:169
  evidence: N5 di baris 329–334 mensyaratkan trigger pada `accounts` dan `roles`, tetapi AC30 hanya menguji `accounts.sessions_revoked_at`. Jika `roles.sso_revoked_at` turun dari T2 ke T1, reconciler dapat melewatkan sesi yang dibuat antara T1 dan T2.
  fix: Tambahkan verifikasi migrasi yang memastikan trigger `roles.sso_revoked_at` mempertahankan nilai maksimum, melalui AC tersendiri atau perluasan AC30.

Coverage: Discovery BR1–BR9 dan AC1–AC30; Change brief, Per position, Tasks, Notes N1–N6, Ownership, Execution Context; perubahan bertanggal di `docs/modules/auth/{README,data,flow}.md` dan `docs/modules/sso/{README,data,flow}.md`; ADR 0010; middleware auth/active, revocation dan session lock, RBAC locks, auth service, OIDC token service/controller, SSO session service/queue, worker, queue config, app, API test scripts, tes revocation-call-sites, serta aturan feature-plan dan O4 orchestrator.  
Limitations: Tes dan gate tidak dijalankan sesuai instruksi.```

## Dispositions

| Finding | Severity | Disposition | Change |
|---|---|---|---|
| F1 | medium | Accepted | AC16 rewritten for the `RBAC_GRANT` order, both commit orders; T10 Verification names both |
| F2 | medium | Accepted | AC26 covers login and refresh; T8 Verification names both |
| F3 | medium | Accepted | AC30 covers both triggers and the null case |
