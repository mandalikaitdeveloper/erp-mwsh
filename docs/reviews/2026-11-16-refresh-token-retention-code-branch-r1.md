# CODE branch review r1 — refresh token retention

- Reviewed commit: `242805a114dcc282915ad5b394eefc80cd2e8eb8` (`feature/refresh-token-retention`), diff `55864d165..242805a11`, three slices
- Reviewer: AGY CLI 1.5.8, model `gemini-3.8-flash-high`, effort `high`, `--mode plan --sandbox`, read-only
- Builder: Claude Code (`claude:sonnet` worker for code; `claude-opus-5-5` orchestrator for docs and records)
- Slices: a = 8 source files; b = 5 test files and the security evidence; c = module docs, module index, PRD, plan. Review records under `docs/reviews/` are metadata and in no slice
- Orchestrator evidence at the reviewed commit: `backend-verify` exit 0 (5701 pass, 0 fail; `check:security` PASS)

## Slice a reply

```text
Verdict: APPROVED
Summary: Implementasi pada slice A memenuhi seluruh persyaratan tugas T6–T8 dan catatan N1–N4 secara tepat tanpa temuan berkategori high maupun medium [Certain]. Layanan pembersihan berkala (`cleanupRefreshTokens`) menjamin integritas sesi aktif, rotasi, deteksi reuse token, dan SSO dengan hanya menghapus rekaman yang melampaui `expires_at + REFRESH_TOKEN_RETENTION_DAYS` [Certain]. Penguncian terdistribusi via Redis SET NX dengan pelepasan berbasis Lua script, penjadwalan BullMQ, penanganan retry, dan validasi env telah mematuhi aturan repositori [Certain].

Findings:
none

Coverage:
- Dokumen Acuan & Standar:
  - [AGENTS.md](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/auth-hardening/AGENTS.md#L1-L150) (lines 1–150: orientasi monorepo, aturan komunikasi, ASD-STE100, stack, ringkasan alur kerja)
  - [README.md](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/auth-hardening/docs/modules/auth/README.md#L1-L230) (lines 1–230: problem & impact, temuan codebase, BR1–BR8, AC1–AC14, AB1–AB3, keputusan SOP D11/J01–J09/C05/A02, klarifikasi sesi 2026-11-16)
  - [data.md](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/auth-hardening/docs/modules/auth/data.md#L1-L54) (lines 1–54: model `RefreshToken`, strategi hard delete D11, integritas kolom `replaced_by_id` dan `SsoSession.erp_family_id`)
  - [flow.md](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/auth-hardening/docs/modules/auth/flow.md#L1-L66) (lines 1–66: siklus status baris token, diagram sekuens pembersihan, tabel background job)
  - [2026-11-16-refresh-token-retention.md](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/auth-hardening/docs/plans/2026-11-16-refresh-token-retention.md#L1-L126) (lines 1–126: change brief, tugas T1–T13, catatan N1–N6, Execution Context, Ledger)
  - [2026-11-16-refresh-token-retention-code-be-r1.md](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/auth-hardening/docs/reviews/2026-11-16-refresh-token-retention-code-be-r1.md#L1-L167) (lines 1–167: riwayat review r1 track BE)
  - [review-242805a11-a.diff](file:///tmp/refresh-token-retention/review-242805a11-a.diff#L1-L208) (lines 1–208: diff penuh slice A commit `242805a11` terhadap base `55864d165`)
- Berkas Sumber Slice A (dibaca penuh per file):
  - [apps/api/.env.example](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/auth-hardening/apps/api/.env.example#L1-L119) (lines 1–119: template konfigurasi `REFRESH_TOKEN_RETENTION_DAYS=30` pada baris 36–37)
  - [apps/api/src/config/env.ts](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/auth-hardening/apps/api/src/config/env.ts#L1-L155) (lines 1–155: custom validator `positiveInt`, validasi `REFRESH_TOKEN_RETENTION_DAYS`, ekspor `env`)
  - [apps/api/src/config/queue.ts](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/auth-hardening/apps/api/src/config/queue.ts#L1-L37) (lines 1–37: konstanta queue `QUEUES.REFRESH_TOKEN_CLEANUP`)
  - [apps/api/src/worker.ts](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/auth-hardening/apps/api/src/worker.ts#L1-L135) (lines 1–135: registrasi worker, `attachWorkerLogging`, `bootstrapRefreshTokenCleanup`, shutdown handler)
  - [apps/api/src/modules/auth/auth.service.ts](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/auth-hardening/apps/api/src/modules/auth/auth.service.ts#L1-L346) (lines 1–346: pembaruan komentar kebijakan retensi pada fungsi `logout` baris 308–309)
  - [apps/api/src/modules/auth/cleanup/cleanup.service.ts](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/auth-hardening/apps/api/src/modules/auth/cleanup/cleanup.service.ts#L1-L32) (lines 1–32: fungsi `cleanupRefreshTokens`, kalkulasi cutoff tunggal, batch loop 1.000 baris, double guard `expires_at < cutoff`)
  - [apps/api/src/modules/auth/cleanup/cleanup.queue.ts](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/auth-hardening/apps/api/src/modules/auth/cleanup/cleanup.queue.ts#L1-L43) (lines 1–43: singleton lazy queue `getRefreshTokenCleanupQueue`, cron `0 4 * * *` Asia/Jakarta, acquire/release Redis lock via Lua script)
  - [apps/api/src/modules/auth/cleanup/cleanup.worker.ts](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/auth-hardening/apps/api/src/modules/auth/cleanup/cleanup.worker.ts#L1-L38) (lines 1–38: validasi payload `z.strictObject({})`, lock handling pada blok `finally`, logger worker, konfigurasi concurrency 1)
- Pola Referensi & Aturan:
  - [purge.queue.ts](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/auth-hardening/apps/api/src/modules/application/inventory/fg/stock/reject/purge/purge.queue.ts#L1-L43) (pola perbandingan distributed lock Redis)
  - [rules.md](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/auth-hardening/.agents/skills/backend-dev-flow/references/rules.md#L1-L197) (katalog aturan G, C, A, E, D, H, S, J, T)
  - [owasp.md](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/auth-hardening/.agents/skills/backend-dev-flow/references/rules/owasp.md#L1-L76)

### Skenario Kelas Integritas
- **Idempotency**:
  - *Skenario*: BullMQ mengalami network timeout saat mencatat acknowledgement selesai, sehingga job di-retry atau dijalankan ulang dengan cutoff waktu yang sama.
  - *Verifikasi*: `cleanupRefreshTokens` menjalankan `findMany({ where: { expires_at: { lt: cutoff } } })`. Pada eksekusi kedua, baris yang memenuhi syarat sudah terhapus (`rows.length === 0`), loop langsung berhenti, dan menghasilkan `{ deleted: 0, batches: 0 }`. Tidak ada mutasi lanjutan, duplikasi proses, atau error (J03).
- **Race conditions**:
  - *Skenario 1 (Worker vs Worker)*: Dua kontainer worker memicu cron job pada detik yang sama di jam 04:00 WIB.
  - *Verifikasi*: Keduanya memanggil `acquireRefreshTokenCleanupLock(token)` (`SET refresh-token:cleanup:lock <token> EX 900 NX`). Hanya instance pertama yang berhasil mengambil lock; instance kedua menerima `false`, menetapkan `skipped: true`, menghapus 0 baris, dan selesai tanpa merusak token milik worker pertama (BR5, AC10, AB3). Pelepasan lock menggunakan Lua script atomik sehingga tidak terjadi pelepasan lock milik instance lain saat timeout terjadi.
  - *Skenario 2 (Worker vs Alur Login / Refresh / Logout / SSO)*: Pengguna aktif melakukan autentikasi bersamaan dengan berjalannya proses batch delete.
  - *Verifikasi*: Login dan rotasi membuat token dengan masa berlaku `expires_at = now + REFRESH_TOKEN_TTL_SEC` (30 hari di masa depan), jauh di atas `cutoff = now - 30 days`. Deteksi reuse token (`auth.service.ts:174-202`) membaca token rotasi yang belum expired (`expires_at > now`). Baris token aktif dan terotasi tidak akan pernah masuk dalam seleksi `expires_at < cutoff`. Selain itu, query `deleteMany` mengulang filter `{ expires_at: { lt: cutoff } }`, mencegah TOCTOU deletion pada baris yang mengalami mutasi konkuren.
- **N+1**:
  - *Skenario*: Database memiliki 20.000 baris refresh token kedaluwarsa yang melampaui masa retensi.
  - *Verifikasi*: Pembersihan dieksekusi per batch maksimal 1.000 ID (`REFRESH_TOKEN_CLEANUP_BATCH`). Tiap iterasi hanya menjalankan 1 query `findMany` (hanya mengambil field `id`) dan 1 query `deleteMany` dengan klausa `id: { in: ids }` (total 2 query per batch, bounded O(N / 1000)). Tidak ada query di dalam per-row loop (D09, C05).

### Coverage (owasp.md)
- Idempotency: not found: operasi penghapusan bersifat idempoten; eksekusi ulang pada cutoff yang sama menghapus 0 baris tanpa efek samping (J03).
- Race conditions: not found: konkurensi antar-worker dikontrol oleh Redis SET NX dengan lock TTL 900 detik dan pelepasan atomik via Lua script; operasi database menerapkan double guard `expires_at < cutoff` pada `deleteMany`.
- N+1: not found: batching dibatasi maksimal 1.000 baris per batch via `findMany` dan `deleteMany` dengan `id: { in: ids }`; tidak ada query per-baris (D09, C05).
- A01 Access control / API1 / API5 / API7: not found: tidak ada endpoint HTTP atau route baru yang ditambahkan; job berjalan internal dalam proses worker; tenant isolation: n/a (S09).
- A02 Misconfiguration / API8: not found: konfigurasi `REFRESH_TOKEN_RETENTION_DAYS` divalidasi via `positiveInt({ default: 30 })` di `env.ts`; nilai non-integer atau < 1 menggagalkan startup aplikasi.
- A03 Supply chain: n/a: tidak ada penambahan atau perubahan package dependency baru (`package.json` dan `bun.lock` tidak disentuh).
- A04 Cryptography: n/a: tidak ada modifikasi pada cipher, PASETO helper, atau algoritma kriptografi.
- A05 Injection: not found: tidak ada raw SQL (`$queryRawUnsafe` / `$executeRawUnsafe`); seluruh operasi DB menggunakan query builder Prisma; log terstruktur tanpa interpolasi teks input pengguna.
- A06 Insecure design / API6: not found: desain hard-delete 30 hari pasca-expiry mematuhi prinsip minimalisasi data UU 27/2022 Pasal 9(h) dan RFC 9700; skenario reuse detection dan replay attack tetap aman.
- A07 Authentication / API2: not found: alur login, refresh rotation, deteksi reuse token, dan logout tetap identik; token aktif dan terotasi dalam window expiry dipertahankan penuh (BR2, BR8).
- A08 Data integrity: not found: tabel `refresh_tokens` tidak memiliki relasi foreign key dependen (`replaced_by_id` dan `SsoSession.erp_family_id` adalah kolom string biasa); worker log mencatat statistik eksekusi tanpa mencemari activity log (BR7).
- A09 Logging and alerting: not found: worker mencatat hasil `{ deleted, batches, skipped }` via `logger.info` tanpa membocorkan kredensial, token, IP, atau user agent (S03, S26).
- A10 Exceptional conditions: not found: error pada penghapusan database melepaskan Redis lock di blok `finally` sebelum rethrow, memungkinkan retry otomatis BullMQ dengan exponential backoff (J05).
- API3 Object properties: n/a: tidak ada schema request/response wire baru.
- API4 Resource consumption: not found: konsumsi memori dan beban DB dibatasi oleh `REFRESH_TOKEN_CLEANUP_BATCH = 1000`, concurrency worker = 1, dan pemanfaatan index `@@index([expires_at])`.
- API9 Inventory: n/a: tidak ada endpoint baru yang dipublikasikan.
- API10 Third-party APIs: n/a: tidak memanggil API pihak ketiga.

Limitations:
- Review dilakukan secara statis dengan membaca file kode sumber menggunakan absolute path tanpa mengeksekusi shell command apa pun, mematuhi aturan independensi reviewer.
- Pengujian unit/integrasi dinamis dan file pengujian yang berada pada slice B tidak dicakup dalam tinjauan slice A ini.
slice a exit=0
```

