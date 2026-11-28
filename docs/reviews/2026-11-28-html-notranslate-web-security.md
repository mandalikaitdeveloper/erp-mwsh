# Frontend security evidence — html notranslate

Skill: frontend-security-review
Scope: apps/web/src/app/__root.tsx, apps/web/src/test/layout/root-notranslate.test.ts (diff 0a758556e..HEAD, task T1)
Findings: none. The change adds two static attributes on `<html>` (`lang="id"`, `translate="no"`) and one static meta tag (`name="google"`, `content="notranslate"`). No user input, token, permission, request, redirect, or HTML sink is involved.
Remediation: none needed.
Re-review: checked on the T1 commit `f00d84dc9`. `bun run --cwd apps/web test:logic src/test/layout`: exit 0 (10 files, 219 tests). `tsc --noEmit` in `apps/web`: exit 0. Live check on `/inventory/fg` (vite dev :3011): the attributes and the meta tag are present, and no page error appears. `bun run check:security -- --base 0a758556e --head HEAD`: `security-quality: PASS (4 changed files, 1 security scope(s))`.
Status: PASS

## Frontend Security Review — html notranslate

Entry points reviewed: 1
- root document shell `RootDocument` and the root `head()` meta list in `apps/web/src/app/__root.tsx`

### Coverage (owasp.md)
- Access control (FS01): n/a: no route guard, `<Can>`, or sidebar item changes.
- Token storage and refresh: n/a: no change to `apiFetch`, the jotai store, or cookies.
- Redirect safety (`next`): n/a: no navigation code changes.
- XSS / print HTML: not found: all new values are string literals in JSX and in the meta list; no `dangerouslySetInnerHTML`.
- Env exposure (`VITE_`): n/a: no env read.
- Error leakage: n/a: no error handling changes.
- Client trust and integrity, idempotency: n/a: no request or mutation.
- Supply chain: n/a: no `package.json` or lockfile change; `bun audit` not needed.
- Side effect noted: users can no longer machine-translate the UI. This is the intended fix, not a security finding.
