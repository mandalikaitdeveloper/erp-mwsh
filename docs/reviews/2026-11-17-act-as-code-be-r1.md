# CODE review r1 — act-as, track be

Reviewed commit: b377edb1c1a391ca7ef4d4df20f47607df76d6bc (branch feature/act-as-be)
Reviewer: Codex CLI 0.169.0, model gpt-6-luna, effort high, `codex exec -s read-only`, six slices in parallel (≤ 10 files each)
Author: claude:sonnet worker (Orca)
Target: `git diff fa6926c7b..b377edb1c1a391ca7ef4d4df20f47607df76d6bc` (55 files)

## Slice b1-core

Files: apps/api/src/lib/paseto.ts apps/api/src/types/index.ts apps/api/src/middleware/auth.ts apps/api/src/lib/rbac/act-as-scope.ts apps/api/src/lib/rbac/act-as-session.ts apps/api/src/test/middleware/auth.act-as.test.ts apps/api/src/test/rbac/act-as-scope.test.ts apps/api/src/test/rbac/act-as-session.test.ts

Verdict: APPROVED  
Summary: **[Certain]** Tidak ada temuan terbuka pada slice b1-core. Pemeriksaan mencakup aturan otorisasi, klaim token, sesi Redis, integritas, dan tes yang disertakan.

Findings:
- none

Coverage: Berkas yang diperiksa: `paseto.ts`, `types/index.ts`, `auth.ts`, `act-as-scope.ts`, `act-as-session.ts`, dan ketiga tes slice; diff; plan T7–T14 dan N1–N7; README BR/AC/AB dan SOP decisions termasuk pengecualian H04; `api.md`, `data.md`, `flow.md`, ADR 0007; AGENTS.md, CLAUDE.md, product context, testing policy, katalog aturan dan checklist backend terkait, OWASP checklist, serta bukti security review. Cakupan kebutuhan: BR3–BR6, BR9–BR12; AC5–AC14, AC20–AC22; AB1, AB6–AB7, AB9, AB11. Integritas: idempotensi—n/a untuk mutasi dokumen/stok/uang; sesi memakai semantik replace. Race—skrip Lua membandingkan `sid` secara atomik; tes mencakup end paralel, replace, dan permintaan setelah revoke. N+1—tidak ditemukan pada helper; query dibatch dan tes memeriksa jumlah query. OWASP: A01/API1/API5—tidak ditemukan; A02/API8—n/a, tak ada perubahan konfigurasi; A03—n/a, tak ada perubahan dependensi; A04—tidak ditemukan; A05—tidak ditemukan; A06/API6—tidak ditemukan; A07/API2—tidak ditemukan; A08—tidak ditemukan; A09—tidak ditemukan; A10—tidak ditemukan; API3—pengecualian token H04 sesuai keputusan; API4—tidak ditemukan pada slice; API7—n/a, tidak ada fetch URL; API9—n/a, tak ada route baru; API10—n/a, tak ada API pihak ketiga.
Limitations: Tes, gate, dan pemindaian tidak dijalankan sesuai instruksi. Review hanya mencakup berkas slice ini; berkas implementasi dan tes slice lain tidak diperiksa.

## Slice b2-guards

Files: apps/api/src/middleware/act-as.ts apps/api/src/modules/application/me/address/address.route.ts apps/api/src/modules/application/me/me.route.ts apps/api/src/modules/application/me/signature/signature.route.ts apps/api/src/modules/application/me/sso/sso.route.ts apps/api/src/modules/application/purchase/po/approval/approval.route.ts apps/api/src/modules/application/purchase/po/candidates/candidates.route.ts apps/api/src/modules/application/qc/handover/handover.route.ts apps/api/src/test/middleware/forbid-act-as.routes.test.ts

Verdict: REVISE  
Summary: [Certain] Guard BR7/BR8 sesuai urutan N4 dan daftar rute di dokumen. Ada kekurangan cakupan tes wajib T02 untuk rute self-service.

