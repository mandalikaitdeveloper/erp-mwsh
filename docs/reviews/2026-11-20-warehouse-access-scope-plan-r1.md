# PLAN review r1 — warehouse access scope

- Reviewed commit: `171b316fd`
- Reviewer: Codex CLI 0.170.0, `gpt-6-luna`, effort `high`, `codex exec -s read-only`
- Author: Claude Code (`claude:fable`)

## Reply

Verdict: REVISE  
Summary: [Certain] Dua gap medium masih terbuka. Dialog RBAC akan memblokir scoped key sah; batas panjang schema belum punya verifikasi khusus.

Findings:
- id: F1
  severity: medium
  rule: -
  path: docs/plans/2026-11-20-warehouse-access-scope.md:56
  evidence: T16 tidak mencantumkan `apps/web/src/features/rbac/role/components/permissions-dialog.tsx` atau tes dialog. Kode saat ini menolak setiap key yang tidak lolos `isValidPermissionKey` sebelum memeriksa akses aktor (`permissions-dialog.tsx:39-42`). Scoped key tetap di luar `PermissionKey` statis menurut ADR 0008. Akibatnya, aktor yang berhak memberi key tetap melihatnya terblokir; ini memutus skenario AC25–AC27.
  fix: Masukkan dialog dan tesnya ke T16. Verifikasi pemberian key oleh system position, pemegang key yang sama, pemegang `warehouse:read`, serta penolakan untuk aktor tanpa hak.
- id: F2
  severity: medium
  rule: -
  path: docs/plans/2026-11-20-warehouse-access-scope.md:44
  evidence: T4 mengubah `RequestRolePermissionSchema` dan `ResponsePermissionItemSchema`, tetapi tidak mencantumkan tes kedua schema atau kasus batas panjang. Schema saat ini membatasi key hingga 100 karakter (`role.schema.ts:12-15`, `permission.schema.ts:3-5`); N1 menyatakan batas dinaikkan agar prefix dan slug 255 karakter muat (`plan:68-73`). Kebijakan tes kontrak Zod meminta uji nilai batas (`docs/conventions/testing-policy.md:18`).
  fix: Tambahkan atau perluas tes schema di T4. Verifikasi key valid sepanjang batas baru diterima dan key yang melewati batas ditolak.

Coverage: AGENTS.md, CLAUDE.md, docs/product-context.md; semua target module docs, ADR, dan plan; aturan backend/frontend; ai-development-flow §§6.2, 6.3, 7; RBAC, warehouse, auth/sidebar, tes terkait, Vitest configs, dan package scripts yang diperlukan.
Limitations: Tes dan gate tidak dijalankan sesuai instruksi. Pemeriksaan dibatasi ke kode yang diperlukan untuk mencocokkan klaim plan.

## Dispositions (author)

- F1: accepted. T16 lists `permissions-dialog.tsx` and `permissions-dialog.test.tsx`, with the four actor cases; note N8. Checked against `permissions-dialog.tsx:39-42`.
- F2: accepted. T4 lists the Role and permission item schema tests with the limit cases.

No README rule changed.
