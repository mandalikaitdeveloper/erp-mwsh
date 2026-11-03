# Security evidence — stock-import-template (frontend)

Skill: frontend-security-review
Scope: apps/web/src/features/inventory/rm/stock/import, apps/web/src/features/inventory/fg/stock/import
Tier: Bug tier, Fast security check (`docs/ai-development-flow.md` §2.1), branch `bugfix/stock-import-wide-format-fe`, diff `95f2a1ae..HEAD`.

Entry points reviewed: 2
- `rm/stock/import/import.service.ts` `downloadTemplate` → `GET /inventory/rm/stock/import/template` through `apiFetchBlob`.
  `use.import.ts` mutation saves the blob as `template-import-stok-rm.csv`.
- `fg/stock/import/import.service.ts` `downloadTemplate` → `GET /inventory/fg/stock/import/template` through `apiFetchBlob`.
  `use.import.ts` mutation saves the blob as `template-import-stok-fg.csv`.
- `components/steps/upload.tsx` (RM, FG): new outline button and static hint text.

Findings: none

Checked, no issue:
- Three permission layers (FS01): the button sits inside the import wizard, which is already behind the route guard.
  The `<Can>` and route guard are UX only. The backend `requirePerm` on the template route is the authority (be track).
- Token storage (FS02): no token, cookie, or Web Storage access added. `apiFetchBlob` uses the existing bearer and refresh flow.
- Client trust: the path and the file name are constants. No user input reaches the URL, the header, or the file name.
  No query string, so no personal data in the URL.
- Download handling: `downloadTableReportCsv` creates an object URL, clicks an anchor, and revokes the URL in `finally`.
  The blob is never rendered as HTML. No `dangerouslySetInnerHTML`, no `window.open`.
- Error leakage: failures go to `FetchError` and `errorAtom`. The text comes from `ApiClientError.message`, rendered as text.
- Double submit: the button is disabled while the mutation is pending. The action is a read-only GET, so there is no idempotency key.
- Env and dependencies: no `VITE_` variable and no dependency change.

Coverage (owasp.md):
- Broken access control: UX gate only; backend is authority. Injection and XSS: none (constants and static text).
- Sensitive data: none stored client side. Vulnerable components: no dependency change.

Remediation: not needed

Re-review: `bun run check:security` → `security-quality: PASS (33 changed files, 2 security scope(s))` on 122682e4.

Status: PASS