## Slice b reply

```text
Verdict: APPROVED
Summary: Seluruh test suite dan bukti security review pada slice B memenuhi aturan bisnis (BR1–BR8), kriteria penerimaan (AC1–AC14), dan kasus penyalahgunaan (AB1–AB3) secara lengkap serta terisolasi tanpa kebocoran state [Certain]. Uji coba memvalidasi kondisi batas, penanganan error, advisory lock Redis, dan pencegahan token replay pada instance PostgreSQL dan Redis nyata [Certain]. Berkas bukti keamanan memuat lima baris wajib (Scope, Findings, Remediation, Re-review, Status) dengan disposisi valid untuk setiap temuan [Certain].

Findings: none

Coverage:
- [AGENTS.md](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/auth-hardening/AGENTS.md#L1-L150) (lines 1–150: monorepo orientation, communication rules, ASD-STE100 standard, stack, workflow)
- Module documentation:
  - [docs/modules/auth/README.md](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/auth-hardening/docs/modules/auth/README.md#L1-L230) (in full: Problem and impact, Codebase findings, Scope, BR1–BR8, AC1–AC14, AB1–AB3, SOP decisions, Coverage C1–C13, Clarifications, Ready hand-off)
  - [docs/modules/auth/data.md](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/auth-hardening/docs/modules/auth/data.md#L1-L54) (in full: ERD, `RefreshToken` model, delete strategy D11, data rules)
  - [docs/modules/auth/flow.md](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/auth-hardening/docs/modules/auth/flow.md#L1-L66) (in full: status lifecycle, cleanup sequence diagram, jobs table, cross-module boundaries)
- Plan:
  - [docs/plans/2026-11-16-refresh-token-retention.md](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/auth-hardening/docs/plans/2026-11-16-refresh-token-retention.md#L1-L126) (in full: tasks T1–T13, notes N1–N6, ownership table, Execution Context, ledger)
- Testing policy & review checklists:
  - [docs/conventions/testing-policy.md](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/auth-hardening/docs/conventions/testing-policy.md#L1-L117) (in full: backend jobs test scope, abuse cases, serial runner isolation, tautology check, mutation policy)
  - [.agents/skills/backend-dev-flow/references/rules.md](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/auth-hardening/.agents/skills/backend-dev-flow/references/rules.md) (rules D, J, C, S, A, E, H, T, checker codes R001–R011, Q1–Q4, BSEC001–BSEC005)
  - [.agents/skills/backend-code-review/SKILL.md](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/auth-hardening/.agents/skills/backend-code-review/SKILL.md) and [.agents/skills/backend-security-review/SKILL.md](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/auth-hardening/.agents/skills/backend-security-review/SKILL.md)
- Reviewed slice B diff and files (opened in full):
  - [/tmp/refresh-token-retention/review-242805a11-b.diff](file:///tmp/refresh-token-retention/review-242805a11-b.diff#L1-L634) (lines 1–634: complete diff of commit `242805a11` against `55864d165` for slice B)
  - [apps/api/src/test/auth/refresh-token-cleanup.service.test.ts](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/auth-hardening/apps/api/src/test/auth/refresh-token-cleanup.service.test.ts#L1-L148) (lines 1–148: AC1–AC5, AC7, AC12, boundary cutoff, batch limits, dynamic `now` parameter)
  - [apps/api/src/test/auth/refresh-token-retention.env.test.ts](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/auth-hardening/apps/api/src/test/auth/refresh-token-retention.env.test.ts#L1-L42) (lines 1–42: AC7 default 30, AC8 rejection of 0, -5, abc, 1.5 in isolated child Bun processes)
  - [apps/api/src/test/auth/refresh-token-cleanup.queue.test.ts](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/auth-hardening/apps/api/src/test/auth/refresh-token-cleanup.queue.test.ts#L1-L45) (lines 1–45: J05, J07, J09, AC9 idempotent bootstrap, 04:00 WIB cron pattern, exponential backoff)
  - [apps/api/src/test/auth/refresh-token-cleanup.worker.test.ts](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/auth-hardening/apps/api/src/test/auth/refresh-token-cleanup.worker.test.ts#L1-L152) (lines 1–152: AC10, AC11, AC13, AB3, J06 strict payload validation, lock acquisition/release, promise gate concurrency test)
  - [apps/api/src/test/auth/refresh-token-cleanup.route.test.ts](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/auth-hardening/apps/api/src/test/auth/refresh-token-cleanup.route.test.ts#L1-L104) (lines 1–104: AC6, AB1, AB2, BR2, BR8 end-to-end route token replay before/after cleanup, family revocation assertion)
  - [docs/reviews/2026-11-16-refresh-token-retention-be-security.md](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/auth-hardening/docs/reviews/2026-11-16-refresh-token-retention-be-security.md#L1-L107) (lines 1–107: security review status PASS, disposition of findings F1–F3, abuse-case walk, OWASP report block)
- Neighbor source inspected for parity:
  - [apps/api/src/modules/auth/cleanup/cleanup.service.ts](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/auth-hardening/apps/api/src/modules/auth/cleanup/cleanup.service.ts#L1-L32) (lines 1–32)

Limitations:
- Review dilakukan secara statis melalui pembacaan file dengan path absolut tanpa mengeksekusi shell command sesuai batasan tool.
- Verifikasi dinamis runtime (eksekusi live daemon BullMQ, Redis, dan PostgreSQL) diverifikasi melalui analisis statis kode dan mengacu pada hasil verifikasi suite yang dijalankan oleh orchestrator pada commit `242805a11` (5701 pass, 0 fail; `check:security` PASS).
slice b exit=0
```

