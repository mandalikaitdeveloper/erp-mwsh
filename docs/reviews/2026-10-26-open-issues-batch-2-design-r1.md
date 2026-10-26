# DESIGN review r1 — open issues batch 2 Part B (#110, #111)

Reviewer: Codex CLI `gpt-6-luna`, effort medium, `codex exec -s read-only`. Author: Claude Code (claude-opus-5-5). Reviewed commit: `11f281eb`. Target: `docs/modules/purchase/`, `docs/modules/rbac/`.

## Reviewer reply

Verdict: REVISE  
Summary: [Certain] Desain perlu diperjelas pada race otorisasi, dependency RBAC, dan kontrak PO. Tidak ada test atau gate yang dijalankan.

Findings:
- id: F1
  severity: medium
  rule: D14
  path: docs/modules/purchase/README.md:104
  evidence: Skenario: approval membaca Role akun, lalu akun dipindah ke Role lain sebelum transaksi commit. Role change mengunci baris Account di `role-assignment.ts:72-83`; desain hanya menyebut lock PO, jadi transaksi approval masih dapat memakai Role lama.
  fix: Kunci baris Account yang dipakai untuk otorisasi dalam urutan lock tetap, lalu tetapkan perilaku saat Role berubah bersamaan dengan keputusan.

- id: F2
  severity: medium
  rule: -
  path: docs/modules/rbac/README.md:55
  evidence: BR3 mewajibkan scope `read` untuk setiap key non-read. Scope `system-management` (`permission-scopes.ts:55`) berisi `system:role:manage`, tetapi registry tidak memiliki `system:read` (`permissions.ts:3-8`). Prasyarat wajib tidak tersedia.
  fix: Tentukan aturan untuk scope tanpa key `read`; sebutkan apakah prasyarat diabaikan atau ditetapkan eksplisit.

- id: F3
  severity: medium
  rule: -
  path: docs/modules/rbac/README.md:53
  evidence: “Similar daily actions” tidak menetapkan level secara konsisten untuk semua key registry. Contoh `forecast:rm:workorder-write` dan `master:exchange_rate:refresh` dapat masuk Kelola atau Penuh; AC7 hanya menguji setiap key mendapat satu level.
  fix: Tetapkan pemetaan level yang deterministik untuk setiap key registry, lalu uji pemetaan lengkap.

- id: F4
  severity: low
  rule: H06
  path: docs/modules/purchase/api.md:10-12
  evidence: Baris 10 menambahkan field response, tetapi baris 12 menyatakan tidak ada perubahan schema. Kontrak memakai satu `ResponsePurchaseOrderSchema` untuk detail dan list (`po.schema.ts:512-540`); cakupan field list versus detail belum ditetapkan.
  fix: Nyatakan perubahan pada shared response schema, jelaskan apakah field opsional dan hanya dikirim pada detail, serta bedakan dari perubahan Prisma.

- id: F5
  severity: low
  rule: -
  path: docs/modules/purchase/api.md:5-10
  evidence: Tabel endpoint tidak mencatat success status code, yang diwajibkan checklist `module-documentation`.
  fix: Tambahkan status sukses tiap endpoint.

- id: F6
  severity: low
  rule: -
  path: docs/modules/purchase/README.md:26-27
  evidence: Klaim `PurchaseOrder.created_by` menunjuk `schema.prisma:1127`, tetapi field berada di `schema.prisma:1160`.
  fix: Perbarui referensi baris ke `schema.prisma:1160`.

Coverage: AGENTS.md, CLAUDE.md, product context, kedua folder modul, rule catalogs backend/frontend, DESIGN.md, testing policy, checklist dokumentasi, dan kode yang diminta. Verifikasi mencakup D09, D14, H06, SoD/system bypass, BR1, dependency cycle criterion, delegation, “Salin dari Jabatan”, dan source references.

Limitations: Tidak menjalankan tests atau gates sesuai instruksi. Tidak mengubah, membuat, atau menghapus file.

## Dispositions

- F1 (medium, D14): accepted. BR5 and the D14 row now set the lock order: PO `FOR UPDATE` → approver and submitter account rows `FOR SHARE` (id order) → their Position rows `FOR SHARE` (id order) → Division rows read. This conflicts with the Role change (`FOR UPDATE` on accounts) and the rank reorder (Position updates). BR7 covers a Division move. AB3 now requires a held-lock race test (L036).
- F2 (medium): accepted. BR3 reads prerequisites from one explicit dependency map; a scope without a "Lihat" key (for example `system`) adds no read prerequisite. AC7 tests it.
- F3 (medium): accepted. BR1 now stores the level of every registry key as data in `permission-levels.ts`, with a default by the last segment and a reason for each override; AC7 checks that every key appears once.
- F4 (low, H06): accepted. `api.md` states the additive optional `viewer_can_decide` on the shared `ResponsePurchaseOrderSchema`, set only by the detail endpoint; no Prisma change.
- F5 (low): accepted. `api.md` lists the success status per endpoint.
- F6 (low): accepted. The `created_by` reference is `schema.prisma:1160`.