Findings:
- id: F1
  severity: medium
  rule: T02
  path: apps/api/src/test/middleware/forbid-act-as.routes.test.ts:146
  evidence: Tes untuk rute yang dijaga hanya memakai token act-as atau token normal. Contohnya, tes rute alamat di `apps/api/src/test/me/address/address.route.test.ts` tidak menguji permintaan tanpa token; tes baru ini juga tidak menambahkan kasus 401. T02 mensyaratkan tes tanpa token untuk setiap endpoint.
  fix: Tambahkan tes tanpa token yang memastikan endpoint self-service yang dijaga menjawab 401, termasuk operasi alamat.

Coverage: File slice yang disebut, diff lengkap, tugas T10 dan N4, BR7/BR8, AC15–AC19, AB3–AB5, H04, serta aturan S01, S02, S05, S14, T02, dan T11. Pemeriksaan OWASP: idempotensi, race session, dan N+1 tidak berlaku pada perubahan guard; A01/API1/API5 diperiksa pada daftar rute dan cakupan; A02–A10 serta API2–API4/API7–API10 diperiksa untuk relevansi, tanpa perubahan terkait.
Limitations: Tes dan gate tidak dijalankan sesuai instruksi. Review ini tidak memverifikasi perilaku runtime.

## Slice b3-me-act-as

Files: apps/api/src/modules/application/me/act-as/act-as.controller.ts apps/api/src/modules/application/me/act-as/act-as.route.ts apps/api/src/modules/application/me/act-as/act-as.schema.ts apps/api/src/modules/application/me/act-as/act-as.service.ts apps/api/src/test/me/act-as/act-as.fixtures.ts apps/api/src/test/me/act-as/act-as.route.test.ts apps/api/src/test/me/act-as/act-as.service.test.ts docs/reviews/2026-11-17-act-as-be-security.md

Verdict: REVISE  
Summary: [Certain] Ada satu temuan medium: `resumeSession` menghapus sesi ketika kelayakan BR10 gagal, tetapi tidak mencatat akhir sesi seperti diwajibkan BR11.

Findings:
- id: F1
  severity: medium
  rule: BR11, S02
  path: apps/api/src/modules/application/me/act-as/act-as.service.ts:157
  evidence: Jika target tidak ditemukan atau tidak lagi eligible, `resumeSession` menjalankan `endActAsSession` lalu melempar `ACT_AS_NOT_ELIGIBLE`. Jalur ini tidak menulis log. Setelah key terhapus, permintaan berikutnya dengan token act-as tidak dapat mencatat akhir sesi melalui compare-and-delete. Skenario: grant dicabut atau target dipindahkan → pemanggilan resume menghapus key dan mengembalikan 403 → tidak ada entri `LOGOUT`.
  fix: Catat satu entri `LOGOUT` ketika compare-and-delete berhasil pada jalur ini. Tambahkan tes yang memastikan sesi berakhir dan tepat satu entri audit tercatat.

Coverage: [Certain] Saya membaca `AGENTS.md`, `CLAUDE.md`, task T7–T14 dan notes plan, BR/AC/AB serta keputusan SOP, API/data/flow docs, ADR 0007, diff lengkap, dan setiap file slice pada worktree. Checklist yang ditinjau mencakup backend-code-review, backend-security-review, backend-auth, aturan backend yang relevan, kebijakan pengujian, dan semua baris OWASP: idempotency, races, N+1, A01–A10, serta API1–API10. Saya memeriksa guard dan 401/403, scope, validasi, log mutasi, token, pagination, serta skenario start, end, replace, dan revoke.

Limitations: Saya tidak menjalankan tes atau gate sesuai instruksi. Saya tidak meninjau file slice lain.

## Slice b4-grant-user

Files: apps/api/src/modules/application/user/act-as-grant/act-as-grant.controller.ts apps/api/src/modules/application/user/act-as-grant/act-as-grant.route.ts apps/api/src/modules/application/user/act-as-grant/act-as-grant.schema.ts apps/api/src/modules/application/user/act-as-grant/act-as-grant.service.ts apps/api/src/modules/application/user/user.route.ts apps/api/src/modules/application/user/user.schema.ts apps/api/src/modules/application/user/user.service.ts apps/api/src/test/user/act-as-grant.route.test.ts apps/api/src/test/user/act-as-grant.service.test.ts apps/api/src/test/user/user.act-as-flags.test.ts

