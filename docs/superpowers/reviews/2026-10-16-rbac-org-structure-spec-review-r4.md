# RBAC org structure — spec review round 4

Reviewed commit: 91d6a411 (spec content from bbb8d815)
Reviewer CLI: codex exec -s read-only (codex-cli 0.162.1)
Model: gpt-6-luna, model_reasoning_effort=high
Author: Claude Code (claude-opus-5-5)

## Reviewer reply

Verdict: REVISE  
Ringkasan: Spec masih membolehkan Account ditetapkan ke Jabatan dalam Divisi tersembunyi. Kontrak API juga belum menjelaskan cara UI memuat daftar Account untuk Jabatan.

Findings:
- id: F1
  severity: medium
  path: docs/superpowers/specs/2026-10-16-rbac-org-structure-design.md:254,267
  evidence: Hide Divisi hanya ditolak jika ada sub-divisi aktif atau Account; Jabatan tanpa Account tetap ada. Aturan `PATCH /accounts/:id/role` tidak memeriksa status Divisi tujuan, sehingga Account dapat ditetapkan ke Jabatan yang berada dalam Divisi tersembunyi.
  fix: Tolak penetapan ke Jabatan dalam Divisi tersembunyi, atau tetapkan aturan eksplisit lain untuk Jabatan tersebut. Tambahkan uji untuk skenario itu.
- id: F2
  severity: medium
  path: docs/superpowers/specs/2026-10-16-rbac-org-structure-design.md:227-230,261-262,334
  evidence: UI memerlukan daftar Account dalam sheet Jabatan, tetapi `ResponseRoleSchema` hanya memuat `account_count`. Endpoint `GET /roles/:id` hanya disebut sebagai detail dengan permission; tidak ada kontrak untuk mengambil daftar Account per Jabatan.
  fix: Tambahkan kontrak endpoint atau DTO yang memuat daftar Account per Jabatan, atau sebutkan endpoint yang sudah ada beserta filter dan field respons yang diperlukan.

Coverage: AGENTS.md, CLAUDE.md, .claude/CLAUDE.md, panduan alur AI, product context, prompt review, SOP backend/frontend, testing policy, DESIGN.md, skill review/security/type-safety/RBAC terkait, spec §§1–14, ulasan ronde 1–3, serta kode RBAC dan master user yang relevan.  
Limitations: Tidak ada plan pada tahap SPEC. Saya tidak membaca dump production atau isi issue #108–#110. Saya tidak menjalankan test atau gate sesuai instruksi.
## Disposition (receiving-code-review)

| Finding | Decision | Evidence and change |
|---|---|---|
| F1 medium — assignment to a Role in a hidden Division | Accepted | Hide is blocked only by Accounts, so an empty Role can sit in a hidden Division. Spec §8 now rejects assignment with 409 `ROLE_DIVISION_HIDDEN` in both the RBAC and User endpoints, and `role-options` excludes such Roles; §10 adds tests. Commit 4add9a0f. |
| F2 medium — no contract for the Account list per Role | Accepted | `ResponseRoleSchema` now carries `accounts` (one `include` query). New `GET /rbac/accounts` (`account:assign`) feeds the assign picker; contract in `rbac/account/account.schema.ts`. Commit 4add9a0f. |
