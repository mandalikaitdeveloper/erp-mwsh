# RBAC org structure — spec review round 6 (verification round beyond cap, user-approved)

Reviewed commit: 79d199c3 (spec content from 494c9d95)
Reviewer CLI: codex exec -s read-only (codex-cli 0.162.1)
Model: gpt-6-luna, model_reasoning_effort=high
Author: Claude Code (claude-opus-5-5)

## Reviewer reply

Verdict: REVISE  
Ringkasan: Spec menetapkan perlindungan delegasi, tetapi token lama dapat menyebarkan izin yang sudah dicabut. Jalur perubahan Jabatan melalui modul User juga belum mencakup aturan delegasi.

Findings:
- id: F1
  severity: high
  path: docs/superpowers/specs/2026-10-16-rbac-org-structure-design.md:292-300
  evidence: Aturan delegasi memakai `perms` dari token dan menyatakan izin lama hanya dapat mempersempit atau mempertahankan akses. Jika izin aktor dicabut di database setelah token dibuat, aktor masih dapat menambahkan izin itu ke Jabatan lain selama token berlaku; perubahan tersebut tetap ada setelah token kedaluwarsa.
  fix: Validasi izin aktor terhadap sumber terkini saat mengubah permission atau menetapkan Account, dalam transaksi yang sama. Tambahkan skenario uji: cabut izin aktor setelah token dibuat, lalu pastikan ia tidak dapat mendelegasikan izin itu.
- id: F2
  severity: medium
  path: docs/superpowers/specs/2026-10-16-rbac-org-structure-design.md:320-324
  evidence: Spec juga mengubah `PATCH /users/:id/position` menjadi `/users/:id/role`, tetapi aturan delegasi §8 hanya menetapkan `/accounts/:id/role` (baris 292–295). Saat ini rute User memakai `user:update` (`apps/api/src/modules/application/user/user.route.ts:50-54`), sedangkan rute assign RBAC memakai `system:account:assign` (`apps/api/src/modules/application/rbac/rbac.route.ts:21-26`). Tanpa aturan yang sama pada kedua jalur, aktor dapat menetapkan Jabatan dengan izin di luar kewenangannya melalui rute User.
  fix: Terapkan aturan delegasi dan proteksi assign yang sama pada setiap endpoint perubahan Jabatan, atau hapus jalur duplikat. Nyatakan gate tiap endpoint dan tambahkan uji otorisasi untuk keduanya.

Coverage: `AGENTS.md`, `CLAUDE.md`, `.claude/CLAUDE.md`, panduan alur, product context, prompt review, spec §§1–14, disposisi review ronde 1–5, SOP backend/frontend, testing policy, DESIGN.md, serta kode rute dan layanan RBAC/User yang relevan.  
Limitations: Saya tidak memeriksa dump production atau isi issue GitHub #108–#110. Tidak ada plan pada tahap SPEC; saya tidak menjalankan test atau gate sesuai instruksi.
## Disposition

Stopped to the user (agreed stop rule for r6: REVISE ends the loop).

| Finding | Coordinator assessment | Change |
|---|---|---|
| F1 high — delegation reads stale token `perms` | Valid. A key revoked in the DB stays in the token up to `ACCESS_TOKEN_TTL_SEC`; a delegation in that window persists. | Read the actor's current Role permissions and `is_system` from the DB inside the same `$transaction` for every delegation and assignment check. Add a test: revoke a key after minting the token, then delegate → 403. |
| F2 medium — User module paths skip delegation | Valid. `PATCH /users/:id/role` (`user:update`) and `POST /users` (`user:create`, sets the Role) also assign a Role. | One shared helper in `src/lib/` applies the assign protection and delegation rules; the RBAC and User endpoints call it. State the gate per endpoint; add 403 tests on all three paths. |

User decision (2026-10-16): apply both proposals and run round 7. Applied in commit 0ef5c5f4: F1 accepted (actor permissions and `is_system` read from the DB in the transaction; stale-token test in §10). F2 accepted (shared helper `src/lib/rbac/role-assignment.ts` for `PATCH /rbac/accounts/:id/role`, `PATCH /users/:id/role`, `POST /users`; tests on all three).
