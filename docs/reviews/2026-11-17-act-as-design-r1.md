# DESIGN review r1 — act-as

Reviewed commit: 73baba3703d031328c113553ded9e2dd7d66bd86
Reviewer: Codex CLI 0.169.0, model gpt-6-luna, effort high, `codex exec -s read-only`
Author: Claude Code (claude-opus-5-5)
Target: docs/modules/act-as/ (README, ui, api, data, flow), docs/architecture/0007-act-as-session-token.md
Smoke test: Codex 0.169.0 reviewer probe passed 2026-11-17 (touch and `git log --output` refused, no file left)

## Reviewer reply

Verdict: REVISE  
Summary: [Certain] Desain belum aman untuk alur 401 act-as dan belum memenuhi BR12 pada jalur log yang menerima email eksplisit. Cakupan BR7, akses target view, dan beberapa keputusan SOP juga perlu diperjelas.

Findings:
- id: F1
  severity: high
  rule: BR9, FS08
  path: docs/modules/act-as/ui.md:153-154
  evidence: UI meminta `ACT_AS_ENDED` tidak memicu refresh. Namun `apps/web/src/lib/api.ts:143-160` menjalankan refresh dan retry untuk setiap 401. Jika sesi Budi sebagai Sari berakhir, retry dapat memakai sesi Budi dan menjalankan ulang mutasi sebagai Budi.
  fix: Tetapkan bahwa `apiFetch` mengenali `ACT_AS_ENDED` sebelum refresh, lalu hentikan retry dan pulihkan sesi aktor tanpa mengulang permintaan.

- id: F2
  severity: medium
  rule: BR12
  path: docs/modules/act-as/flow.md:54-62
  evidence: ADR menetapkan `c.get("user")` berisi identitas target, tetapi flow menyatakan pemanggil `logActivityFor` memakai identitas dari request user. Fungsi itu menulis email yang diberikan langsung (`apps/api/src/lib/activity-logger.ts:30-41`); worker forecast juga memakai `payload.actorEmail` (`apps/api/src/modules/application/forecast/run/queue/run.worker.ts:40-43`). Dengan email target, log kehilangan email aktor dan prefix `[act-as <target>]`.
  fix: Tentukan data identitas audit untuk pemanggil langsung dan job. Bawa email aktor serta target ke payload job, lalu terapkan format BR12 tanpa mengubah identitas target pada catatan bisnis.

- id: F3
  severity: medium
  rule: BR7
  path: docs/modules/act-as/api.md:35-36
  evidence: Daftar `forbidActAs` handover mencakup `submit`, `approve-qc`, dan `approve-rm`, tetapi melewatkan `POST /:slug/reject`. Route itu adalah keputusan tahap QC/RM (`apps/api/src/modules/application/qc/handover/handover.route.ts:65-72`).
  fix: Masukkan route `reject` ke cakupan BR7 dan daftar guard yang diuji.

- id: F4
  severity: medium
  rule: BR13, FS01
  path: docs/modules/act-as/ui.md:13-14,31
  evidence: Desain meminta grantee tanpa `user:read` membuka `/user`. Route saat ini mensyaratkan `user:read` (`apps/web/src/app/(application)/user/index.tsx:13`), dan sidebar menyembunyikan menu yang sama tanpa permission itu (`apps/web/src/components/layout/sidebar.config.ts:602-605`). Desain belum menentukan perubahan pada kedua gerbang tersebut.
  fix: Tetapkan akses route dan sidebar untuk target view berdasarkan `can_start`, sambil tetap membatasi daftar penuh dan tindakan administrasi menurut permission masing-masing.

- id: F5
  severity: medium
  rule: S01
  path: docs/modules/act-as/api.md:18-23
  evidence: `GET /api/app/me/act-as/targets` disebut `authenticated-only`, tetapi mengembalikan akun lain. Pengecualian S01 hanya untuk route `me/` yang menyentuh baris milik akun token; `SELF_SERVICE_ROOT` melewati pemeriksaan BSEC001 untuk seluruh folder itu (`scripts/check-security-quality.ts:24-25,73-84`).
  fix: Rancang guard kemampuan act-as yang eksplisit untuk target list, dengan pengecekan grant atau posisi system di server, lalu dokumentasikan penanganan khususnya pada pemeriksaan keamanan dan tes.

- id: F6
  severity: medium
  rule: S14
  path: docs/modules/act-as/README.md:192-198,259-265
  evidence: Tabel SOP membahas S14 hanya sebagai penolakan tindakan selama act-as. Grant dan revoke memakai `requireSystem` serta activity log tanpa alasan atau rekam sebelum/sesudah. S14 meminta alasan dan change row sebelum/sesudah untuk tindakan sensitif (`.agents/skills/backend-dev-flow/references/rules.md:151`).
  fix: Rekam konflik SOP ini secara eksplisit dan tentukan kontrol grant/revoke yang memenuhi S14 atau pengecualian yang disetujui, tanpa mengubah keputusan bisnis yang tercatat.

- id: F7
  severity: low
  rule: -
  path: docs/modules/act-as/ui.md:65-68
  evidence: Target view menampilkan `name`, `role_name`, dan `division_name`, tetapi `api.md` tidak menyebut field respons target, sedangkan `data.md` hanya mendeskripsikan model grant.
  fix: Dokumentasikan sumber dan pemetaan field target dari model User, Role, dan Division di `data.md` atau `api.md`.

Coverage: AGENTS.md, CLAUDE.md, docs/product-context.md; README, ui, api, data, flow, dan ADR 0007; katalog backend/frontend, aturan security, checklist `backend-auth`, `backend-security-review`, `frontend-auth`, serta pola layar relevan di `docs/DESIGN.md`; sumber PASETO, middleware auth/permission/system/active, RBAC, Prisma, route user/me/PO/QC, activity logger, BSEC001, auth store, apiFetch, user screen, columns, dan sidebar. Tidak ditemukan sel kosong pada permission matrix, endpoint tanpa consumer, atau AC tanpa screen/`-`.

Limitations: Tidak menjalankan tes atau gate sesuai instruksi. Plan belum tersedia karena review berada pada tahap DESIGN; ini tidak menghalangi review.
## Dispositions

- F1 (high): accepted. `apps/web/src/lib/api.ts:143-160` refreshes and retries every 401. `ui.md` → Session behavior now says: with an act-as token, `apiFetch` never refreshes or retries; a 401 ends the act-as session and throws.
- F2 (medium): accepted. `run.worker.ts:40-43` logs `payload.actorEmail` as given. `flow.md` → Activity log identity now defines one audit identity for `logActivity`, the explicit-email callers (named), and the forecast job payloads (`actAsTargetEmail`).
- F3 (medium): accepted. `handover.route.ts:65-72` has `reject`. Added to BR7, the findings, and the `forbidActAs` list in `api.md`.
- F4 (medium): accepted. `sidebar.config.ts:602-605` and `user/index.tsx:13` gate on `user:read`. `ui.md` → Screens now states both gates: `user:read` or `can_start`.
- F5 (medium): accepted. `api.md` adds `requireActAsCapability` on targets, start, and resume; the README S01 row explains why the folder exemption is not enough.
- F6 (medium): accepted after a user decision (Q23, L022). Grant and revoke keep `requireSystem` in place of a dedicated key, have no reason field (approved S14 exception), and log the Division set before and after.
- F7 (low): accepted. `api.md` → Target row maps each field to its source.

Candidate lessons: L181 (guard scope from a verb grep, F1–F5). F6 is a user decision, F7 is a one-step gap.
