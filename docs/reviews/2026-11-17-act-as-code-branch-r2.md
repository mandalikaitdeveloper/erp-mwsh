# CODE review r2 — act-as, whole branch

Reviewed commit: 8b7ded94f7d7708fb5654906cf025b6c6b8cb634 (branch feature/act-as)
Reviewer: Codex CLI 0.169.0, model gpt-6-luna, effort high, `codex exec -s read-only`, two slices (new sessions)
Author: claude:sonnet workers (code), claude-opus-5-5 orchestrator (docs)
Target: delta `git diff 615a7663c2617d17faec4ab00d780279ef864cfa..8b7ded94f7d7708fb5654906cf025b6c6b8cb634` without metadata (18 files); previous round `docs/reviews/2026-11-17-act-as-code-branch-r1.md`

## Slice r2-a

Files: apps/api/src/lib/paseto.ts apps/api/src/middleware/auth.ts apps/api/src/modules/application/me/act-as/act-as.controller.ts apps/api/src/modules/application/me/act-as/act-as.route.ts apps/api/src/modules/application/me/act-as/act-as.service.ts apps/api/src/modules/application/user/act-as-grant/act-as-grant.service.ts apps/api/src/test/me/act-as/act-as.route.test.ts apps/api/src/test/me/act-as/act-as.service.test.ts apps/api/src/test/middleware/auth.act-as.test.ts packages/shared/src/me/act-as/act-as.schema.ts

Verdict: APPROVED  
Summary: **[Certain]** Temuan r1 yang relevan pada slice ini sudah diperbaiki, dengan tes untuk expiry, pencabutan grant saat resume, `sid` lama, dan batas pencarian. Saya tidak menemukan temuan high atau medium baru pada delta.

Findings:
- None

Coverage: Membaca seluruh 10 file slice dan diff r2-a; memeriksa jalur web untuk penanganan 401; mencocokkan grup A, B, C, E, F, dan G dengan disposition r1, plan, README, API, flow, dan ADR 0007. Meninjau autentikasi token kedaluwarsa, compare-and-delete berdasarkan `sid`, log akhir, guard resume, schema pencarian, serta tes terkait.

Limitations: Tidak menjalankan tes atau gate sesuai instruksi.

## Slice r2-b

Files: apps/web/src/features/auth/auth.bridge.ts apps/web/src/test/lib/api.act-as.test.ts docs/modules/act-as/README.md docs/modules/act-as/api.md docs/modules/act-as/flow.md docs/modules/act-as/ui.md packages/shared/src/me/act-as/act-as.schema.test.ts apps/api/src/test/middleware/forbid-act-as.routes.test.ts

Verdict: REVISE  
Summary: **[Certain]** Jalur server untuk token act-as kedaluwarsa menghapus sesi memakai `sid` token dan compare-and-delete. **[Certain]** Web masih dapat menghapus sesi pengganti ketika request dari tab lain menerima 401.

Findings:
- id: F1
  severity: medium
  rule: S05
  path: apps/web/src/features/auth/auth.bridge.ts:27
  evidence: Skenario: tab A masih memakai token sesi A, lalu tab B memulai sesi B. Request tab A menerima 401; karena token A masih cocok dengan state lokal tab A, callback mengirim DELETE memakai token akun sendiri. `endSession(actor.id)` tanpa `sid` menghapus sesi aktif saat ini, yaitu sesi B.
  fix: Batasi penghapusan ke `sid` dari token yang menerima 401. Jalur token kedaluwarsa di server sudah mengakhiri sesi dengan compare-and-delete berdasarkan `sid`; pastikan cleanup web tidak dapat menghapus sesi pengganti.

- id: F2
  severity: low
  rule: -
  path: apps/api/src/test/middleware/forbid-act-as.routes.test.ts:142
  evidence: Nama tes menyatakan capability guard berlaku pada “start and resume”, tetapi resume kini memakai `forbidActAs`; array yang diuji hanya memuat start dan target list.
  fix: Ubah nama tes agar menyebut start saja.

Coverage: Membaca seluruh delapan file slice dan delta; disposisi r1; bagian plan untuk T13 dan T16–T23; serta pembanding `api.ts`, `auth.ts`, `paseto.ts`, layanan sesi, route/controller, dan tes autentikasi. Memeriksa cleanup token kedaluwarsa, pembatasan `sid`, guard resume, batas pencarian 100 karakter, dan path dokumentasi.

Limitations: Tidak menjalankan tes atau gate sesuai instruksi. Pemeriksaan statis tidak memverifikasi perilaku lintas-tab saat runtime.

## Dispositions

- r2-a: APPROVED, no findings.
- r2-b F1 (medium, S05): accepted. The r1 group A web fix sent DELETE with the own token, which ends the current session, so a 401 in one tab could end the session that another tab started. The expiry timer had the same gap. Fix: every web end path of an act-as session (expiry timer, an act-as 401, Kembali ke akun saya) sends DELETE with that session's own act-as token, captured before the token is dropped. The server ends only that token's `sid` (group C), also when the token is expired (group A server path), and writes the end entry once. Logout keeps the own token, because a logout ends whatever session is current. `ui.md` → Session behavior updated.
- r2-b F2 (low): accepted. The capability-guard test name says "start" only.

Candidate lessons: none new; this is the L184 seam (which identity ends which session) on the web side. L184's evidence gets this round.
