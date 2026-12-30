# Frontend security review: Pisah Draft fills the rest (T1)

Plan: `docs/plans/2026-12-30-po-draft-split.md`. Self-review by the builder (FE). It never closes the CODE gate.

Scope: apps/web/src/features/purchase/po/split, apps/web/src/features/purchase/po/po-blocker-text.ts, apps/web/src/features/purchase/po/draft-action, range c2744d2159..HEAD
Skill: frontend-security-review
Findings: none
Remediation: none needed
Re-review: no fixes were needed
Status: PASS

## Checked, no issue

- Client trust (FF05, FS09): the filled rest and the maximum are help for the user only. The server still checks `keep + parts = ordered_qty` and answers 422.
- Request body: the same fields as before (`expected_version`, `kind`, `parts`, `keep`, `reason`, key). No total, status, or owner is sent.
- Authorization (FS01): the route guard and `DraftActionFrame` did not change.
- Idempotency (FS10, FS12): the outcome layer did not change. The inputs stay disabled while a send runs or its answer is unknown.
- Rendering (FS03): the message of the server renders as React text. No raw HTML.
- Tokens, env, redirects, URL data, dependencies: not touched.
