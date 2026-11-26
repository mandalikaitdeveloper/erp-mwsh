# Frontend security evidence — po-number-six-digits

Skill: frontend-security-review
Scope: apps/web/src/features/purchase/po/components/actions, apps/web/src/test/purchase/po
Findings: none
Remediation: not needed
Re-review: `bun run check:security -- --base 76ac92655847451c7711e109da6081450fc4e28c --head HEAD` (HEAD `8699811e7`) → `security-quality: PASS (61 changed files, 2 security scope(s))`
Status: PASS

## QA findings

| Finding | Severity | Disposition | Commit |
| --- | --- | --- | --- |
| Q3: the "Ringkasan" box showed a partial manual number (`PO-202610-1234`) while the field refused it | low | Fixed in `poNumberChange`: the change shows the `PO-YYYYMM-…` prefix until six digits. UX only; no new request, field, or payload. No security impact | `8699811e7` |

## Review basis

- Diff reviewed: `git diff 960340209..HEAD -- apps/web` (commit `ff9724d28`, T12).
- Changed production code: the manual PO number input (`maxLength` 6, digit filter to 6), the client
  check `/^\d{6}$/` with the field error, and one comment in `amend-form.ts`.
- No new `apiFetch` call, no Web Storage, no token handling, no `dangerouslySetInnerHTML`, no redirect,
  no `import.meta.env` value, and no new route or permission check.
- Authorization: the amend drawer opens only behind `canAmend` (`po-detail.tsx`, `poPermission(category, "amend")`). The backend `requirePerm` is the authority for `PATCH .../amend`; it is not part of this diff.
- Client trust (FS09): the 6-digit check is UX only. The server must enforce the format and the
  month match (BR6, AC11). Verify after the `be` track merge.
- Idempotency (FS10): the amend schema (`packages/shared/src/purchase/po/amend/`) has no
  `idempotency_key`. FS10 does not apply to this mutation in this diff.
- Personal data in URLs (FS11): none added.
