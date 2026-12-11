# PLAN review r1 — slice A — termin-tracking S1

- Reviewed SHA: 62d774e58
- Reviewer: codex (Orca structured worker), model gpt-6-luna, effort high
- Spec: /tmp/purchase-termin-tracking/spec-plan-A-r1.txt

## Reply

```text
Verdict: REVISE
Summary: [Certain] Saya membandingkan tugas contract dan backend S1 terhadap module docs, source files, dan aturan plan. Ditemukan cakupan verification yang hilang untuk AC13; detail serta bukti tercantum di bawah.

Findings:
- id: F1
  severity: medium
  rule: L007
  path: docs/plans/2026-12-11-termin-tracking-s1.md:44
  evidence: T4 migration verification menyatakan payment_status unchanged dan status recomputed by amount = 0 differences, sedangkan AC13 mensyaratkan PO tetap PARTIALLY_PAID ketika ada term PAID diikuti UNPAID. Karena test case yang disebut hanya satu payment/term skenario umum, tidak ada verifikasi eksplisit pinning legacy term order/status ini. Fungsi existing payment status mengandalkan paidCount dan term count (apps/api/src/modules/application/purchase/po/payment-term/payment-term.service.ts:28-30), sehingga skenario AC13 bisa gagal saat implementasi migrasi mengubah urutan/status.
  fix: Tambahkan kasus AC13 eksplisit di migration test verification: PO dengan term 1 PAID dan term 2 UNPAID harus tetap PARTIALLY_PAID, selain invariant jumlah/status umum.

Coverage: AGENTS.md; .agents/skills/feature-plan/SKILL.md (Task rules, Ownership rules, Checklist); .agents/skills/feature-plan/references/plan-checks.md; .agents/prompt-review.md §PLAN; docs/plans/2026-12-11-termin-tracking-s1.md T4–T12, N1–N6, Ownership; docs/modules/purchase/termin-tracking/{README.md,api.md,data.md,flow.md,ui.md}; apps/api/prisma/schema.prisma (enum/model); payment-term/*.ts; purchase-order.shared.ts; purchase-order.mapper.shared.ts; amend.service.ts; apps/api/scripts/test-parallel.ts; apps/api/package.json; named purchase/migration test paths.
Limitations: Tidak menjalankan test sesuai instruksi. Repo saat ini HEAD cocok 62d774e58; tidak memeriksa implementasi yang belum ada. ```

## Dispositions

- F1 (medium) — accepted. T4 Verification now names AC13 as its own migration case (term 1 `PAID`,
  term 2 `UNPAID` keeps `PARTIALLY_PAID`, one pinned LEGACY payment with the old actor and time) and an
  out-of-order case (term 2 paid after an unpaid term 1 stays paid and pinned).
