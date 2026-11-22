# CODE review r1 — warehouse access scope QA findings fixes

- Reviewed commit: `c213d6723` (diff `872863788..c213d6723`)
- Reviewer: Codex CLI 0.169.0, `gpt-6-luna`, effort `medium`, `codex exec -s read-only`, new session
- Builder: Claude Code (`claude:opus-5-5`, this session)

## Reply

Verdict: REVISE
Summary: [Certain] Satu temuan dokumentasi tersisa: baris `RATE_LIMIT_BLOCKED` menyebut IP, padahal middleware memblokir identitas bucket yang dapat berupa akun atau IP. [Certain] Q10 dan Q11 tepat ditunda dengan alasan yang dicatat.

Findings:
- id: F1
  severity: low
  rule: -
  path: apps/api/docs/ERROR_HANDLING.md:42
  evidence: Baris ini menyebut “IP diblokir sementara”. Middleware memakai identitas bucket dari `rateLimitIdentity` secara default; identitasnya dapat berupa `account:<id>` atau IP (`apps/api/src/middleware/rate.limit.ts:29-61`). Opsi `identify` juga dapat mengganti identitas tersebut (`:24`, `:123`).
  fix: Ubah keterangan menjadi “Identitas rate limit diblokir sementara setelah batas terlampaui” atau jelaskan bahwa identitasnya dapat berupa akun atau IP.

Coverage: Membaca `AGENTS.md`, `CLAUDE.md`, `docs/product-context.md`, aturan frontend, `docs/DESIGN.md`, kebijakan tes, serta checklist frontend-code-review, frontend-security-review, dan frontend-auth. Memeriksa revisi rencana T45–T51, alasan Q10–Q11, QA findings Q1/Q6–Q13, dokumen modul Warehouse dan RBAC, seluruh berkas dalam diff termasuk tes, implementasi `canDelegatePermission`, aturan server `assertPermissionsDelegable`, DataTable, rate limiter, dan baris error handling. Tidak menjalankan tes atau gate.

Limitations: Tidak menjalankan tes, gate, atau browser. Pemeriksaan Q9 didasarkan pada diff dan tes yang tersedia, bukan pengukuran ulang viewport.
## Dispositions (author)

- F1 (low): ACCEPTED. `rateLimitIdentity` keys the bucket by account, refresh credential, or IP (`apps/api/src/middleware/rate.limit.ts:35`). Fixed in `cd1ae2f56`: the row names the rate limit identity.
