# Frontend security evidence — po-number-six-digits

Skill: frontend-security-review
Scope: apps/web/src/features/purchase/po/components/actions, apps/web/src/test/purchase/po
Findings: none
Remediation: not needed
Re-review: `bun run check:security -- --base 3aa2fd71491953c16460e02b82911adfdbc05de2 --head HEAD` → `security-quality: PASS (30 changed files, 1 security scope(s))`
Status: PASS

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