## Slice c reply

```text
Verdict: APPROVED
Summary: Slice C (module docs and records) for the refresh token retention feature is complete, highly accurate, and consistent across all documentation and records [Certain]. All status transitions from planned to implemented match the verified backend code and tests, all AC test file names exist, all relative links resolve, and the plan ledger strictly conforms to development flow standards [Certain]. One low-severity documentation detail is noted for the flow sequence diagram and jobs table regarding internal worker return fields and options.

Findings:
- id: F1
  severity: low
  rule: "-"
  path: /Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/auth-hardening/docs/modules/auth/flow.md:42
  evidence: In [cleanup.service.ts](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/auth-hardening/apps/api/src/modules/auth/cleanup/cleanup.service.ts#L13) and [cleanup.worker.ts](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/auth-hardening/apps/api/src/modules/auth/cleanup/cleanup.worker.ts#L14-L36), the cleanup service and worker job result return `{ deleted, batches }` and `{ deleted, batches, skipped }`, which is logged via `logger.info`, and the worker configures `lockDuration: 600_000` (600 s BullMQ lock duration). In [flow.md](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/auth-hardening/docs/modules/auth/flow.md#L42-L62), the sequence diagram labels at lines 42 and 50 summarize the response as `deleted 0, skipped` and `deleted n, not skipped (worker log)` omitting the extra `batches` count, and the jobs table at line 62 documents the Redis lock TTL (900 s) without noting the worker's BullMQ `lockDuration` option (600 s).
  fix: In [flow.md](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/auth-hardening/docs/modules/auth/flow.md#L42-L62), optionally update the sequence diagram return labels to include `batches` (e.g. `deleted 0, batches 0, skipped` and `deleted n, batches b, not skipped`) and add a note on the 600 s `lockDuration` worker option alongside the Redis lock TTL in the jobs table for completeness.

Coverage:
- Repository instructions and standards:
  - [AGENTS.md](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/auth-hardening/AGENTS.md#L1-L150) (lines 1–150: project context, communication rules, ASD-STE100 standard, monorepo orientation, tech stack, workflow summary)
  - [docs/ai-development-flow.md](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/auth-hardening/docs/ai-development-flow.md#L1-L150) and §7 (lines 350–450: review requirements, status transitions, single-writer files, ledger columns specification)
  - [.agents/skills/backend-dev-flow/references/rules.md](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/auth-hardening/.agents/skills/backend-dev-flow/references/rules.md#L1-L197) (rules A, E, D, H, S, J, C, G, T, checker codes R001–R011, Q1–Q4, BSEC001–BSEC005)
  - [.agents/skills/backend-code-review/SKILL.md](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/auth-hardening/.agents/skills/backend-code-review/SKILL.md#L1-L149) (review procedures, high-miss table, gate checks)
  - [.agents/skills/backend-security-review/SKILL.md](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/auth-hardening/.agents/skills/backend-security-review/SKILL.md#L1-L150) (security review checklist, authorization, SQL, data integrity, background jobs)
  - [.agents/skills/module-documentation/SKILL.md](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/auth-hardening/.agents/skills/module-documentation/SKILL.md#L1-L161) (rules 1–11, checklist before commit, records requirements)
- Slice C diff:
  - [/tmp/refresh-token-retention/review-242805a11-c.diff](file:///tmp/refresh-token-retention/review-242805a11-c.diff#L1-L527) (lines 1–527: full diff of commit `242805a11` against `55864d165`)
- Slice C files opened in full:
  - [docs/modules/auth/README.md](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/auth-hardening/docs/modules/auth/README.md#L1-L230) (lines 1–230: status header, Problem and impact, Codebase findings, Actors and permissions, Scope, BR1–BR8, AC1–AC14, Abuse cases AB1–AB3, SOP decisions, Coverage C1–C13, Clarifications, Ready hand-off, Open questions)
  - [docs/modules/auth/data.md](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/auth-hardening/docs/modules/auth/data.md#L1-L54) (lines 1–54: ERD, `RefreshToken` model table, normalization, D11 delete strategy, data rules)
  - [docs/modules/auth/flow.md](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/auth-hardening/docs/modules/auth/flow.md#L1-L66) (lines 1–66: status lifecycle state diagram, sequence diagram, Jobs and cross-module calls table)
  - [docs/modules/README.md](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/auth-hardening/docs/modules/README.md#L1-L37) (lines 1–37: auth module row update with link and status)
  - [docs/prd/README.md](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/auth-hardening/docs/prd/README.md#L1-L100) (lines 1–100: Status values table rules for solo mode, Platform area feature row for refresh token retention with status `implemented`)
  - [docs/plans/2026-11-16-refresh-token-retention.md](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/auth-hardening/docs/plans/2026-11-16-refresh-token-retention.md#L1-L126) (lines 1–126: change brief, per-position breakdown, tasks T1–T13, notes N1–N6, ownership table, Execution Context, GitHub tracking, ledger rows up through T10)
- Codebase and test files confirmed to exist:
  - [cleanup.service.ts](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/auth-hardening/apps/api/src/modules/auth/cleanup/cleanup.service.ts#L1-L32) (lines 1–32: `cleanupRefreshTokens`, batching, cutoff calculation)
  - [cleanup.queue.ts](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/auth-hardening/apps/api/src/modules/auth/cleanup/cleanup.queue.ts#L1-L43) (lines 1–43: BullMQ queue setup, repeatable cron schedule, Redis lock acquisition and Lua release)
  - [cleanup.worker.ts](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/auth-hardening/apps/api/src/modules/auth/cleanup/cleanup.worker.ts#L1-L38) (lines 1–38: `processRefreshTokenCleanupJob`, payload schema validation, worker creation with concurrency 1 and lockDuration)
  - [refresh-token-cleanup.service.test.ts](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/auth-hardening/apps/api/src/test/auth/refresh-token-cleanup.service.test.ts#L1-L148) (lines 1–148: verifies AC1–AC5, AC7, AC12)
  - [refresh-token-retention.env.test.ts](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/auth-hardening/apps/api/src/test/auth/refresh-token-retention.env.test.ts#L1-L42) (lines 1–42: verifies AC7, AC8)
  - [refresh-token-cleanup.queue.test.ts](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/auth-hardening/apps/api/src/test/auth/refresh-token-cleanup.queue.test.ts#L1-L45) (lines 1–45: verifies AC9)
  - [refresh-token-cleanup.worker.test.ts](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/auth-hardening/apps/api/src/test/auth/refresh-token-cleanup.worker.test.ts#L1-L152) (lines 1–152: verifies AC10, AC11, AC13, AB3)
  - [refresh-token-cleanup.route.test.ts](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/auth-hardening/apps/api/src/test/auth/refresh-token-cleanup.route.test.ts#L1-L104) (lines 1–104: verifies AC6, AB1, AB2)
  - [auth.service.ts](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/auth-hardening/apps/api/src/modules/auth/auth.service.ts#L295-L325) (lines 308–309: retention policy comment)
  - [env.ts](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/auth-hardening/apps/api/src/config/env.ts#L20-L45) (lines 38–39: `REFRESH_TOKEN_RETENTION_DAYS`)
  - [queue.ts](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/auth-hardening/apps/api/src/config/queue.ts#L1-L37) (line 36: `QUEUES.REFRESH_TOKEN_CLEANUP`)
  - [worker.ts](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/auth-hardening/apps/api/src/worker.ts#L1-L135) (lines 31–32, 102–107: worker creation, `attachWorkerLogging`, and `bootstrapRefreshTokenCleanup`)
  - [.env.example](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/auth-hardening/apps/api/.env.example#L20-L50) (lines 36–37: example retention setting)
- Prior track and phase reviews:
  - [2026-11-16-refresh-token-retention-design-r1.md](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/auth-hardening/docs/reviews/2026-11-16-refresh-token-retention-design-r1.md#L1-L57) (lines 1–57)
  - [2026-11-16-refresh-token-retention-plan-r1.md](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/auth-hardening/docs/reviews/2026-11-16-refresh-token-retention-plan-r1.md#L1-L50) (lines 1–50)
  - [2026-11-16-refresh-token-retention-be-security.md](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/auth-hardening/docs/reviews/2026-11-16-refresh-token-retention-be-security.md#L1-L107) (lines 1–107)
  - [2026-11-16-refresh-token-retention-code-be-r1.md](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/auth-hardening/docs/reviews/2026-11-16-refresh-token-retention-code-be-r1.md#L1-L167) (lines 1–167)

Limitations:
- Review was conducted purely through static file-inspection tools using absolute paths without running shell commands, adhering strictly to the reviewer tool constraint.
- Verification was static: live runtime execution of BullMQ scheduling, Redis distributed lock expiry races, and PostgreSQL deletion statements was not directly re-run during this review slice; verification relied on static source code inspection and previous verified gate runs (commit 242805a11 backend-verify 5,701 pass, 0 fail; check:security PASS).
slice c exit=0
```

## Dispositions

- Slice c F1 (low): accepted as a risk, not fixed in this branch. `flow.md` is incomplete, not wrong: it omits the `batches` result field and the BullMQ `lockDuration` (600 s) worker option. A fix after the approved commit is not a metadata commit, so it would need a delta round and a new gate run (`docs/ai-development-flow.md` §1 principle 8). A low finding starts no round (`review-loop.md` step 6). Offered to the user as a follow-up.

Verdict: APPROVED in all three slices. This closes the O7 CODE branch loop.

Candidate lessons: none.
