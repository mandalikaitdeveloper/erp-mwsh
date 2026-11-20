# DRP FG Grouping CODE review r1: review fixes and main merge (ERP)

- Reviewed commit: ERP `c45418b82` (fix diff `b159134b9..c45418b82` plus the remerge diff of `b159134b9`)
- Previous approval: ERP `b31e1ae00` (DRP `docs/reviews/2026-11-20-fg-grouping-code-merge-erp.md`)
- Builder: Claude Code, claude-opus-5-5
- Reviewer: codex CLI 0.169.0, model gpt-6-luna, effort high, `codex exec -s read-only` (user choice 2026-11-20)
- Prompt: `/tmp/drp-fg-grouping/prompt-code-r1.txt` (not committed)
- Result: APPROVED, 0 open high or medium

## Scope

- R1: pool-start P2028 to 503 `INTEGRATION_BUSY`; OpenAPI and README list the 503.
- R2: the group member read stops at the 5,000-member page budget; each later group sends its first row for `member_count`.
- R3: the group search is a UNION of two id sets, so `forecast_groups_name_trgm_idx` can serve the name branch.
- Merge of `origin/main` `d12bbc2e3` (PR #372): two test conflicts kept this branch's side; the auto-merged
  `integration-docs.content.ts` had duplicate `listOutlets` and `getOutlet` keys, and main's lines were kept.

## Reviewer reply

```text
Verdict: APPROVED  
Summary: [Certain] R1 hanya memetakan timeout saat transaksi mulai; R2 mempertahankan urutan dan batas response sambil menjaga `member_count`; R3 mempertahankan semantik pencarian. Resolusi merge mempertahankan pengecualian forecast group dan tidak menduplikasi key endpoint.

Findings:
- None

Coverage: `AGENTS.md`; `docs/product-context.md`; katalog backend, checklist `backend-code-review`, aturan frontend, dan seluruh baris `owasp.md`; service forecast group, helper Prisma, route, schema, tes service dan route, OpenAPI source dan bagian `/forecast-groups` 503 pada JSON; konten dokumentasi web; bukti security; diff perbaikan, diff remerge, catatan approval, dokumen modul dan tugas T4/T7. R2 diperiksa untuk batas 5.000 anggota, 3 MiB, 500 per section, grup kosong, `member_count` tepat, UNGROUPED terakhir, dan pencegahan anggota grup berikutnya masuk melewati batas. R3 diperiksa untuk grup cocok nama, anggota FG terhapus, `forecast_group_id` null, pola escape, dan tiga binding. R1 diperiksa untuk pemetaan P2028 dan rethrow error lain. Helper `withRowCounts` memulihkan transaksi lewat `finally`; tes membatasi hasil hingga 5.025 baris pada 25 grup dan akan gagal pada 12.500. Integrity: idempotency n/a karena GET; race tidak ditemukan dalam satu transaksi RepeatableRead; N+1 tidak ditemukan, maksimal empat query tanpa query per baris. OWASP: A01/API1/API5/API7 tidak ditemukan pada route; A02/API8, A03, A04, A05, A06/API6, A07/API2, A08, A09, A10, API3, API4, API9, dan API10 tidak menemukan masalah delta atau tidak berlaku karena perubahan read-only tanpa dependensi, rahasia, mutasi, unggahan, atau panggilan pihak ketiga; S09/tenant n/a.  
Limitations: Tes, gate, dan security scan tidak dijalankan sesuai instruksi; hasil yang disebut berasal dari bukti author, bukan eksekusi review ini.
```

## Candidate lessons

- None from the reviewer. The author recorded L198 (a test file edited while the baseline suite ran).
