# Stock opname — CODE review whole branch r3

- Reviewed commit: `e7cb4d3cb03214224c9c98a6aeaf9808ba2599b4`
- Reviewer: Codex CLI 0.169.0, model `gpt-6-luna`, effort `high`, `codex exec -s read-only`, four delta slices
- Scope: since r2 (`2d4cf4f10`): r2 fixes, merge of origin/main `efd62d643` (PR #399), the user decision (sidebar child, BR26/AC36), be and fe integration, migration test fix

## Slice C1

Verdict: APPROVED  
Summary: **[Certain]** Diff C1 hanya menambah pemeriksaan shared untuk key opname; saya tidak menemukan cacat baru. Pemeriksaan konflik menunjukkan key transfer, cleanup supply, Warehouse sistem, alur `applyWarehouseUpdate`, guard role opname, slug cadangan, dan urutan enum/migrasi tetap utuh.

Findings:
- None

Coverage: `/tmp/stock-opname/code-branch-r3/c1-merge-be-vs-main.diff`; `apps/api/src/modules/application/warehouse/warehouse.service.ts:140–185, 350–390, 435–470, 580–655`; `apps/api/src/test/setup.ts:1–150`; `apps/api/prisma/schema.prisma:145–200`; `packages/shared/src/rbac/permissions.test.ts:360–455`; `packages/shared/src/rbac/warehouse-access.ts:35–70`; `packages/shared/src/rbac/permission-dependencies.ts:180–238`; `packages/shared/src/rbac/permissions.ts:117–121`; `apps/api/src/test/fixtures/system-warehouse.ts:1–22`; `apps/api/prisma/migrations/20261122150000_stock_transfer_enum_values/migration.sql:1–7`; `apps/api/prisma/migrations/20261122160000_stock_opname/migration.sql:1–70`; `docs/modules/warehouse/stock-opname/flow.md:40–70`; module-doc references found by search; backend review rules and checklists.

Limitations: Tidak menjalankan tes atau gate sesuai instruksi. Pemeriksaan di luar diff dibatasi pada risiko tinggi dan titik konflik yang disebutkan; saya tidak membaca seluruh branch atau seluruh migration SQL.

## Slice C2

Verdict: APPROVED  
Summary: [Certain] Delta memakai allocator bersama dengan client transaksi dan periode Jakarta untuk transfer. Tes freeze mencakup send, persetujuan receipt, dan Warehouse yang tidak terkait; saya tidak menemukan temuan baru atau temuan medium/high yang masih terbuka.

Findings:
- none

Coverage: `/tmp/stock-opname/code-branch-r3/c2-be-integration.diff`; `/tmp/stock-opname/code-branch-r3/previous.md`; `apps/api/src/lib/stock-document-number.ts:1–30`; `apps/api/src/modules/application/warehouse/transfer/transfer.service.ts:250–290, 430–570`; `apps/api/src/test/warehouse/stock-opname/transfer-freeze.test.ts:1–121`; `apps/api/src/test/warehouse/transfer/transfer.cross-module.test.ts:1–153`; `packages/shared/src/rbac/warehouse-access.ts:1–110`; `apps/api/src/lib/stock-ledger.ts:54–75, 183–205, 260–300`; `apps/api/src/modules/application/warehouse/transfer/internal/transfer.shared.ts:1–80`; `apps/web/src/features/rbac/role/permission-selection.ts:1–180`; module docs `stock-opname/README.md`, `flow.md`, `ui.md`, `transfer/README.md`; aturan `backend-dev-flow/references/rules.md` dan checklist `backend-code-review`, `backend-security-review`, `backend-database`, `backend-auth`.

Limitations: Saya tidak menjalankan tes atau gate, sesuai instruksi. Saya tidak menjalankan Git dan mengandalkan delta serta riwayat review yang disediakan.

## Slice C3

Verdict: REVISE  
Summary: [Certain] Item Stock Opname berada di bawah Gudang, dan perubahan pada editor mempertahankan perilaku transfer yang ditinjau. AC36 belum terpenuhi: memilih `warehouse:opname:approve` dengan akses `gfg-sby` menampilkan level Kustom, bukan Penuh.

Findings:
- id: F1
  severity: medium
  rule: BR26 / AC36
  path: apps/web/src/features/rbac/permission/permission-scopes.ts:65
  evidence: Scope opname memakai kontrol level umum. Dengan akses `gfg-sby`, memilih `warehouse:opname:approve` menambah `warehouse:opname:read` saja; pilihan itu tidak mencakup `warehouse:opname:write` dan `warehouse:opname:tolerance`. `scopeLevelOf` membandingkan pilihan dengan semua kunci pada level Penuh, sehingga menampilkan Kustom.
  fix: Sesuaikan tampilan level untuk memenuhi AC36 tanpa menambah izin write atau tolerance saat approve dipilih. Pastikan pemilihan level Penuh tetap mengikuti BR26 dan tidak mengubah kunci secara diam-diam.

Coverage: `/tmp/stock-opname/code-branch-r3/c3-fe-vs-main.diff:1–sekitar 350`; `sidebar.config.ts:115–140`; `transfer-access-steps.tsx:1–54`; `permissions-dialog.tsx:1–190`; `permission-scopes.ts:1–70`; `permission-selection.ts:54–100`; `permission-level-control.tsx:1–44`; `warehouse-access.ts:34–59`; `permission-dependencies.ts:87–107`; `stock-opname/README.md:190–238`; `stock-opname/ui.md:182–190`; `transfer/README.md` BR32–BR33 dan AC49–AC50; aturan frontend, frontend-auth, serta `DESIGN.md` DS-O, DS-M, dan DS-W yang relevan; `previous.md`.

Limitations: Tidak menjalankan Git, tes, atau gate sesuai instruksi. Tidak memverifikasi UI saat runtime; temuan berasal dari alur pemilihan izin dan kalkulasi level yang dibaca.

## Slice C4

Verdict: REVISE  
Summary: **[Certain]** Koreksi F1–F5 dari ronde 2 sudah terlihat. Delta menambahkan baris indeks pelajaran yang tidak cocok dengan ID pada dua berkas pelajaran.

Findings:
- id: F1
  severity: medium
  rule: lessons-learned — “Merge two branches”, langkah 3
  path: docs/lessons/README.md:272-273
  evidence: Indeks memberi ID L242 pada pelajaran psql dan L243 pada pelajaran RBAC. Namun, judul berkas terkait menyebut L247 di `docs/lessons/L242-psql-prisma-schema-param.md:1` dan L248 di `docs/lessons/L243-access-from-rbac-registry.md:1`. Berkas CSV `docs/lessons/L248-csv-row-identity-unique-not-null.md:1` juga menyebut L248.
  fix: Selaraskan ID pada nama berkas, judul pelajaran, dan baris indeks. Pastikan tidak ada ID pelajaran yang berulang.

Coverage: `/tmp/stock-opname/code-branch-r3/c4-docs.diff` (seluruh delta); `/tmp/stock-opname/code-branch-r3/previous.md` (seluruh berkas); `.agents/prompt-review.md:1-150, 145-250`; `.agents/skills/feature-plan/SKILL.md:155-177, 176-230`; `.agents/skills/lessons-learned/SKILL.md:1-180`; `docs/conventions/discovery.md:50-72`; `docs/conventions/writing-standard.md:1-150`; `docs/modules/warehouse/stock-opname/README.md:1-28, 145-178, 180-240, 410-440`; `docs/modules/warehouse/stock-opname/ui.md:18-38, 175-200`; `docs/modules/warehouse/stock-opname/api.md:38-51`; `docs/modules/warehouse/stock-opname/flow.md:55-74`; `docs/modules/warehouse/transfer/README.md:300-310, 374-382`; `docs/lessons/README.md:271-278`; entri pelajaran L242–L248 yang diperiksa; `docs/prd/README.md:1-38, 68-82`; `CLAUDE.md:1-25`; `docs/product-context.md:1-100`.

Limitations: Saya tidak menjalankan Git, tes, atau gate sesuai instruksi. Saya tidak menjalankan `lessons.ts check`; pemeriksaan ID berasal dari perbandingan baris indeks dan judul berkas yang dibaca.

## Dispositions

- C3 F1 (medium): accepted as a documentation defect. RBAC AC3 (`docs/modules/rbac/README.md:41`, `:67`) shows "Kustom" for a
  selection that matches no level; selecting `warehouse:opname:approve` alone is such a selection. The tests assert that behavior
  (`apps/web/src/test/rbac/permission-selection.test.ts:318-334`). AC36 is corrected: approve alone shows Kustom; the level Penuh
  selects the four opname keys, never `warehouse:read`. No code change.
- C4 F1 (medium): accepted. The second renumber mapped two titles twice (`L242` → `# L247`, `L243` → `# L248`). Titles fixed;
  each title id now equals its file name id. Lesson L249, guard in `lessons-learned` → Merge two branches, step 3.
