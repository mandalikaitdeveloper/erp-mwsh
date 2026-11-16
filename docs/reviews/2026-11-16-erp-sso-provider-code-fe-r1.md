# CODE review fe r1 — erp-sso-provider

- Reviewed commit: 07d4b8ad (branch feature/erp-sso-provider-fe), diff 5f1600eb..07d4b8ad, 4 slices of at most 10 files
- Reviewer: Codex CLI 0.169.0, model gpt-6-luna, effort medium, `codex exec -s read-only`, one new session per slice
- Builder: Claude Code (claude-sonnet-5-5) worker

## Slice w1

Verdict: APPROVED  
Summary: [Certain] Tidak ada temuan terbuka pada slice ini. Kontrak `@erp/shared`, alur otorisasi, redirect, navigasi sidebar, dan tes terkait sesuai dokumen serta aturan yang diperiksa.

Findings:
- none

Coverage: Membaca semua 10 file produksi dalam slice, kontrak SSO bersama, tes SSO terkait, `AGENTS.md`, `docs/product-context.md`, aturan frontend, `docs/DESIGN.md`, kebijakan tes, checklist code review/security/auth, dokumen modul, rencana T17–T21, dan bukti security.
Limitations: Tidak menjalankan tes atau gate sesuai instruksi. Tidak memeriksa implementasi route backend karena berada di worktree lain; kecocokan endpoint dinilai terhadap `api.md` dan rencana.

## Slice w2

Verdict: APPROVED  
Summary: [Certain] Tidak ada temuan high atau medium yang terbuka. Perubahan SSO pada detail client mengikuti kontrak UI dan membatasi kontrol tulis dengan permission yang ditetapkan.

Findings:
- Tidak ada.

Coverage: Membaca seluruh 10 berkas perubahan slice, tes form/service/hook/komponen terkait, kontrak SSO, tugas T17–T21, serta panduan frontend, desain, auth, code review, dan security review. Bukti security berstatus PASS.
Limitations: Tidak memeriksa implementasi route backend karena berada di worktree BE. Tidak menjalankan tes atau gate sesuai instruksi.

## Slice w3

Verdict: REVISE
Summary: [Certain] One required AC15 test does not exercise the login flow. The remaining reviewed W3 tests align with the documented behavior; the security evidence reports PASS with no open findings.

Findings:
- id: w3-F1
  severity: medium
  rule: FS04
  path: apps/web/src/test/me/sso/next-roundtrip.test.ts:17
  evidence: The test creates a standalone router with empty `/login` and `/me/sso/authorize` routes, then calls `router.navigate({ to: next })` directly. It never renders `LoginForm` or exercises its safe-redirect check, so it cannot catch a broken or unsafe `next` handling path despite T18 requiring an AC15 round-trip check.
  fix: Test the login flow through `LoginForm`: complete login, provide the authorize URL as `next`, and assert the resulting location. Include an unsafe `next` case to verify it falls back to `/`.

Coverage: Read the required project, frontend, auth, security, design, testing, SSO module, and plan documents; the security evidence; the saved W3 diff; all ten changed test files; and the related SSO frontend implementation.
Limitations: I did not run tests or gates, as instructed. Backend routes are outside this worktree and were not reviewed.

## Slice w4

Verdict: APPROVED  
Summary: [Certain] Tidak ada temuan kode dengan severity high atau medium. Tes yang ditambahkan mencakup form, pemetaan layanan, kontrol izin, kondisi submit, dan penanganan error sesuai kontrak yang diperiksa.

Findings:
- None.

Coverage: Saya membaca semua berkas pada diff slice, AGENTS.md, product context, aturan frontend, DESIGN.md, testing policy, dan checklist review keamanan, autentikasi, serta kode. Saya mencocokkan tes dengan module docs dan tugas T17–T21, termasuk idempotency, race condition, N+1, izin, dan contract drift.

Limitations: Saya tidak menjalankan tes atau gate sesuai instruksi. Route backend tidak tersedia di worktree ini; saya membandingkan service dan permission key dengan api.md serta plan.

## Dispositions

- w3-F1 (medium): accepted. `apps/web/src/test/me/sso/next-roundtrip.test.ts:17` builds its own router and calls `navigate` directly; it never runs the LoginForm safe-`next` check. Fix dispatch: test the round trip through the real login redirect code, plus an unsafe `next` case.

Verdict r1: REVISE (1 medium open).
