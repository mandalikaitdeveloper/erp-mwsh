# Review — qc no destructive test, CODE branch r3

- Reviewed SHA: 7d0cf658c (delta from 6919fa684, `apps` and `packages`)
- Reviewer: codex gpt-6-luna, effort high (user choice 2026-12-23), Orca `ctx_01debd095fce`, detached worktree `loach-review` at 47c008f03, clean after the review
- Verdict: APPROVED (0 findings)

## Reply (verbatim)

Verdict: APPROVED
Summary: [Certain] The added AB13 test uses the real decisionPathMapper and showQCApiError path, and its mock matches the API 422 response shape. The assertions cover root placement, absence from the standard field, dialog retention, enabled save, preserved visual and special-test entries, and one submit.
Findings: None
Coverage: apps/web/src/test/qc/incoming/incoming-special-test.test.tsx; apps/web/src/features/qc/incoming/incoming-decision-forms.ts; apps/web/src/features/qc/qc-form.ts; apps/web/src/features/qc/incoming/use.incoming-decision-form.ts; apps/web/src/lib/utils/error.ts; apps/web/src/lib/api.ts; apps/api/src/test/qc/incoming/incoming.special-test.routes.test.ts; apps/api/src/middleware/error.handler.ts; apps/api/src/lib/errors.ts
Limitations: Tests were not run because this was a read-only review.
