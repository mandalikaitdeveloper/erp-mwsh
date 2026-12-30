# Backend security review: Pisah Draft refusal (T2)

Plan: `docs/plans/2026-12-30-po-draft-split.md`. Self-review by the builder (BE). It never closes the CODE gate.

Scope: apps/api/src/modules/application/purchase/po/split, range c2744d2159..HEAD
Skill: backend-security-review
Findings: none
Remediation: none needed
Re-review: no fixes were needed
Status: PASS

## Routes reviewed: 2 (no route file changed)

`POST /purchase/po/:slug/split/preview` and `POST /purchase/po/:slug/split` keep their permission, validation, log, and lock steps.

## Checked, no issue

- Authorization and scope (S01, S05): the category check still runs before the lines are read, in the preview and in the write.
- Integrity (S10, BR12, BR19): the new refusal runs before the first write. `assertSaveRules` still runs inside the transaction, so a conflict with another PO stays refused. No path became more permissive.
- Data in the response: the message holds item names of the draft that the caller already reads. It no longer holds a slug of a rolled-back draft. A conflict with a real PO keeps the text of the shared rule.
- Queries (D09): no new query. The check reads the loaded lines, at most 100 lines and 11 drafts.
- SQL, uploads, jobs, secrets, SSRF, dependencies: not touched.
