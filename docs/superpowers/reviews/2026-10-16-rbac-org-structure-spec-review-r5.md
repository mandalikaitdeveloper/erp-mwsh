# RBAC org structure — spec review round 5 (review cap reached)

Reviewed commit: 589013a1 (spec content from 4add9a0f)
Reviewer CLI: codex exec -s read-only (codex-cli 0.162.1)
Model: gpt-6-luna, model_reasoning_effort=high
Author: Claude Code (claude-opus-5-5)

## Reviewer reply

Verdict: REVISE  
Ringkasan: [Certain] Spec ronde 5 membatasi akses ke picker Account, tetapi `GET /roles` tetap membuka data Account melalui gate yang lebih luas. Alur tombol assign di sheet Jabatan juga belum tercantum pada desain UI.

Findings:
- id: F1
  severity: medium
  path: docs/superpowers/specs/2026-10-16-rbac-org-structure-design.md:227-232, 252, 267-269
  evidence: `ResponseRoleSchema` memuat email dan nama Account, dan §7 menyebut data itu dikirim pada list serta detail. `GET /roles` memakai `MANAGE_ANY` (`division:manage`, `position:manage`, atau `role:manage`), sedangkan endpoint picker `GET /accounts` memakai `account:assign`. Akibatnya, pemegang salah satu izin `MANAGE_ANY` dapat membaca data Account tanpa `account:assign`. Middleware saat ini melewati pemeriksaan key hanya untuk `is_system: true` (`apps/api/src/middleware/permission.ts:22-25`).
  fix: Tetapkan izin untuk melihat daftar Account pada Jabatan. Batasi field atau respons roster berdasarkan izin itu, atau samakan gate roster dengan `account:assign`. Tambahkan uji otorisasi untuk akses `GET /roles` dan `GET /roles/:id`.
- id: F2
  severity: low
  path: docs/superpowers/specs/2026-10-16-rbac-org-structure-design.md:269, 340-346
  evidence: Kontrak `GET /accounts` menyebut picker untuk tombol assign di sheet Jabatan, tetapi daftar tindakan sheet Jabatan hanya menyebut daftar Account, atur hak akses, salin permission, dan hapus. Tidak ada alur assign atau gate FE untuk tombol tersebut.
  fix: Jelaskan apakah assign dari sheet Jabatan termasuk scope. Jika ya, tambahkan alur dan gate `system:account:assign` ke §9 serta acceptance criteria. Jika tidak, sebutkan pemakai endpoint yang benar.

Coverage: AGENTS.md, CLAUDE.md, .claude/CLAUDE.md, docs/ai-development-flow.md, docs/product-context.md, `.agents/prompt-review.md`, spec lengkap §§1–14, catatan review dan disposisi ronde 1–4, aturan SOP backend/frontend, testing policy, DESIGN.md, checklist skill review/security/type-safety/RBAC, serta middleware permission dan route/service RBAC yang relevan. Commit `589013a1` hanya menambahkan catatan review ronde 4; isi spec yang diperiksa berasal dari `4add9a0f`.  
Limitations: Tidak ada plan pada tahap SPEC. Saya tidak memeriksa dump production atau isi issue GitHub #108–#110; saya memakai ringkasan yang tersedia. Saya tidak menjalankan test atau gate sesuai instruksi, dan belum ada implementasi frontend baru untuk diperiksa.
## Disposition

Review cap (5) reached with one open medium finding. Stopped to the user (review-loop.md step 6).

| Finding | Coordinator assessment | Change |
|---|---|---|
| F1 medium — `GET /roles` exposes Account email and name under `MANAGE_ANY` | Valid. `MANAGE_ANY` holders without `account:assign` would read the roster. | Remove `accounts` from `ResponseRoleSchema` (keep `account_count`). The sheet loads the roster from `GET /rbac/accounts?role_id=` (`account:assign`). Without that key the sheet shows the count only. Add 403 tests. |
| F2 low — assign flow in the Role sheet is not described | Valid. | §9: an "Assign Account" button in the Role sheet, wrapped in `<Can perm={account:assign}>`, opens the picker from `GET /rbac/accounts`; add an acceptance item. |

User decision (2026-10-16): apply both proposals and run one verification round (r6) beyond the cap. The user also approved the delegation rule from round 1.

Applied in commit 494c9d95: F1 accepted (Role response carries `account_count` only; roster via `GET /rbac/accounts`, gate `account:assign`; tests added in §10). F2 accepted (§9 assign flow with `<Can>`; acceptance item added).