Verdict: REVISE  
Summary: **[Certain]** Ada dua celah: GET grant masih menerima klaim system dari token lama, dan baris log yang panjang dapat gagal tersimpan tanpa menggagalkan perubahan grant.

Findings:
- id: F1
  severity: medium
  rule: S02, S14
  path: apps/api/src/modules/application/user/act-as-grant/act-as-grant.service.ts:133
  evidence: Pengelompokan membatasi panjang nama hingga sekitar 150 karakter, tetapi tidak memasukkan email dan heading. Dengan email aktor 100 karakter dan dua nama Divisi masing-masing 70 karakter, baris melebihi batas `LoggingActivity.description` 255 karakter (`schema.prisma:331`). `logActivityFor` menelan kegagalan insert (`activity-logger.ts:75-78`), sehingga PUT atau DELETE tetap berhasil tanpa seluruh audit sebelum/sesudah.
  fix: Batasi panjang berdasarkan keseluruhan baris yang dirender, lalu pecah nama sampai setiap baris maksimal 255 karakter. Tambahkan uji dengan email dan nama Divisi panjang.
- id: F2
  severity: medium
  rule: S01, S05
  path: apps/api/src/modules/application/user/act-as-grant/act-as-grant.route.ts:13
  evidence: `requireSystem` memeriksa `user.is_system` dari token; `getGrant` tidak menerima identitas pemanggil atau memeriksa peran di database (`act-as-grant.service.ts:60-65`). Jika akun system diturunkan perannya setelah token diterbitkan, autentikasi biasa tetap menyalin klaim token (`middleware/auth.ts:78-84`), sehingga GET dapat mengungkap Divisi grant sampai token kedaluwarsa. Uji demosi F3 hanya mencakup PUT dan DELETE (`act-as-grant.route.test.ts:83-100`).
  fix: Periksa status dan posisi system pemanggil di database pada jalur GET, seperti validasi mutasi grant. Tambahkan uji GET dengan token system setelah demosi akun.

Coverage: Membaca seluruh 10 file slice, diff, T11–T12, catatan N1–N7, README BR/AC/AB dan keputusan SOP, `api.md`, `data.md`, `flow.md`, ADR 0007, security evidence F1–F7, aturan backend, checklist review/auth/security, testing policy, serta OWASP integrity, A01–A10 dan API1–API10 yang relevan. Memeriksa izin, scope, kontrak bersama, audit, batas input, SQL terikat, transaksi, races parallel grant, idempotensi, N+1, dan cakupan 401/403.
Limitations: Tidak menjalankan tes atau gate sesuai instruksi. Tidak memeriksa runtime atau slice backend lain.

## Slice b5-audit-a

Files: apps/api/src/lib/activity-logger.ts apps/api/src/modules/application/activity-log/activity-log.controller.ts apps/api/src/queues/activity-log.processor.ts apps/api/src/queues/activity-log.queue.ts apps/api/src/modules/application/purchase/po/receipt/receipt.service.ts apps/api/src/test/lib/activity-logger.act-as.test.ts apps/api/src/modules/application/forecast/forecast.controller.ts apps/api/src/modules/application/forecast/forecast.service.ts apps/api/src/modules/application/forecast/internal/forecast.reset.shared.ts apps/api/src/modules/application/forecast/run/run.service.ts

Verdict: APPROVED  
Summary: [Certain] Tidak ada finding terbuka pada slice ini. Identitas audit untuk logger langsung, transaksi, dan job mempertahankan email aktor serta prefiks target sesuai BR12.

Findings:
- None.

