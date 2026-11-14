# Plan review r2: sop-review-findings

Reviewed commit: `1c24a7abb` · Reviewer: Codex CLI 0.166.0, `gpt-6-luna`, effort high, `codex exec -s read-only` · Author: Claude Code (`claude-opus-5-5`)

## Reviewer reply

Verdict: REVISE  
Summary: [Certain] T3 mengharapkan 429, tetapi middleware melewati semua rate limit saat tes memakai `NODE_ENV=test`.

Findings:
- id: F1
  severity: medium
  rule: S15
  path: docs/plans/2026-11-14-sop-review-findings.md:78
  evidence: T3 mengharapkan request keenam ke `POST /refresh` menghasilkan 429. Tes berjalan di `NODE_ENV=test`, tetapi [rate.limit.ts:111](/Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/apps/api/src/middleware/rate.limit.ts:111) langsung meneruskan request tanpa memeriksa limit. Skenario tes itu tidak dapat membuktikan limit berfungsi.
  fix: Tetapkan strategi tes yang menjalankan pemeriksaan limiter meski di lingkungan tes. Pastikan lima request pertama lolos dan request keenam mendapat 429.

Coverage: AGENTS.md, CLAUDE.md, docs/product-context.md, plan lengkap, review r1, discovery §5, testing policy, README forecast/QC handover/FG, kode rate limiter dan exchange rate, katalog backend/frontend terkait, serta checklist auth, code review, dan security review.

### Coverage (owasp.md)
- Idempotency: not found — T5 mengubah batching; plan mempertahankan tes idempotensi handover yang ada.
- Race conditions: not found — T5 mempertahankan penguncian dan tes race handover yang ada.
- N+1: not found — plan mencatat loop yang terdampak dan merencanakan batching serta chunking.
- A01 Access control / API1 / API5 / API7: not found — GET memakai pengecualian S01; POST refresh tetap berizin; tidak ada URL dari input pengguna.
- A02 Misconfiguration / API8: not found — tidak ada perubahan konfigurasi transport atau batas body.
- A03 Supply chain: n/a — tidak ada perubahan dependensi.
- A04 Cryptography: n/a — tidak ada perubahan token, secret, atau penyimpanan kredensial.
- A05 Injection: not found — plan memakai batching SQL; query aktual menunggu review kode.
- A06 Insecure design / API6: found — F1: tes limit tidak dapat membuktikan pembatasan request.
- A07 Authentication / API2: not found — autentikasi tidak berubah.
- A08 Data integrity: not found — T0 menambahkan constraint periode database.
- A09 Logging and alerting: not found — logging tidak berubah.
- A10 Exceptional conditions: not found — loader menangani 503 dan meneruskan error lain.
- API3 Object properties: n/a — kontrak wire tidak berubah.
- API4 Resource consumption: found — F1: tes limit tidak dapat membuktikan pembatasan request.
- API9 Inventory: not found — T11 memperbarui Postman collection dan dokumentasi API.
- API10 Third-party APIs: n/a — tidak ada perubahan konsumsi API eksternal.

Limitations: Saya tidak memverifikasi bahwa isi rencana terikat pada commit `1c24a7abb`; instruksi melarang `git`. Modul exchange rate belum tersedia, sesuai rencana. Tes dan gate tidak dijalankan sesuai instruksi.



## Dispositions

- F1 accepted. Confirmed at `apps/api/src/middleware/rate.limit.ts:111`. N7 makes the T3 429 test switch `env.NODE_ENV` to `production` in a try/finally, as `apps/api/src/test/middleware/rate.limit.test.ts:57-60` does, and stubs the BI fetch.
