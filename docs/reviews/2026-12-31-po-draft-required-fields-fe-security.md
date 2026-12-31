# Frontend security review: PO draft form leads the buyer to each unfilled field (T1, T2)

Plan: `docs/plans/2026-12-31-po-draft-required-fields.md`. Self-review by the builder (FE). It never closes the CODE gate.

Scope: apps/web/src/features/purchase/po, apps/web/src/hooks/use-focus-first-error.ts, apps/web/src/features/qc, range a18225ca55..HEAD
Skill: frontend-security-review
Findings: none
Remediation: none needed
Re-review: checked again after the CODE review fix (`eb1c21f8b1`); it only makes the alert stricter about number texts. `security-quality: PASS (28 changed files, 1 security scope(s))`
Status: PASS

## Checked, no issue

- Client trust (FF05, FS09): `liveBlockers` only hides alert rows and opens the submit button. The submit saves first; the server gate `findMissingFields` still answers 422 `PO_INCOMPLETE`. The form check is not weaker.
- Request body: no field was added, removed, or changed. A refused save sends no request (browser check: 0 writes); an accepted save sends one PUT.
- Authorization (FS01): the route guard, `canOrder`, `canPublish`, and the act-as rule did not change.
- Idempotency (FS10, FS12): the submit still runs on the outcome layer. The lock of `useDraftAction` still covers validation to the last answer.
- Rendering (FS03): messages render as React text. No raw HTML and no URL from user data.
- Errors (FS06): the toast shows a message of the form schema or a fixed Indonesian text.
- QC: only the import path of the focus hook changed; its new third argument is optional.
- Tokens, env, redirects, URL data, dependencies: not touched.