Coverage: Membaca semua file slice yang disebutkan, diff, AGENTS.md, CLAUDE.md, tugas T9 dan N3, dokumen act-as terkait, ADR 0007, bukti security, serta checklist backend dan kebijakan tes. Memeriksa BR12/AC24, jalur job, reset forecast, receipt reversal, kontrak payload, dan log mutasi. Integritas: replay receipt reversal tetap menghindari log duplikat; race sesi dan parallel grant saves tidak diubah pada slice ini; tidak terlihat query per baris. OWASP: A01/API1/API5/API7, A05, A08, A09 diperiksa; A02/API8, A03, A04, A06/API6, A07/API2, A10, API3, API4, API9 diperiksa untuk perubahan yang relevan; tenant isolation n/a sesuai S09; API10 n/a karena tidak ada panggilan pihak ketiga.

Limitations: Tes dan gate tidak dijalankan sesuai instruksi. Perilaku sesi dan grant di luar file slice ini tidak ditinjau ulang.

## Slice b6-audit-b

Files: apps/api/src/modules/application/forecast/rm/internal/rm-forecast.reset.shared.ts apps/api/src/modules/application/forecast/rm/rm-forecast.controller.ts apps/api/src/modules/application/forecast/rm/rm-forecast.service.ts apps/api/src/modules/application/forecast/rm/run/queue/run.worker.ts apps/api/src/modules/application/forecast/rm/run/run.controller.ts apps/api/src/modules/application/forecast/rm/run/run.schema.ts apps/api/src/modules/application/forecast/rm/run/run.service.ts apps/api/src/modules/application/forecast/run/queue/run.worker.ts apps/api/src/modules/application/forecast/run/run.controller.ts apps/api/src/modules/application/forecast/run/run.schema.ts

Verdict: APPROVED  
Summary: [Certain] Tidak ditemukan temuan pada slice T9. Kedua worker mempertahankan email target untuk proses bisnis dan mencatat email aktor beserta prefix act-as sesuai BR12.

Findings:
- Tidak ada.

Coverage: Sepuluh berkas pada daftar slice; T9, BR12, AC24, dan jalur enqueue serta worker FG/RM. Memeriksa payload schema, parsing `job.data`, identitas audit, tes logger terkait, dan aturan A08/A09, J04/J06, S02/S03. Idempotency tidak berubah pada diff ini; race sesi dan parallel grant berada di luar slice. Tidak ada iterasi per baris atau query N+1 pada perubahan ini. OWASP: A05, A08, A09, A10 diperiksa; A01/API1/API5/API7, A02/API8, A03, A04, A06/API6, A07/API2, API3, API4, API9, API10 tidak terdampak oleh diff ini.

Limitations: Tes dan gate tidak dijalankan sesuai instruksi. Kode sesi, grant, serta autentikasi di slice lain tidak ditinjau; race terkait hanya dicatat dalam bukti security yang tersedia.

## Dispositions

- b1-core, b5-audit-a, b6-audit-b: APPROVED, no findings.
- b2-guards F1 (medium, T02): accepted. The structural test adds one no-token case per guarded route (401), so every guarded route has a 401 test.
- b3-me-act-as F1 (medium, BR11, S02): accepted. A resume that fails the BR10 check deletes the key with the compare-and-delete; when the delete succeeds it writes one `LOGOUT` "… (tidak berhak lagi)" entry, as the request path does. Test: exactly one entry.
- b4-grant-user F1 (medium, S02, S14): accepted with corrected evidence. The insert does not fail: `describeFor` cuts the text at 255 characters (`apps/api/src/lib/activity-logger.ts:37-39`). The cut drops Division names, because `LOG_LIST_ROOM` (150) does not count the heading and the email (up to 100). Fix: size each line by its full rendered length, at most 255 characters, and never cut a name list. Test with a 100-character email and long Division names.
- b4-grant-user F2 (medium, S05): accepted. `GET /users/:id/act-as-grant` also re-reads the caller in the database (active, system Position), as PUT and DELETE do since be security F3. Test: demoted caller with its old token gets 403.

Candidate lessons: none new. b4 F2 repeats the scope of be security F3 on the one route it did not name; the fix closes it.
