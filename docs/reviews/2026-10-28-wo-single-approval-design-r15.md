# Design review r15 — wo-single-approval

Reviewed commit: 13f27b69 · Reviewer: codex-cli 0.163.0 · Model: gpt-6-luna · Effort: high · Mode: read-only

Verdict: REVISE  
Summary: [Certain] Tiga temuan medium terbuka: batas panjang scope idempotensi, uji UI BR9, dan kontrol S14 saat auto-publish. Temuan ronde 1–14 yang diterima sudah tertutup; temuan yang ditolak tidak dibuka kembali.

Findings:
- id: F1
  severity: medium
  rule: S11
  path: docs/modules/purchase/wo-single-approval/data.md:12; apps/api/prisma/schema.prisma:1203
  evidence: Format scope yang dirancang memuat UUID PO, aksi, dan UUID actor: 83 karakter untuk `submit`, 84 untuk `approve`. Dokumen merujuk `PurchaseCandidateDraftRequest` sebagai pola; model itu membatasi `idempotency_scope` ke `VarChar(64)`. Ukuran kolom model baru belum ditentukan.
  fix: Tetapkan kolom scope minimal 84 karakter atau simpan hash scope; tambahkan AC yang membuktikan request submit dan approve berhasil tersimpan.
- id: F2
  severity: medium
  rule: FQ02
  path: docs/modules/purchase/wo-single-approval/README.md:94,103-104; docs/modules/purchase/wo-single-approval/ui.md:54
  evidence: BR9 mewajibkan UI menyembunyikan approval controls, inbox, dan langkah “Menunggu persetujuan” saat flag mati dan tidak ada PO pending. AC4 hanya menyebut tes UI untuk timeline; AC5 hanya tes service. Belum ada AC untuk kondisi UI tanpa PO pending maupun pengecualian saat PO pending masih harus diputuskan.
  fix: Tambahkan AC dan tes UI untuk kedua kondisi flag: sembunyikan kontrol, inbox, dan langkah saat kosong; pertahankan kontrol keputusan saat PO pending.
- id: F3
  severity: medium
  rule: S14
  path: docs/modules/purchase/wo-single-approval/README.md:137; docs/modules/purchase/wo-single-approval/flow.md:61
  evidence: Desain menerima auto-publish tanpa approver kedua dan mencatat risikonya. S14 juga mewajibkan alasan untuk tindakan sensitif. Jalur flag-off tidak meminta alasan; permission `order` juga dipakai untuk cancel remainder.
  fix: Pertahankan keputusan tanpa approver kedua. Tetapkan alasan wajib dan kontrol permission khusus auto-publish, atau catat pengecualian S14 yang mencakup kedua kontrol tersebut.

Coverage: `AGENTS.md`, `CLAUDE.md`, `docs/product-context.md`; lima dokumen target; hierarki approval purchase; legacy `business-flow.md` §§2, 4, 5, 6; aturan backend dan frontend; review r1–r14 beserta disposisi; klaim Codebase findings pada `schema.prisma`, RM Work Order helper, seluruh file `candidates/*`, `approval.service.ts`, `po.service.ts`, `amend.route.ts`, shared PO schema, dan permission registry. HEAD cocok dengan `13f27b69`; worktree bersih.

Limitations: Tes dan gate tidak dijalankan sesuai instruksi. Topologi deployment stop-start tidak bisa diverifikasi dari repo.

## Dispositions

- F1 accepted (S11): `idempotency_scope` is `VarChar(100)` (the scope is at most 84 characters); AC23.
- F2 accepted (FQ02): AC21 covers the UI with the flag off (no pending PO, one pending PO) and on.
- F3 accepted with a user decision (2026-10-28): a dedicated key `purchase:po:<category>:publish` guards flag-off submit (BR16, AC22); the migration grants it to `order` holders; no separate reason at publish. S14 row lists the controls.
