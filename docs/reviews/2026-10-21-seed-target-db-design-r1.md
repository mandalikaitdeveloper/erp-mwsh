# Review — docs/seed-target-db, DESIGN (workflow docs), round 1

Reviewed commit: ce12eb8c
Reviewer CLI: Codex CLI (`codex exec -s read-only`)
Model: gpt-6.1-sol, effort high
Note: the author launched this round without asking the CLI, model, and effort (L020).

## Reviewer reply

Verdict: REVISE
Summary: [Certain] Review `ce12eb8c` menemukan empat temuan medium. Pembaruan perintah seed belum lengkap; beberapa instruksi aktif juga masih gagal pada monorepo dan Prisma 7.

Findings:

- id: F1
  severity: medium
  rule: "-"
  path: apps/api/prisma/seed-data/README.md:57
  evidence: "`bun run db:seed` masih tanpa SEED_TARGET_DB. Perintah serupa terdapat di apps/api/docs/application/outlet/README.md:274. Seed RBAC juga terlewat di .agents/skills/backend-auth/SKILL.md:47 dan .agents/skills/backend-auth/references/rbac.md:66. apps/api/package.json memetakan alias tersebut ke skrip yang memanggil assertSeedTarget. Tanpa variabel target, semuanya ditolak."
  fix: Tambahkan SEED_TARGET_DB pada seluruh contoh tersebut. Cantumkan persyaratan yang sama pada katalog skrip di .agents/skills/backend-dev-flow/references/bootstrap.md:89.

- id: F2
  severity: medium
  rule: "-"
  path: apps/api/README.md:73
  evidence: "Quick Start berhenti di root checkout setelah `cd api-erp` pada baris 56. Root package.json tidak memiliki skrip seed atau worker:dev. Root juga tidak memiliki .env.example untuk langkah baris 61. Penambahan SEED_TARGET_DB belum membuat perintah seed dapat dijalankan. Masalah direktori sudah ada sebelum diff."
  fix: Selaraskan Quick Start dengan AGENTS.md. Gunakan path apps/api untuk berkas lingkungan, direktori Prisma, dan skrip API.

- id: F3
  severity: medium
  rule: D06
  path: apps/api/README.md:72
  evidence: "Urutan masih `bunx prisma db push`, lalu seed, tanpa prisma generate. Setelah direktori diperbaiki, client lama tetap dapat menghasilkan kegagalan parent_id yang disebutkan dalam konteks. Prisma 7 tidak menghasilkan client otomatis melalui db push. Kelalaian ini sudah ada sebelum diff. [Panduan Prisma 7](https://www.prisma.io/docs/guides/upgrade-prisma-orm/v7#removed-cli-flags)."
  fix: Gunakan migrate deploy, lalu prisma generate, sebelum seed. Samakan urutan dengan AGENTS.md.

- id: F4
  severity: medium
  rule: "-"
  path: .agents/skills/backend-database/references/offline-troubleshooting.md:46
  evidence: "Instruksi reset test memakai `prisma migrate reset --force --skip-seed`. Prisma 7 tidak menerima opsi --skip-seed untuk migrate reset; reset juga tidak menjalankan seed otomatis. Perintah lama ini masih berada dalam referensi aktif yang diubah. [Referensi Prisma 7](https://www.prisma.io/docs/orm/v7/reference/prisma-cli-reference#migrate-reset)."
  fix: Hapus --skip-seed. Pertahankan pemeriksaan target test dan persetujuan reset.

Coverage: AGENTS.md, CLAUDE.md, docs/product-context.md; seluruh diff lima file beserta konteks perubahan; seed-guard.ts; seed.ts baris 1–60; skrip seed mandiri; package.json root/API; prisma.config.ts. Penelusuran docs dan skills aktif mencakup alias seed serta referensi terkait. Teks tambahan diperiksa terhadap ASD-STE100; tidak ditemukan pelanggaran baru. Records historis dikecualikan.

Limitations: Review statis; tanpa perubahan berkas, tes, gates, atau eksekusi seed/reset. Identitas commit mengikuti diff yang diberikan; Git tidak dijalankan. RTK.md tidak tersedia.
## Dispositions

- F1 — accepted. Fixed: `apps/api/prisma/seed-data/README.md`, `apps/api/docs/application/outlet/README.md`
  (the RBAC re-seed now names `db:seed:rbac`), `backend-auth` SKILL.md and `references/rbac.md`, and the
  script row in `backend-dev-flow/references/bootstrap.md`. `db:seed:charge-categories` stays as is:
  `prisma/seed-charge-categories.ts` does not call `assertSeedTarget`.
- F2 — deferred by the user (scope: F1 only). The stale `apps/api/README.md` Quick Start predates this diff.
- F3 — deferred by the user. Same Quick Start section as F2.
- F4 — deferred by the user. `--skip-seed` predates this diff.

## Added in the same fix commit

- `.agents/prompt-review.md` rule 9 and `start-feature` step 0 routing: ask the reviewer CLI, model, and
  effort before launch. Lesson L020.
