# PLAN review r1 — data-retention

Reviewed commit: 9a8b25f8f · Reviewer: Codex CLI 0.172.0, gpt-6-luna, effort high, read-only

## Reply

Verdict: REVISE  
Summary: [Certain] Ada tiga temuan medium: kepemilikan file UI tumpang tindih, satu tes frontend tanpa task pemilik, dan satu tes SSO lama yang bertentangan dengan perubahan perilaku.

Findings:
- id: F1
  severity: medium
  rule: feature-plan Ownership rules; docs/ai-development-flow.md §6.3
  path: docs/plans/2026-11-24-data-retention.md:226
  evidence: T4 dan T14 sama-sama mencantumkan `clean-dialog.tsx` sebagai file yang ditulis. T4 menghapus cabang purge; T14 mengubah dialog yang sama untuk aturan dan preset baru. Aturan ownership melarang dua track memiliki file yang sama.
  fix: Tetapkan satu task dan satu track sebagai pemilik `clean-dialog.tsx`, lalu sesuaikan cakupan dan dependensi kedua task.

- id: F2
  severity: medium
  rule: L055
  path: docs/plans/2026-11-24-data-retention.md:226
  evidence: T4 menjalankan `test:logic` untuk `src/test/activity-log`, tetapi daftar file T4 tidak mencakup [activity-log.service.test.ts](/Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/abalone/apps/web/src/test/activity-log/activity-log.service.test.ts:55), yang masih memanggil `clean({ mode: "all" })`. Perubahan kontrak menghapus mode tersebut, sehingga tes ini perlu diperbarui dan memiliki task pemilik.
  fix: Tambahkan file tes tersebut ke task yang memiliki perubahan kontrak dan tetapkan pemiliknya.

- id: F3
  severity: medium
  rule: -
  path: docs/plans/2026-11-24-data-retention.md:232
  evidence: T10 menyebut AC57–AC58 sebagai tes yang gagal pertama dan menyatakan kasus lama dipertahankan. Namun [sso-reconcile.test.ts](/Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/abalone/apps/api/src/test/oidc/queue/sso-reconcile.test.ts:180) memiliki AC25 yang mengharapkan sesi tetap terbuka saat semua refresh row kedaluwarsa. BR31 kini mengharuskan sesi tersebut berakhir, sehingga tes itu akan gagal pada suite T10.
  fix: Nyatakan AC25 sebagai kasus yang harus diperbarui dalam T10, dengan ekspektasi yang sesuai BR31.

Coverage: Commit 9a8b25f8f dikonfirmasi. Saya membaca plan lengkap, dokumen target activity-log dan SSO, ADR 0011, file sumber dan tes yang disebut, katalog aturan backend/frontend, `feature-plan`, flow §6.2–§6.4, serta package scripts dan konfigurasi Vitest.
Limitations: Saya tidak menjalankan tes atau gate sesuai instruksi.
## Dispositions

- F1 (medium): accepted. T4 and T14 both listed `clean-dialog.tsx`. Every `apps/web` file now belongs to T14 only (N5); T4 lists the web type errors as expected callers (flow §6.2 step 4).
- F2 (medium): accepted. `apps/web/src/test/activity-log/activity-log.service.test.ts:57` calls `clean({ mode: "all" })`. Added to T14 with the schema test.
- F3 (medium): accepted. `apps/api/src/test/oidc/queue/sso-reconcile.test.ts:180` (auth-credential-hardening AC25) asserts the old behavior. User decision Q3 (2026-11-24) supersedes it; T10 changes the test. Business rule change already approved by the user (Discovery → Clarifications Q3), so no new user stop (L022).

Candidate lessons: F3 — a rule that reverses an earlier plan's negative AC must grep that AC's test by its AC id and title (L055/L174 cover it; no new lesson).
