# Code review BE r1 — outlet inventory view

- Reviewed commit: `de22e407`
- Reviewer: Codex CLI `codex exec -s read-only -m gpt-6.1-sol`
- Exit: 0

```text
Verdict: APPROVED
Ringkasan: Implementasi backend pada de22e407 sesuai dengan spec dan plan Tasks 3–8. Tidak ada temuan high/medium; ada satu ketidaksesuaian low pada dokumentasi dan key pembersihan test limiter.

Findings:
- id: F1
  severity: low
  path: apps/api/docs/application/outlet/stock/README.md:24
  evidence: Dokumentasi menyebut kuota per connection IP dan berbagi kuota melalui NAT. Namun, rateLimitIdentity memakai `account:${claims.sub}` untuk Bearer token valid. Test `stock.routes.test.ts:78` juga membersihkan key `127.0.0.1`, bukan key akun yang digunakan. Hook global flushRedis membatasi dampak residu tersebut.
  fix: Dokumentasikan kuota per akun. Sesuaikan dokumentasi integrasi dan security evidence. Gunakan `account:${TEST_STAFF_ID}` untuk pembersihan key test.

Coverage: Spec dan plan penuh; seluruh perubahan dalam 14 file pada diff yang ditentukan, termasuk tiga file test, dokumentasi, Postman, dan security evidence. Pemeriksaan mencakup as-of, isolasi lokasi warehouse, soft-delete, agregasi qty, pencarian literal, sort/paginasi, validasi, RBAC, respons, dan limiter. Checklist SOP, testing-policy, serta empat skill wajib diterapkan.

Limitations: Test dan gate tidak dijalankan sesuai instruksi. Hasil 138 pass, gate exit 0, dan security PASS merupakan bukti author. Track FE, performa pada data produksi, dan integrasi seluruh branch tidak diverifikasi.```

## Disposition

- **F1 — accepted.** Verified at `apps/api/src/middleware/rate.limit.ts:59-69`: a valid Bearer token uses `account:${claims.sub}`. Fix dispatch to the BE executor (ctx_a001b7882ffd) corrected README, frontend-integration, the 429 test key, and the evidence wording in `ea330d96`.
