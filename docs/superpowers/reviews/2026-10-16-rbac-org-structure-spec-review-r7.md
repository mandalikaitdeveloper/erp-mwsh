# RBAC org structure — spec review round 7 (user-approved extra round)

Reviewed commit: aee699c4 (spec content from 0ef5c5f4)
Reviewer CLI: codex exec -s read-only (codex-cli 0.162.1)
Model: gpt-6-luna, model_reasoning_effort=high
Author: Claude Code (claude-opus-5-5)

## Reviewer reply

Verdict: REVISE
Ringkasan: Spec menangani delegasi dan assignment, tetapi pemeriksaan izin dapat dilewati lewat perubahan role serentak. Pengguna yang hanya memiliki `system:account:assign` juga tidak dapat memakai alur assignment UI yang dijanjikan.

Findings:
- id: F1
  severity: high
  path: docs/superpowers/specs/2026-10-16-rbac-org-structure-design.md:303-317
  evidence: Spec mengunci baris Account saat assignment dan baris Jabatan saat perubahan permission. Spec tidak mengunci Jabatan tujuan saat assignment atau Jabatan aktor saat membaca permission. Dengan transaksi standar, assignment dapat membaca permission lama Jabatan tujuan; perubahan serentak dapat menambah permission yang tidak dimiliki aktor sebelum assignment selesai. Account lalu memperoleh hak lebih luas dari yang boleh didelegasikan aktor.
  fix: Kunci baris Jabatan aktor dan tujuan sebelum memeriksa permission, atau tetapkan isolasi dan retry yang memberi serialisasi setara. Tambahkan uji integrasi untuk perubahan permission dan assignment serentak.
- id: F2
  severity: medium
  path: docs/superpowers/specs/2026-10-16-rbac-org-structure-design.md:351,367-372,389-390
  evidence: Akses halaman dan tab memerlukan salah satu izin kelola Divisi, Posisi, atau Jabatan. Tombol assignment berada di sheet halaman itu, sedangkan endpoint daftar dan assignment memakai `system:account:assign`. Pemegang izin assignment saja tidak dapat membuka alur UI tersebut.
  fix: Sediakan halaman assignment yang dapat diakses dengan `system:account:assign`, atau tetapkan izin baca minimum untuk membuka pohon dan Jabatan tanpa memberi izin kelola.

Coverage: Spec §§1–14; disposisi review r1–r6; kode RBAC dan User yang relevan, termasuk service assignment, permission registry, middleware, halaman Settings, dan sidebar; `AGENTS.md`, `CLAUDE.md`, `.claude/CLAUDE.md`, `docs/ai-development-flow.md`, `docs/product-context.md`, SOP backend/frontend, testing policy, `docs/DESIGN.md`, serta checklist skill review, keamanan, tipe, dan RBAC.
Limitations: Tidak ada plan pada tahap SPEC. Saya tidak memeriksa dump production atau isi issue GitHub #108–#110. Saya tidak menjalankan test atau gate sesuai instruksi.
## Disposition

Stopped to the user (agreed rule: REVISE ends the round).

| Finding | Coordinator assessment | Change |
|---|---|---|
| F1 high — concurrent permission change and assignment | Valid. Locks cover the target Account and the edited Role, but not the actor Role or the destination Role during assignment. | One global `pg_advisory_xact_lock(RBAC_GRANT)` at the start of every grant-relevant transaction: `PUT /roles/:id/permissions`, `DELETE /roles/:id`, the three assignment endpoints. Admin actions are rare, so contention is low. Add a concurrent test (permission add ‖ assignment). |
| F2 medium — `account:assign`-only users cannot open the UI | Valid. Page guard and tree/role reads need a manage key. | Read gate `READ_ANY` = division/position/role manage **or** `account:assign` for `GET /divisions/tree`, `GET /divisions`, `GET /positions`, `GET /roles`, `GET /roles/:id`, and the `/settings` page guard and sidebar. Mutating controls stay behind `<Can>` with their own key. These reads carry no Account PII (§7). |

User decision (2026-10-16): apply both proposals, no round 8; the user approves the spec after this change. Applied in commit 3710df72. Remaining concurrency and authorization detail is re-checked in the PLAN review, per-track CODE reviews, and the security reviews.
