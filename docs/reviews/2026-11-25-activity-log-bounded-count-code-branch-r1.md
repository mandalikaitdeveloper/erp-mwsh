# CODE review branch r1 — activity log bounded list count (#441)

- Reviewed commit: `431cd55e0` (code diff `8110fe92b..431cd55e0 -- apps packages`, 13 files; 45 changed paths in total)
- Reviewer: Codex CLI under Orca (dispatch `ctx_9ef86048f83b`), model `gpt-6-luna`, effort `medium`
- Review worktree `git status` clean before and after.

## Reply (as received)

Verdict: REVISE
Summary: [Certain] Implementasi bounded count konsisten dengan kontrak dan UI, tetapi test belum menguji autentikasi endpoint status clean. Tidak ada tes atau gate yang dijalankan sesuai instruksi.

Findings:
- id: F1
  severity: medium
  rule: S01 / T01
  path: apps/api/src/test/activity-log/route.test.ts:161
  evidence: Route `GET /api/app/activity-logs/clean/:jobId` memakai `requirePerm("activity_log:clean")` pada `activity-log.route.ts:31-34`, tetapi blok test pada baris 161-172 hanya menguji 404 dan 200. Tidak ada kasus 401 tanpa token maupun 403 untuk token tanpa permission, padahal endpoint terlindungi memerlukan keduanya.
  fix: Tambahkan test 401 dan 403 untuk endpoint status clean dengan token tanpa permission dan `is_system: false`.

Coverage: Membaca `AGENTS.md`, `CLAUDE.md`, `docs/product-context.md`, `docs/DESIGN.md`, seluruh docs target activity-log (`README.md`, `api.md`, `data.md`, `ui.md`), plan bounded-count, semua 13 file di bawah `apps/` dan `packages/` pada diff, seluruh code review track dan bukti security yang disebutkan, katalog backend/frontend, checklist code review dan security review, OWASP, serta testing policy. Memeriksa BR7–BR12 dan AC12–AC27 terhadap implementasi dan test; `total_capped` berjalan dari kontrak bersama ke API dan UI. Filter search/email terikat batas 100 karakter; count tanpa filter teks memakai take 10.001, sedangkan filter teks mempertahankan plan trigram. Tidak menemukan test yang dilemahkan; GET list memiliki 401/403 dan endpoint POST clean memiliki 401/403. Integrity skenario: idempotency n/a karena perubahan utamanya read-only; race tidak ditemukan pada list, kedua query memakai `where` yang sama dan berjalan paralel; N+1 tidak ditemukan, service menjalankan dua query tetap tanpa loop. Module docs dan plan sesuai implementasi yang diperiksa, termasuk keputusan N5 dan tampilan capped di semua `take`.

### Coverage (owasp.md)
- Idempotency: n/a — tidak ada mutasi stock, uang, atau dokumen pada bounded list.
- Race conditions: not found — list hanya membaca; tidak ada state transition atau conditional write baru.
- N+1: not found — service memakai `findMany` dan `count` sekali dalam `Promise.all`, tanpa query per row.
- A01 Access control / API1 / API5 / API7: found — F1, test 401/403 status endpoint hilang; route tetap memakai `requirePerm`. Tidak ada SSRF atau scope baru; tenant n/a (S09).
- A02 Misconfiguration / API8: not found — tidak ada perubahan CORS, headers, body limits, atau route publik.
- A03 Supply chain: n/a — tidak ada dependensi berubah.
- A04 Cryptography: n/a — token, secret, password, dan cookie tidak berubah.
- A05 Injection: not found — filter memakai Prisma parameter binding dan urutan sort adalah konstanta; tidak ada SQL mentah baru.
- A06 Insecure design / API6: not found — tidak ada alur bisnis baru; count dibatasi atau memakai jalur trigram sesuai keputusan BR8.
- A07 Authentication / API2: not found — permission route tetap ada dan tes 401/403 list serta clean POST ada; F1 khusus endpoint status clean.
- A08 Data integrity: not found — bounded-list diff tidak menambah jalur mutasi atau penghapusan.
- A09 Logging and alerting: not found — tidak ada logging atau data log baru; tidak ada perubahan alerting.
- A10 Exceptional conditions: not found — tidak ada error-path baru pada service list; endpoint status tetap memvalidasi permission.
- API3 Object properties: not found — `total_capped` dihitung server dan tidak diterima dari request; row DTO tetap.
- API4 Resource consumption: not found — `take` tetap maksimum 500, page window tetap maksimum 10.000, string search/email maksimum 100; filtered count mengikuti keputusan N5 dan bukti plan.
- API9 Inventory: not found — tidak ada route baru; daftar API tetap.
- API10 Third-party APIs: n/a — tidak ada panggilan API pihak ketiga.

Limitations: Tidak menjalankan test atau gate sesuai instruksi review. Tidak mengulang benchmark maupun EXPLAIN; bukti benchmark dan plan hanya dibaca. Tidak memeriksa runtime browser.

## Dispositions

- F1 (medium, S01/T02): **accepted**. Checked: `apps/api/src/modules/application/activity-log/activity-log.route.ts:31-34` puts `requirePerm("activity_log:clean")` on `GET /clean/:jobId`; `apps/api/src/test/activity-log/route.test.ts:161-172` tests only 404 and 200. The gap existed before this branch; the branch edits this test file, and the fix adds tests only (no behavior or rule change). Fix: be fix dispatch adds a 401 case without a token and a 403 case with a token without `activity_log:clean` (`is_system: false`).
