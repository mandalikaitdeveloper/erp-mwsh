# PLAN review r1 — forecast-buffer

- Reviewed commit: `1a5ce3ef`
- Reviewer: agy 1.4.12, model `gemini-3.8-flash-high`, effort high, `--mode plan` (read-only)
- Author: claude-code:claude-opus-5-5
- Fix commit: `1a1f50f6`

## Reviewer reply

Verdict: REVISE
Summary: **[Certain]** Plan ini memiliki satu celah verifikasi pada task T6 di mana perintah `test:ui` tidak akan mengeksekusi test permission scope berekstensi `.ts`, serta sitasi rule ID yang tidak tepat pada task T4 (T03 seharusnya T02). Di luar temuan tersebut, pembagian kepemilikan file (§6.3), urutan kontrak dan dependensi, skema database, serta mitigasi konkurensi sudah solid.

Findings:
- id: F1
  severity: medium
  rule: FQ01
  path: docs/plans/2026-11-03-forecast-buffer.md:28
  evidence: Kolom Verification task T6 menjalankan `bun run --cwd apps/web test:logic src/test/forecast/settings and bun run --cwd apps/web test:ui src/test/forecast/settings src/test/rbac` dengan klaim `permission scope test passes`. File uji permission scope adalah [permission-scopes.test.ts](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/apps/web/src/test/rbac/permission-scopes.test.ts#L1-L15) (ekstensi `.test.ts`). Berdasarkan [vitest.ui.config.ts](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/apps/web/vitest.ui.config.ts#L7), `test:ui` hanya memproses `**/*.{test,spec}.?(c|m)[jt]sx`. Menjalankan `test:ui` pada `src/test/rbac` akan mengabaikan file `.ts` tersebut sehingga pengujian permission scope tidak dieksekusi. File `.ts` dicakup oleh [vitest.logic.config.ts](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/apps/web/vitest.logic.config.ts#L8) (`'**/*.{test,spec}.?(c|m)[jt]s'`).
  fix: Pindahkan `src/test/rbac` ke target `test:logic`: `bun run --cwd apps/web test:logic src/test/forecast/settings src/test/rbac and bun run --cwd apps/web test:ui src/test/forecast/settings`.

- id: F2
  severity: low
  rule: T02
  path: docs/plans/2026-11-03-forecast-buffer.md:26
  evidence: Task T4 mencantumkan rule ID `T03`. Sesuai katalog [.agents/skills/backend-dev-flow/references/rules.md](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/.agents/skills/backend-dev-flow/references/rules.md#L187), T03 adalah "MUST start a bug fix with a test that fails for the bug" yang khusus untuk pekerjaan bugfix. Task T4 merupakan pembuatan endpoint fitur baru dengan verifikasi route testing 401, 403, dan status code via `app.request()`. Rule yang berlaku untuk route test endpoint adalah T02 (`.agents/skills/backend-dev-flow/references/rules.md#L186`).
  fix: Ganti rule `T03` menjadi `T02` pada kolom Rules task T4.

- id: F3
  severity: low
  rule: -
  path: docs/plans/2026-11-03-forecast-buffer.md:25
  evidence: Berdasarkan [.agents/skills/feature-plan/SKILL.md](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/.agents/skills/feature-plan/SKILL.md#L127) dan L007, seluruh business rule modul harus terpetakan ke kolom Verification. [docs/modules/forecast/buffer/README.md](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/docs/modules/forecast/buffer/README.md#L53) menetapkan BR4: "Create with `is_active = true` follows BR3" (deaktivasi buffer aktif lama saat create aktif baru). Mekanisme ini sudah dijelaskan di Catatan N1, namun kolom Verification task T3 belum menyebutkan pengujian skenario BR4 secara eksplisit di antara daftar test T3 (AC2, AC5, AB2, AB5, BR1, BR5, AC8).
  fix: Tambahkan ekspektasi pengujian BR4 pada teks Verification task T3 (misalnya: `BR4 create aktif menonaktifkan buffer aktif lama dalam satu transaksi`).

Coverage:
- Dokumen modul: [README.md](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/docs/modules/forecast/buffer/README.md), [data.md](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/docs/modules/forecast/buffer/data.md), [flow.md](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/docs/modules/forecast/buffer/flow.md), [api.md](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/docs/modules/forecast/buffer/api.md), dan [ui.md](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/docs/modules/forecast/buffer/ui.md).
- Dokumen plan: [2026-11-03-forecast-buffer.md](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/docs/plans/2026-11-03-forecast-buffer.md) (Tasks T1–T8, Notes N1–N6, Ownership, Execution Context, Ledger).
- Aturan tata kelola: [AGENTS.md](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/AGENTS.md), [docs/ai-development-flow.md](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/docs/ai-development-flow.md) (§6, §7), [.agents/skills/feature-plan/SKILL.md](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/.agents/skills/feature-plan/SKILL.md), [.agents/skills/backend-dev-flow/references/rules.md](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/.agents/skills/backend-dev-flow/references/rules.md), [.agents/skills/frontend-dev-flow/references/rules.md](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/.agents/skills/frontend-dev-flow/references/rules.md), [docs/DESIGN.md](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/docs/DESIGN.md), [docs/lessons/README.md](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/docs/lessons/README.md) (L007).
- Konfigurasi test & skrip package: [apps/web/vitest.logic.config.ts](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/apps/web/vitest.logic.config.ts), [apps/web/vitest.ui.config.ts](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/apps/web/vitest.ui.config.ts), [apps/web/package.json](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/apps/web/package.json), [apps/api/package.json](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/apps/api/package.json), [packages/shared/package.json](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/packages/shared/package.json), [scripts/check-parity.ts](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/scripts/check-parity.ts).
- Verifikasi sitasi file dan baris:
  - [anchor-group.service.ts#L315-L317](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/apps/api/src/modules/application/forecast/rm/anchor-group/anchor-group.service.ts#L315-L317) (`pg_advisory_xact_lock` dan limit cek).
  - [20261021090000_rm_anchor_group_permission/migration.sql](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/apps/api/prisma/migrations/20261021090000_rm_anchor_group_permission/migration.sql) (pola migrasi `roles.permissions`).
  - [candidate-approval-permissions.test.ts#L12-L25](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/apps/api/src/test/migration/candidate-approval-permissions.test.ts#L12-L25) (scratch schema test migrasi).
  - [use.settings.ts#L60-L103](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/apps/web/src/features/forecast/settings/use.settings.ts#L60-L103) (`FORECAST_SETTINGS_SECTION_VALUES`, pagination, search schema).
  - [rm-forecast.route.ts#L57-L60](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/apps/api/src/modules/application/forecast/rm/rm-forecast.route.ts#L57-L60) (urutan mount static route sebelum `/:rm_slug`).
  - [setup.ts#L79-L81](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/apps/api/src/test/setup.ts#L79-L81) (`resetDatabase` cleanup order).
  - [permissions.ts#L88-L97](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/packages/shared/src/rbac/permissions.ts#L88-L97), [permission-dependencies.ts#L72-L79](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/packages/shared/src/rbac/permission-dependencies.ts#L72-L79), [permission-levels.ts#L94-L101](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/packages/shared/src/rbac/permission-levels.ts#L94-L101), dan [permission-scopes.ts#L47-L50](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/apps/web/src/features/rbac/permission/permission-scopes.ts#L47-L50).
  - [settings.bootstrap.engine.ts#L77-L84](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/apps/api/src/modules/application/forecast/settings/settings.bootstrap.engine.ts#L77-L84) (`normalizeForecastGroupName`).

Limitations:
- Tidak menjalankan shell command apa pun (termasuk git, test runner, script konvensi, atau compiler) sesuai instruksi no-shell rule.
- File-file baru yang belum dibuat tidak dapat diverifikasi secara dinamis selain melalui penelaahan statis atas nama file, path, dan keterkaitan konfigurasinya.


## Dispositions

| ID | Severity | Disposition | Evidence / fix |
|---|---|---|---|
| F1 | medium | accepted | `apps/web/vitest.ui.config.ts:7` includes only `*.tsx`; `permission-scopes.test.ts` runs under `test:logic`. T6 now runs `src/test/rbac` with `test:logic` |
| F2 | low | accepted | `backend-dev-flow/references/rules.md`: T03 is the bug-fix rule; T4 cites T02 |
| F3 | low | accepted | T3 Verification names the BR4 test |

Business rules touched: none.
