# CODE review r1 — branch S4, slice c1 — termin-tracking S4

- Reviewed SHA: 0f91210de (base 861dfa368)
- Reviewer: codex exec -s read-only, model gpt-6-luna, effort medium
- Spec: /tmp/purchase-termin-tracking-s2s4/code/branch-s4-r1/spec-c1.txt; diff /tmp/purchase-termin-tracking-s2s4/code/branch-s4-r1/c1.diff; git status before and after: unchanged

## Reply

```text
Verdict: BLOCKED  
Summary: [Certain] Diff yang tersedia hanya memuat migration, model, enum, dan schema test; implementasi fan-out, endpoint, UI, dan tes AC yang disebut dokumen tidak tampak di slice ini. Saya tidak dapat memastikan cakupan branch S4 atau menyelesaikan review kode penuh dari diff tersebut.

Findings:
- id: F1
  severity: high
  rule: T01, T02, T11
  path: docs/modules/notification/README.md:75
  evidence: Dokumen menyebut tes service untuk AC37–AC41, AC45, AB4, dan AB6. Diff yang tersedia hanya memuat migration test dan shared schema test; tidak memuat tes service atau route untuk perilaku tersebut. Akibatnya, recipient fan-out, replay, act-as, scope baca, dan mark-read lintas akun belum terbukti.
  fix: Sertakan file implementasi serta tes service/route yang membuktikan setiap kriteria dan abuse case dalam slice yang direview.
- id: F2
  severity: medium
  rule: D11, T04
  path: apps/api/src/test/migration/notifications.migration.test.ts:1
  evidence: Migration test memakai koneksi `pg.Client` langsung dan memeriksa constraint/index, tetapi tidak membuktikan query plan atau kontrak migration lain yang diminta kebijakan tes migration. Saya tidak menjalankan tes sesuai instruksi.
  fix: Pastikan suite migration disposable `_test` mencakup query plan dan kontrak yang diwajibkan; sertakan hasil gate yang sudah dijalankan.

Coverage: `/tmp/purchase-termin-tracking-s2s4/code/branch-s4-r1/c1.diff`; `apps/api/src/test/migration/notifications.migration.test.ts`; `packages/shared/src/me/notification/notification.schema.ts`; `packages/shared/src/me/notification/notification.schema.test.ts`; `apps/api/prisma/migrations/20261211190100_notifications/migration.sql` (diff); `apps/api/prisma/schema.prisma` (hunk pada diff); `packages/shared/src/enums.ts` (hunk pada diff); `.agents/skills/backend-dev-flow/references/rules.md`; `.agents/skills/backend-code-review/SKILL.md`; `.agents/skills/backend-security-review/SKILL.md`; `docs/conventions/testing-policy.md`; `docs/modules/notification/README.md`; `docs/modules/notification/data.md`; bagian BR31–BR32, AC37–AC41, AC45, AB4, AB6, A14–A16 dalam `docs/modules/purchase/termin-tracking/README.md`.

Limitations: [Certain] Diff yang diberikan berakhir pada shared notification schema; implementasi API, helper fan-out, frontend, evidence security, dan file lain yang mungkin termasuk slice tidak dapat diperiksa dari diff tersebut. `git diff --name-only` gagal karena sandbox menolak pembuatan cache Xcode. Saya tidak menjalankan tes atau perintah yang menulis.
```

## Dispositions

- Verdict BLOCKED with F1 rejected — slicing artifact, not a defect: slice c1 holds only the contract (prisma, shared, migration
  tests). The fan-out, routes, and their tests are in slice c2 of the same round: `apps/api/src/test/purchase/po/payment/payment.notification.test.ts`
  (AC37, AC40, AC41, A14, A15, chunking) and `apps/api/src/test/me/notification/notification.routes.test.ts` (AC39, AC45, AB4, AB6,
  idempotent and parallel mark read). Slice c2 reviewed them.
- F2 (medium) accepted: docs/conventions/testing-policy.md:17 asks migration contracts AND query plans. ARC adds an index plan
  test for the bell list (account_id, created_at DESC, id DESC) and the unread count (partial index WHERE read_at IS NULL), on the
  pattern of `apps/api/src/test/migration/purchase-index-plans.test.ts`.
