# Design review r12 — wo-single-approval

Reviewed commit: 76ef19de · Reviewer: codex-cli 0.163.0 · Model: gpt-6-luna · Effort: high · Mode: read-only

Verdict: REVISE
Summary: [Certain] Kontrak error amend belum mencantumkan beberapa kode yang sudah dipakai. AC16 juga belum menetapkan sinyal `replayed: true` yang diwajibkan T08.

Findings:
- id: F1
  severity: medium
  rule: H01
  path: docs/modules/purchase/wo-single-approval/api.md:49-57
  evidence: Tabel amend tidak mencantumkan error 400 `PAID_PAYMENT_TERM_LOCKED`, `PAID_PAYMENT_TERM_AMOUNT_LOCKED`, `AMEND_TOTAL_BELOW_PAID`, `PAYMENT_TERMS_TOTAL_MISMATCH`, dan `PAYMENT_TERMS_EXCEED_TOTAL` yang dilempar di `apps/api/src/modules/application/purchase/po/amend/amend.utils.ts:49-82`. Tabel juga hanya mencatat `PURCHASE_EXCHANGE_RATE_CHANGED`, padahal `amend.service.ts:63-69` dapat mengembalikan `PURCHASE_EXCHANGE_RATE_UNAVAILABLE`.
  fix: Lengkapi tabel dengan kode, status HTTP, dan kondisi untuk semua error amend yang ada.
- id: F2
  severity: medium
  rule: T08
  path: docs/modules/purchase/wo-single-approval/README.md:110
  evidence: AC16 menguji replay dan efek tunggal, tetapi tidak mensyaratkan hasil `replayed: true`. T08 mewajibkan pemeriksaan itu. Pola kandidat yang ada mengembalikan penanda tersebut dari service (`candidates.service.ts:86-104`) agar controller melewati log aktivitas kedua (`candidates.controller.ts:42-45`).
  fix: Tetapkan hasil internal service `{ data, replayed }` dan minta AC16 menguji `replayed: true` saat replay.

Coverage: `AGENTS.md`, `CLAUDE.md`, `docs/product-context.md`; lima dokumen target; hierarki purchase; legacy business-flow §§2, 4, 5, 6; backend dan frontend rule catalogs; review r1–r11 dan disposisinya; klaim Codebase findings pada semua path yang diminta; completeness, bulk, lock order, idempotensi, status, permission, dan SOP decisions.
Limitations: Tidak menjalankan test atau gate sesuai instruksi. Implementasi perubahan desain belum ditinjau.

## Dispositions

- F1 accepted: amend rows add the five `amend.utils.ts:49-82` codes and `PURCHASE_EXCHANGE_RATE_UNAVAILABLE` (all `BadRequestError`, 400).
- F2 accepted (T08): the service returns `{ data, replayed }`; the controller skips the activity log on replay; AC16 asserts `replayed: true`.
