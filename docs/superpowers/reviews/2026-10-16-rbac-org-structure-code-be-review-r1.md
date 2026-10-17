# RBAC org structure — code review (BE track) round 1

Reviewed commit: b7d0b30d (diff 769a50a6..b7d0b30d -- apps/api packages/shared)
Reviewer CLI: codex exec -s read-only (codex-cli 0.162.1)
Model: gpt-6-luna, model_reasoning_effort=high
Author: Claude Code (BE worker, claude-opus-5-5)

## Reviewer reply

Verdict: REVISE
Ringkasan: Ada dua temuan medium: seeder dapat memakai data non-sistem sebagai data sistem, dan Position tidak memiliki indeks untuk kolom `name` yang dipakai dalam filter dan urutan.

Findings:
- id: F1
  severity: medium
  path: apps/api/prisma/seed-data/rbac.ts:23-27
  evidence: `findPosition` menerima Position berdasarkan slug atau nama tanpa memeriksa `is_system`. Jika database berisi Position bernama “Super Admin” dengan `is_system: false`, seeder memakainya untuk Role `superadmin` di baris 55–70. `isProtectedRole` hanya mengenali slug `developer` atau Position sistem, sehingga Role itu tidak mendapat proteksi sistem. Spec §5 menetapkan Position sistem harus memiliki `is_system`; test seeder tidak menguji konflik nama ini.
  fix: Tolak konflik slug atau nama bila data yang ditemukan tidak memenuhi sifat sistem yang diwajibkan. Terapkan pemeriksaan setara untuk Division “System”, lalu uji konflik tersebut.
- id: F2
  severity: medium
  path: apps/api/prisma/schema.prisma:155-167
  evidence: `Position.name` tidak memiliki indeks. Service memakai kolom itu untuk pencarian dan urutan di `position.service.ts:29,39-42` serta pencarian filter. Migrasi hanya membuat indeks slug dan rank pada `migration.sql:41-42`. Aturan SOP database mewajibkan indeks untuk kolom baru yang dipakai di `where` atau `orderBy` (`docs/conventions/sop-design-rules.md:12-14`).
  fix: Tambahkan indeks yang sesuai untuk penggunaan nama tersebut di Prisma dan migrasi. Pastikan indeks mendukung pencarian case-insensitive yang dipakai service.

Coverage: AGENTS.md, CLAUDE.md, .claude/CLAUDE.md, alur pengembangan, product context, spec penuh, keputusan D1–D21, Task 1–13, aturan SOP/testing, skill review backend/security/type-safety/RBAC, migrasi, schema, shared contracts, service, route/controller, auth, seeder, snapshot, bukti security, serta test migrasi, delegasi, akses, dan concurrency. Tidak memeriksa `apps/web` sesuai batas scope.

Limitations: Detail plan frontend dan kode frontend tidak diperiksa karena track FE berada di luar scope. Test dan gate tidak dijalankan sesuai instruksi.
## Disposition (receiving-code-review, coordinator)

| Finding | Decision | Evidence and action |
|---|---|---|
| F1 medium — seeder reuses a non-system Position/Division found by slug or name for system Roles | Accepted | Verified `seed-data/rbac.ts:23-27` (`findPosition` ignores `is_system`). Fix dispatch: refuse (throw) when an existing Position matched for Super Admin/Developer is not `is_system`, or the matched Division for `system` is not slug `system`; tests for both conflicts. |
| F2 medium — no index on `positions.name` | Accepted | Verified `position.service.ts:29,40,68` (orderBy, equals-insensitive, contains). SOP database rule. Fix dispatch: new migration `20261016130000_position_name_index` with a btree index on `lower(name)` is not expressible in Prisma (drift), so add `@@index([name])` in Prisma and the matching `CREATE INDEX "positions_name_idx"`; table is small, the index serves orderBy and the rule. |
| Gate — `check:security` BSEC001 ×7 (shared `READ_ANY` constant) | Accepted (coordinator finding) | `scripts/check-security-quality.ts` needs a literal `requirePerm`/`requireAnyPerm` call per route. Fix dispatch: replace `READ_ANY` with `requireAnyPerm(...RBAC_READ_KEYS)` inline on each route (keep the key list in `rbac.shared.ts`). |
