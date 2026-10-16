# RBAC org structure — plan review round 4

Reviewed commit: 503cdfc4 (plan content from 9017699a)
Reviewer CLI: codex exec -s read-only (codex-cli 0.162.1)
Model: gpt-6-luna, model_reasoning_effort=high
Author: Claude Code (claude-opus-5-5)

## Reviewer reply

Verdict: REVISE
Ringkasan: Plan memiliki dua gap yang belum terselesaikan: kontrak daftar Divisi dan Jabatan tidak selaras, dan pembuatan Jabatan dapat berlomba dengan penghapusan Divisi.

Findings:
- id: F1
  severity: medium
  path: docs/superpowers/plans/2026-10-16-rbac-org-structure.md:295
  evidence: D1 menetapkan `query` pada respons daftar Divisi dan Jabatan. Namun schema daftar di baris 706, 721, 938–944, dan 1070–1076 tidak memuat `query`; layanan Divisi mengembalikannya di baris 3698, dan tipe layanan Jabatan juga menyertakannya di baris 5212.
  fix: Selaraskan schema, respons layanan, dan D1. Tambahkan `query` ke schema Divisi dan Jabatan, atau hapus dari respons yang direncanakan.
- id: F2
  severity: medium
  path: docs/superpowers/plans/2026-10-16-rbac-org-structure.md:3846
  evidence: `hardDeleteDivision` mengambil `DIVISION_TREE`, menghitung Jabatan, lalu menghapus Divisi; penanganan galatnya hanya memetakan P2025 di baris 3848–3864. `createRole` di baris 5245–5283 tidak mengambil lock tersebut. Jika pembuatan Jabatan memasukkan baris saat penghapusan berjalan, penghapusan dapat gagal dengan galat FK yang tidak dipetakan.
  fix: Serialkan pembuatan Jabatan dengan penghapusan Divisi memakai lock bersama, atau petakan konflik FK ke respons konflik. Tambahkan uji konkurensi untuk kedua operasi.

Coverage: AGENTS.md, CLAUDE.md, .claude/CLAUDE.md, panduan alur, konteks produk, spec, plan Tasks 0–23, refinement dan keputusan coordinator, review ronde 1–3 beserta disposisinya, SOP backend/frontend, testing policy, DESIGN.md, serta checklist review, keamanan, type-safety, dan RBAC yang relevan. Saya memeriksa kode auth, layanan Posisi, rute Posisi, layanan pengguna, dan rute RBAC sebagai konteks.
Limitations: Tidak ada diff implementasi pada tahap PLAN. Saya tidak menjalankan test atau gate sesuai instruksi. Ringkasan data production dalam spec tidak diverifikasi ulang.
## Disposition (receiving-code-review)

| Finding | Decision | Evidence and change |
|---|---|---|
| F1 medium — list schemas lack `query` | Accepted | Task 2 `ResponseDivisionListSchema` and `ResponseRoleListSchema` now include `query` (`ResponseRoleListSchema` moved after `QueryRoleSchema` to avoid a use-before-define). D1 updated. Commit 585b1af1. |
| F2 medium — Role create races Division delete (unmapped FK error) | Accepted | `createRole` now takes `DIVISION_TREE` then `POSITION_ORDER`. Task 9 adds a deterministic test: a create that waits behind a Division delete gets `NotFoundError`, and no Role row exists. Global Constraints now state the lock order. Commit 585b1af1. |
