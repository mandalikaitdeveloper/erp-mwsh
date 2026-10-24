# PLAN review r2 — open issues batch (branch bugfix/open-issues-batch)

Reviewer: Codex CLI `gpt-6-luna`, effort medium, `codex exec -s read-only`. Builder: Claude Code (claude-opus-5-5). Reviewed commit: `824774ca` (round 1: `1ed751c2`).

Verdict: REVISE  
Summary: F1 tertutup. F2 masih terbuka: bukti hanya mencakup raw INSERT, belum membuktikan semua default Prisma aman terhadap zona sesi. T7 dan T4 juga belum punya jalur verifikasi lengkap.

Findings:
- id: F1
  severity: medium
  rule: R010 (new)
  path: docs/plans/2026-10-24-open-issues-batch.md:65,104
  evidence: T7 menjanjikan penambahan R010, tetapi hanya mencantumkan `check-conventions.ts` dan tes. Checker mengambil daftar aturan dari `apps/api/scripts/conventions/index.ts:1-12`, yang mendaftarkan R001–R009. Ownership BE juga tidak mencakup direktori `scripts/conventions`.
  fix: Cantumkan file aturan baru dan `apps/api/scripts/conventions/index.ts` di T7, lalu tambahkan keduanya ke ownership BE.

- id: F2
  severity: medium
  rule: T03, T04
  path: docs/plans/2026-10-24-open-issues-batch.md:79-82
  evidence: N3 menyimpulkan semua penulisan aplikasi bebas dari zona sesi setelah T6–T7. Namun `user.service.ts:142-149` membuat Account tanpa `created_at`; `schema.prisma:196` menetapkan `@default(now())`. Bukti scan raw INSERT tidak mencakup default yang dipakai Prisma.
  fix: Verifikasi default Prisma pada zona sesi non-UTC dan cakup perbaikannya, atau pertahankan verifikasi zona produksi sebagai syarat sebelum menutup #147.

- id: F3
  severity: medium
  rule: T07, D14
  path: docs/plans/2026-10-24-open-issues-batch.md:62
  evidence: T4 meminta menahan `RBAC_GRANT`, mengubah Role target, lalu melepas lock. `changeRole` juga mengambil lock tersebut (`user.service.ts:198-205`), jadi perubahan Role melalui jalur produksi akan menunggu lock dan tidak dapat commit sebelum dilepas. Mutasi langsung lewat Prisma akan melewati jalur lock yang sedang diuji.
  fix: Rancang barrier yang membiarkan pemeriksaan awal selesai, jalankan `changeRole` sampai commit, lalu lanjutkan operasi target dan verifikasi 403 serta Account tetap utuh.

Coverage: AGENTS.md, CLAUDE.md, `docs/product-context.md`, seluruh plan pada `824774ca`, review r1 dan disposition F1/F2, lima issue, seluruh file shared yang diminta, user service, RBAC lock dan tes lock-wait, dua tes forecast, conventions checker dan registry, backend rules, testing policy, serta sampel writer SQL. Pemeriksaan scan menemukan inventory 61 baris di 18 file konsisten dengan N5; tidak menemukan `CURRENT_TIMESTAMP` atau `LOCALTIMESTAMP` di sumber aplikasi produksi.

Limitations: Tidak menjalankan tes atau gate sesuai instruksi. Tidak memverifikasi timezone database produksi.

## Dispositions

- F1: accepted. T7 lists `scripts/conventions/r010-raw-sql-utc-now.ts` and `scripts/conventions/index.ts`; the be ownership row owns `apps/api/scripts/conventions/`. Fixed in f9a2849d.
- F2: rejected with evidence. Prisma fills `@default(now())` in the client, not in SQL. Probe 2026-10-24 on `flamboyan_test` (session `Asia/Jakarta`, transaction rolled back): `issuanceChannel.create` without `created_at` stored `2026-10-24 04:48:45.568`, the UTC time (`04:48:45.333Z` before the call). Evidence added to N3.
- F3: accepted as a clarification. The holder transaction takes `RBAC_GRANT` and writes `role_id`, the same lock and write as `changeRole`; the operation pre-check runs before the holder commits. Step order in N2. Fixed in f9a2849d.
