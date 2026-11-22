# CODE review be r1 — sso-multi-app

Reviewed commit: f2985e193 (feature/sso-multi-app-be, diff 0a028dbbd..f2985e193) · Reviewer: codex (codex-cli 0.169.0) · Model: gpt-6-luna · Effort: high · Transport: cli read-only · 3 slices

## Slice A

```text
Verdict: APPROVED  
Summary: [Certain] Tidak ada temuan terbuka untuk slice A. Route, transaksi, validasi, activity log, dan tes yang relevan sesuai aturan yang diperiksa.

Findings:
- None

Coverage: File slice A yang berubah—route, service, controller, schema re-export, dan tes integrasi-klien—serta referensi kontrak, RBAC, lock, dan dokumen SSO/RBAC/plan yang disebutkan; aturan A01–A08, C01–C05, D01–D14, E01–E05, G01–G15, H01–H07, S01–S26, T01–T11; OWASP: Idempotency n/a (bukan efek stok, uang, atau dokumen); Race conditions not found (lock `RBAC_GRANT`, lock baris klien, cek versi, dan tes paralel); N+1 not found (query batch untuk held keys, tanpa query per baris); A01/API1/API5/API7 not found (izin eksplisit, gate klien, SQL terparameterisasi, tanpa URL eksternal); A02/API8 not found (body limit ada, konfigurasi keamanan tidak berubah); A03 n/a (tak ada perubahan dependensi); A04 n/a (tak ada perubahan kriptografi atau kredensial); A05 not found (SQL bertag, input tervalidasi, log memakai kode klien tervalidasi); A06/API6 not found (katalog tidak memberi key otomatis ke Jabatan, operasi dibatasi izin); A07/API2 n/a (alur autentikasi tidak berubah); A08 not found (activity log setelah apply berubah); A09 not found (deskripsi log tidak memuat rahasia; aturan alerting tidak berlaku); A10 not found (error memakai `AppError`, tidak ada fire-and-forget); API3 not found (body tervalidasi dan respons berupa DTO); API4 not found (batas 200 key, batas string, dan batas body 512 KiB); API9 not found (route baru terlindungi dan bukan route publik); API10 n/a (tidak ada API pihak ketiga).
Limitations: Saya tidak menjalankan tes atau gate sesuai instruksi. Slice lain dan penghapusan entri registry statis T9 tidak ditinjau.```

## Slice B

```text
Verdict: APPROVED  
Summary: [Certain] Tidak ada temuan high atau medium pada slice B. Klaim `app_permissions` memakai kunci aktif milik client audience; tes yang ditinjau memakai fixture database nyata.

Findings:
- none

Coverage: `token.service.ts`; seluruh file tes berubah di `src/test/oidc/` dan `src/test/me/sso/`; kontrak katalog, model Prisma, lock RBAC, dan helper satellite sebagai referensi; BR18, N2, AC23–AC24, AC34–AC35, AC43–AC46, AC53; tes autentikasi token, cakupan akun, dan race Jabatan–exchange. OWASP: Idempotency n/a—tidak ada mutasi stok, uang, atau dokumen; race conditions not found—meninjau lock akun dan tes role-edit/exchange; N+1 not found—satu query katalog per token, tanpa query dalam loop; A01/API1/API5/API7 not found—tidak ada route baru, scope lintas client dibatasi, tidak ada URL outbound; A02/API8 n/a—tidak ada perubahan konfigurasi atau permukaan route; A03 n/a—tidak ada perubahan dependensi; A04 n/a—tidak ada perubahan kriptografi atau pengelolaan secret; A05 not found—query Prisma terparameterisasi, tidak ada sink input baru; A06/API6 not found—klaim dibatasi ke katalog aktif audience; A07/API2 not found—autentikasi client tetap diperiksa sebelum kode dipakai, tes 401 ada; A08 not found—tidak ada mutasi produksi atau activity log yang berubah; A09 not found—tidak ada perubahan logging; A10 not found—jalur error token yang ditinjau tetap menangani kegagalan; API3 not found—klaim hanya berisi kunci yang diizinkan; API4 not found—hasil dibatasi katalog aktif, tanpa operasi baru yang tak terbatas; API9 n/a—tidak ada route baru; API10 n/a—tidak ada panggilan pihak ketiga. Membaca aturan OWASP lengkap dan bukti security T10, termasuk AB11–AB17.

Limitations: Tes dan gate tidak dijalankan sesuai instruksi. Slice lain tidak ditinjau.```

## Slice C

```text
Verdict: REVISE  
Summary: [Certain] `GET /api/app/rbac/permissions` returns every app key without a response bound. The security evidence notes this growth but treats held retired keys as bounded; the code and docs provide no such bound.

Findings:
- id: F1
  severity: medium
  rule: S22 / API4
  path: apps/api/src/modules/application/rbac/permission/permission.service.ts:13
  evidence: The query loads all clients with an access key and every catalog row, including retired rows, at lines 13–20. The response has no pagination or cap. The 200-key manifest limit does not bound the number of clients or held retired keys, so the response can grow without a defined maximum.
  fix: Add pagination or a documented server-side cap for the returned app items, and update the shared response contract and its consumers.

Coverage: Checked the Slice C diff and changed files; permission and role routes, controllers, services, and route tests; SSO BR21–BR29, AC25, AC26, AC45, AC49, AC53, AB11–AB17, plan T8/T10 and N3; shared permission response schema, satellite key parser, `IntegrationSsoPermission` model, RBAC lock and delegation helpers. Checked authorization, activity logging, contract re-export, validation, lock order, race and idempotency applicability, and N+1 by inspection. OWASP: Idempotency n/a; races not found in Slice C; N+1 not found; A01/API1/API5/API7 not found; A02/API8 not found; A03 n/a; A04 n/a; A05 not found; A06/API6 not found; A07/API2 n/a; A08 not found; A09 not found; A10 not found; API3 not found; API4 found (F1); API9 n/a; API10 n/a.

Limitations: Per instruction, I did not run tests or gates. The security evidence’s recorded test and gate results were not independently verified.```

## Dispositions (orchestrator: claude:opus-5.5)

- Slice C F1 (medium, S22/D10/API4) — accepted. Checked: `apps/api/src/modules/application/rbac/permission/permission.service.ts:13-20` has no `take`; rule S22 requires a hard `take` maximum (`.agents/skills/backend-dev-flow/references/rules.md:159`). The be security disposition F4 ("bounded") was wrong: neither the client count nor the held retired keys have a cap. Fix dispatch to the be owner (ctx_96a81cc71e37): `take` caps 100 clients and 20000 catalog rows, deterministic order, one warn log at the cap, a failing test first. Lesson: the security self-review must check the S22 `take` rule on every new list read, not only bound arguments (candidate, written with the fix if the cause is confirmed).
