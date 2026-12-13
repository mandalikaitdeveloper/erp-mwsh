# CODE review r2 (delta) — Amendment 1, track be — termin-tracking S1

- Reviewed SHA: c4d6bc9e7 (delta from 45c0a0608 through the feature merge 40fe1e9d8)
- Reviewer: codex exec -s read-only, gpt-6-luna, effort medium

```text
Verdict: REVISE
Summary: [Certain] Temuan replay (`ba F1`) dan pemetaan error (`ba F2`, `bb F1`) sudah ditangani. Tes guard baru melanggar L214 karena membuat trigger dan function pada tabel secara langsung; pembersihan `finally` tidak menjadikan perubahan skema sesuai aturan.

Findings:
- id: F1
  severity: medium
  rule: L214, D04
  path: apps/api/src/test/purchase/po/payment/payment.service.test.ts:606
  evidence: Tes menjalankan `CREATE FUNCTION` dan `CREATE TRIGGER` pada `purchase_order_changes`, lalu menghapusnya setelah pemanggilan service. L214 melarang perubahan tabel atau constraint secara manual, termasuk di database tes; `finally` tidak mengubah cara perubahan itu dibuat. Pemanggilan `$executeRawUnsafe` juga melanggar D04.
  fix: Hapus probe yang membuat trigger/function secara manual. Uji pemetaan melalui helper pure yang menerima error dan memastikan hasilnya 409 `PAYMENT_TOTAL_EXCEEDED`; service sendiri sudah menangkap hasil helper pada jalur transaksi.

Coverage: `delta.diff`; `docs/reviews/2026-12-11-termin-tracking-code-a1-be-r1.md`; `.agents/skills/backend-dev-flow/references/rules.md`; `.agents/skills/backend-dev-flow/references/rules/testing.md`; `.agents/skills/orchestrator/references/worker-spec.md`; `apps/api/src/modules/application/purchase/po/payment-term/payment-term.service.ts`; `apps/api/src/test/purchase/po/payment/payment.service.test.ts`; `apps/api/prisma/migrations/20261211180000_po_payment_first_term/migration.sql`; `apps/api/prisma/schema.prisma`

Limitations: Tes tidak dijalankan sesuai instruksi. `team:whoami` gagal karena `origin/main` tidak terjangkau. Paralelisme aktual dan keberhasilan cleanup tidak diuji.```

## Dispositions

- F1 (medium, L214, D04) — accepted. Remove the probe that creates a trigger and a function in the test database. Put the error mapping in one pure helper (guard error → 409 `PAYMENT_TOTAL_EXCEEDED`), call it from the service catch, and unit-test the helper with the real Postgres error shape (code 23514 and the guard message). The migration test of T25 proves the guard itself (AC3b).
