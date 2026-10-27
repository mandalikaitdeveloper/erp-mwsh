# Sidebar regroup — CODE review (whole branch) round 3

scope: fix-only

- Reviewed commit: `218bf0d8` (fix diff `8123c00a..218bf0d8`)
- Extra round by user decision (2026-10-27), outside the Standard cap of 2
- Plan: `docs/plans/2026-10-26-sidebar-regroup.md`
- Reviewer: Codex CLI 0.164.0, model `gpt-6-luna`, effort medium, `codex exec -s read-only`, new session
- Builder: Claude Code (`claude-opus-5-5`)

## Reviewer reply

Verdict: REVISE  
Summary: **[Certain]** Baris ledger baru memperbaiki format Stage dan mencatat sebagian besar probe. Bukti belum mencatat kondisi `VITE_API_URL` kosong yang dipakai lesson untuk menjelaskan hasil 404, sehingga F1 belum sepenuhnya tertutup.

Findings:
- id: F1
  severity: medium
  rule: lessons-learned §3
  path: docs/lessons/L053-vite-api-proxy-404.md:14
  evidence: Lesson menyatakan `VITE_API_URL` kosong menyebabkan browser memakai `/api` pada web origin. Baris `verify | dev env probe` mencatat URL `curl`, status, listener, dan `CORS_ORIGINS`, tetapi tidak mencatat nilai `VITE_API_URL` saat probe gagal. Baris `verify | browser` justru mencatat konfigurasi `VITE_API_URL=http://localhost:3000` yang berhasil.
  fix: Catat nilai `VITE_API_URL` untuk probe gagal di ledger, atau hapus klaim kondisi kosong dari Cause.
- id: F2
  severity: low
  rule: docs/ai-development-flow.md §7
  path: docs/plans/2026-10-26-sidebar-regroup.md:151
  evidence: Dua baris PLAN memakai Stage `review-PLAN-r1` dan `review-PLAN-r2`, serta Exit `REVISE, 2 medium open` dan `APPROVED, 0 open`, sesuai review PLAN r1 dan r2 yang disebut pada Evidence. Baris lain dalam diff juga memakai Stage yang diizinkan; temuan Stage round sebelumnya sudah ditangani.
  fix: Tidak perlu; F2 tertutup.

Coverage: Membaca `AGENTS.md`, skill `lessons-learned`, seluruh bagian ledger plan, L053, kedua review PLAN, review CODE round 2, §7 `docs/ai-development-flow.md`, dan seluruh diff target dalam dua irisan. Memeriksa format Stage, Exit review, kecocokan bukti L053, serta konten kredensial yang tampak.

Limitations: Tidak menjalankan git, tes, atau gate sesuai instruksi. Probe runtime tidak dapat diverifikasi ulang; ledger menyatakan server sudah dihentikan setelah probe.
## Dispositions

- F1 — **accepted.** The probe row did not state the `VITE_API_URL` value of the failed login. Fix: the row now records it (empty on :3021, file created from `.env.example`; no `apps/web/.env` in the :3001 worktree) and cites `apps/web/src/lib/ssr.ts:17,22` for the empty-versus-unset behavior. The lesson Cause cites the same lines.
- F2 — closed (reviewer: "F2 tertutup").

The fix is not reviewed yet. A round 4 needs a new user decision.

| Stage | Round | Reviewed commit | Verdict | Later changes |
|---|---|---|---|---|
| CODE (whole branch) | 1 | `b3726b20` | APPROVED | docs only |
| CODE (scope-limited) | 2 | `8123c00a` | REVISE (F1 medium, F2 low) | fixed in `218bf0d8` |
| CODE (fix-only, user decision) | 3 | `218bf0d8` | REVISE (F1 medium) | fix in the next commit |
