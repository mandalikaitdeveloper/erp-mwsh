# Review — qc no destructive test, QA final review r1

- Reviewed SHA: d517d9687 (report commit; code head 6919fa684)
- Reviewer: codex gpt-6-luna, effort high (user choice 2026-12-23), two slices through Orca, detached worktree `loach-review`, clean after the review
- Author of the report: claude-opus-5-6
- Verdict: REVISE (3 medium)

## Disposition

| Finding | Severity | Decision | Fix |
|---|---|---|---|
| Slice 1 Q3: no test proves the visible form message of BB21 | medium | accepted | `7d0cf658c` adds the UI test; a mutation fails it |
| Slice 2 Q1: PENDING is for solo mode only | medium | accepted | the report states a result that `docs/qa/README.md` allows |
| Slice 2 Q2: the security evidence stops before the contract and migration commits | medium | accepted | `a4066ed09` re-reviews both tracks up to `7d0cf658c`, no findings |

In the QA report these findings are Q3, Q4, and Q5.

## Slice 1 (verbatim, `ctx_35703b60ed67`)

Verdict: REVISE
Summary: I reviewed BB10–BB21, BB23, and WB1–WB8 against their referenced tests and module rules. Most cited tests prove the claimed behavior, including stock movement, migration guards, sampling, and follow-up paths. BB21 overstates the web evidence for a visible form message, so the report needs a correction before approval.
Findings: Q3, medium, docs/qa/2026-12-23-qc-no-destructive-test.md:63, the cited web schema test only asserts that the card path maps to null; it does not assert a visible form message after the API returns 422, so BB21's actual result is not proved by its evidence, add a UI test that submits the refusal and checks the visible message or remove that claim and mark the evidence accurately.
Coverage: docs/qa/README.md; docs/modules/qc/special-test/README.md; docs/qa/2026-12-23-qc-no-destructive-test.md; apps/web/src/test/qc/incoming/incoming-special-test.test.tsx; packages/shared/src/qc/incoming/decision-calculation.test.ts; apps/api/src/test/qc/incoming/incoming.special-test-issue.test.ts; apps/api/src/test/qc/incoming/incoming.special-test-followup.test.ts; apps/web/src/test/qc/incoming/ba-hold-print.test.ts; apps/web/src/test/qc/incoming/quality-report-print.test.ts; apps/web/src/test/qc/incoming/incoming-decision-history.test.tsx; apps/api/src/test/purchase/po/po.reject-followup.test.ts; apps/web/src/test/purchase/po/po-reject-followups.test.tsx; apps/api/src/test/qc/incoming/incoming.final-decision.test.ts; apps/api/src/test/qc/incoming/incoming.full-inspection-quality.test.ts; apps/api/src/test/qc/incoming/incoming.full-inspection-result.test.ts; apps/web/src/test/qc/incoming/incoming-full-inspection-quality.test.tsx; apps/api/src/test/qc/incoming/incoming.full-inspection.routes.test.ts; apps/web/src/test/qc/incoming/incoming-full-inspection-move.test.tsx; apps/api/src/test/qc/issue/issue.service.test.ts; apps/api/src/test/qc/issue/issue.lot-place.test.ts; apps/web/src/test/qc/issue/issue-detail.test.tsx; apps/api/src/test/qc/incoming/incoming.special-test.routes.test.ts; apps/web/src/test/qc/incoming/incoming-decision-form.schema.test.ts; packages/shared/src/qc/incoming/incoming-decision.schema.test.ts; apps/api/src/test/qc/incoming/incoming.decision-view.test.ts; apps/api/src/test/migration/qc-no-destructive-test.migration.test.ts; apps/api/src/test/qc/incoming/incoming.full-inspection-quality.test.ts; apps/api/src/test/qc/incoming/incoming.full-inspection.routes.test.ts
Limitations: I did not run tests or a browser check; the task said read only, and the report records that no browser check was requested.

## Slice 2 (verbatim, `ctx_3180bfed6b48`)

Verdict: REVISE
Summary: Saya mencocokkan semua AC dan AB aktif, BB1/BB4/BB5/BB8/BB9, ledger, schema, migrasi, dan diffs yang diminta. Baris tes yang diminta cocok dengan test evidence, serta angka verify cocok dengan ledger terakhir. Ada dua temuan medium pada status laporan dan cakupan bukti security.
Findings:
- Q1, medium, docs/qa/2026-12-23-qc-no-destructive-test.md:6, Result memakai PENDING (reviews) dalam team mode, sedangkan docs/qa/README.md:62 membatasi PENDING untuk solo mode; ubah ke hasil yang diizinkan setelah review r2 dan QA selesai.
- Q2, medium, docs/qa/2026-12-23-qc-no-destructive-test.md:80-85, file BE menyatakan sumbernya f5f0cde7d dan FE mengidentifikasi commit T12/T13/fix; bukti itu tidak menetapkan cakupan commit branch sampai 6919fa684. Refresh kedua evidence record dengan review/re-review yang mengikat tepat ke head 6919fa684 dan menilai perubahan sesudah cakupan sebelumnya.
Coverage: docs/qa/README.md; docs/qa/2026-12-23-qc-no-destructive-test.md; docs/modules/qc/special-test/README.md, api.md, data.md; docs/plans/2026-12-22-qc-no-destructive-test.md; docs/reviews/2026-12-23-qc-no-destructive-test-be-security.md, docs/reviews/2026-12-23-qc-no-destructive-test-fe-security.md; packages/shared/src/qc/incoming/incoming-decision.schema.ts; apps/api/prisma/migrations/20261223090000_qc_no_destructive_test/migration.sql; referenced tests for BB1, BB4, BB5, BB8, and BB9; requested later-commit diffs.
Limitations: Saya tidak menjalankan tes atau browser check sesuai batas tugas; saya memeriksa isi file tes dan bukti tertulis saja.
