---
name: frontend-security-review
description: 'Security gate for apps/web (TanStack Start + PASETO Bearer) after the track tasks pass their Verification; its evidence scan runs after commit. Checks the three permission layers against the backend requirePerm, token storage (in-memory access token, httpOnly refresh cookie, no Web Storage), the jotai store on the server, the refresh and 401/429 contract, redirect safety for next, XSS and print HTML escaping, VITE_ env exposure, error leakage, client-trust and integrity (no owner, status, or totals as authority, idempotency_key lifecycle, no personal data in URLs), uploads and downloads, and bun audit; then writes the evidence file that check:security reads. Use when a frontend feature is done, when auth, tokens, redirects, guards, or env vars changed, or for "aman tidak?" about apps/web, "security review frontend", "cek XSS", "audit halaman", "double submit".'
---

# Frontend Security Review (Gate)

On the Standard and Full tiers this is a **fixed gate**: run it, record the findings, give each
finding its disposition, and fix the accepted ones. The gate does not wait for the user. It stops
only for a blocker of `docs/ai-development-flow.md` §5, for example a high finding the fix cannot
close. Team mode: the builder of each position reviews its own work first, and the QA position runs
the final review of the whole branch (`docs/team.md`).
Fast tier: the same checklist runs as the Fast security check (`docs/ai-development-flow.md` §2.1); it stops only for a high or medium
finding.

Position in the flow: route + forms + UI + auth tasks, after each task passes its `Verification` →
**security review** → code review → verify (flow §3, `feature-execute` §4). Rules: FS01–FS12, FA02, FA07, FD03, FF05, FF07, FF08
(`../frontend-dev-flow/references/rules.md`).

The backend is the authorization boundary (`requirePerm` on every route, `backend-auth`). S01
has two exceptions: authenticated-only routes under `me/` and the global lookup read lists. This
gate covers what exists only in the browser: the token and the session bootstrap, what the
page stores and renders, redirects, and what the client sends as an authority.

Three facts drive most findings:

- **The API is public to the browser.** Anyone with a valid token can call every `/api/app/*`
  route directly. Route guards, `<Can>`, hidden buttons, and the sidebar protect nothing.
- **Anything in the bundle or in Web Storage is readable.** Every `VITE_*` value ships to every
  visitor. Any XSS reads `localStorage`, `sessionStorage`, and non-httpOnly cookies.
- **Anything the browser sends can be forged.** Hidden inputs, disabled fields, totals in
  state, and the order of requests are under the user's control.

## Scope

Review the changed files plus the services, hooks, routes, and auth files they use. List them
first:

```bash
git diff --name-only origin/main...HEAD -- apps/web/src
grep -rnE 'apiFetch|apiFetchBlob|requirePermission|<Can|localStorage|sessionStorage|navigate\(|window\.location|dangerouslySetInnerHTML|import\.meta\.env' \
  apps/web/src/features/<module> apps/web/src/app/\(application\)/<module>
```

For each mutation, read the whole chain: component → `useForm<X>` / `useAction<X>` →
`<feature>.service.ts` → the backend route (`validate(...)`, `requirePerm(...)`). On an `fe`
track worktree before the `be` merge, the route may not exist yet: check the service against the
planned route in `docs/modules/<module>/api.md` or the plan, and mark the route-side items
"verify after merge". The whole-branch CODE review after the merge (`orchestrator` O7, or
`feature-execute` §4 → Whole-branch CODE review) checks them against the real routes.

## Checklist

### 1. Authorization (FS01) — details in `frontend-auth` Checklist B

- [ ] Every new or changed screen has all three UI layers: route `beforeLoad` with
      `requirePermission(context.store, PERMISSIONS.<module>.<key>)`, `<Can perm={...}>`
      around every write control, and `perm:` on its `sidebar.config.ts` entry. A missing layer
      means read-only users see pages or buttons that always 403.
- [ ] Every permission key comes from `PERMISSIONS` (`@/shared/permissions`); no raw string.
- [ ] The matching backend route calls `requirePerm(...)` with the same key, also on sub-routes
      (preview, status, export). The UI layers are not the boundary. Before the `be` merge,
      compare with the key in `api.md` or the plan and mark the item "verify after merge".
- [ ] No new super-admin logic inline: every bypass derives from `isSuperAdminAtom`.

### 2. Tokens and session (FS02, FA07)

- [ ] The access token lives only in `accessTokenAtom` (memory). The refresh token lives only
      in the httpOnly `REFRESH-TOKEN` cookie. Neither goes to `localStorage`,
      `sessionStorage`, a URL, a log, or a query key.
- [ ] Session survival after reload uses only `resolveAuthToken` (`auth.guard.ts`). No new
      persistence layer "for F5".
- [ ] `useLocalStorage` (`@/hooks/use-local-storage`) holds non-sensitive UI state only.
- [ ] Server code never writes a token or a user into `jotaiStore` (one instance per process).
      New guards follow the `if (!isServer)` pattern of `resolveAuthToken`.

### 3. Transport and auth errors (FS07, FS08, FD03)

- [ ] Every API call goes through a service and `apiFetch` / `apiFetchBlob` (FA02). No new
      `fetch` with its own `Authorization` header outside `auth.service.ts`.
- [ ] 401 → refresh once → retry once (`requestWithAuth`). No per-component refresh call, no
      loop.
- [ ] 429 from `/api/auth/refresh` is not an invalid session: no session clear, no silent
      logout (`api.ts`, `auth.guard.ts`, `/login?notice=rate_limited`).
- [ ] 403 `Account is not active` clears the session and goes to `/login?notice=inactive`; a
      permission 403 never logs the user out.
- [ ] The query client still skips retries for 401 / 403 / 429 (`@/lib/query`).
- [ ] No cookie-only authentication for `/api/app/*` without CSRF review (FS07).

### 4. Env and bundle (FS05)

- [ ] No secret in `import.meta.env.VITE_*`. Allowed public values are the ones in
      `apps/web/.env.example`. A new `VITE_*` value is public by design and is added there.
- [ ] Server-only values (`API_URL`) are read per call through `backendOrigin()`, never in
      client code.

### 5. Rendering untrusted content (FS03)

- [ ] No `dangerouslySetInnerHTML`. DOMPurify is not installed; adding HTML rendering needs a
      sanitizer with an allowlist in the same change.
- [ ] Print HTML builders (`*-print.ts`, `@/lib/utils/print-report`) pass every interpolated
      value through `escapeHtml`, including names, notes, and addresses typed by other users.
- [ ] `href` and `src` built from user data are checked for `http:` / `https:`. External links
      with `target="_blank"` have `rel="noopener noreferrer"`.
- [ ] No `eval`, `new Function`, or a string passed to `setTimeout`.

### 6. Redirects (FS04)

- [ ] Every `next` value and every redirect target from a search param passes the
      same-origin relative check from `login-form.tsx`:
      `next.startsWith("/") && !next.startsWith("//") && !next.startsWith("/login")`.
- [ ] No `window.location.assign(...)` or `navigate(...)` with an unchecked user value.

### 7. Errors (FS06)

- [ ] No component renders `error.stack`. Unknown errors show a generic Indonesian message.
- [ ] `console.*` calls do not print tokens, cookies, or full request or response bodies.
- [ ] Error toasts show `ApiClientError.message` (backend text) or a generic message, never an
      internal object dump.

### 8. Client trust and integrity (FF05, FS09, FS10, FS11, FS12)

- [ ] Form validation is UX only. Every mutation still handles its error response (FF05).
- [ ] No owner, role, permission, approval status, or computed total goes to the API as an
      authority. Browser totals are display only; the response is the saved value (FD09).
- [ ] Hidden inputs, `disabled` or `readOnly` fields, and hidden buttons protect nothing. A
      value the user may not change is not in the request body.
- [ ] Every mutation whose shared request schema has `idempotency_key` sends one: a new key per
      dialog open, a new key when the payload changes, a reset after success
      (`useFormFGStockAdjust`); while an outcome is uncertain the key stays (FS12). A key per click or per
      `mutate` call is a finding. Build the
      body from user input and fixed values only, never `new Date()` per render (L035).
- [ ] A disabled submit button is not double-submit protection. The backend check is.
- [ ] A write on the outcome layer (FS12) never sends a new key for a command whose first attempt may have
      committed: the form stays read-only while uncertain; a resend reuses the key and payload; only the listed
      post-replay codes unlock the form. The identity is read at each send, so a resend never goes out as
      another account (the backend scopes the key per actor). A refresh failure never shows as a failed save.
- [ ] Search params, path segments, and query keys hold ids, slugs, filters, sort, and paging
      only. No names, phone numbers, emails, or addresses in a URL (FS11).
- [ ] Destructive actions go through `ConfirmDialog` and an action hook (FF08). Posted or
      locked records offer no edit or delete control unless the backend allows it.

### 9. Uploads and downloads

- [ ] File inputs are hidden and triggered by a shadcn `Button` (DS-N03). The upload goes
      through a service with `formData`; the backend limits size and type.
- [ ] The file name from the client is never used as a path or a storage key in the browser.
- [ ] CSV exports come from a backend endpoint as a `Blob` (`apiFetchBlob` in a service, then
      `useActionTableReport` in `@/hooks/use-table-report-actions`). The backend owns the
      export permission and formula escaping. `exportToCSV` (`@/components/ui/table/export`)
      builds CSV in the browser with quote escaping only and no formula guard; no feature uses
      it today. A new use of it is a finding.

### 10. Dependencies

- [ ] New packages: `bun run check:audit` has no high or critical advisory. No package duplicates an
      existing one (UI kits, HTTP clients, date, state, form, or table libraries).

## Report format

```markdown
## Frontend Security Review — <feature or change>

Entry points reviewed: N
(list: route or component → hook → service → backend route + permission key)

### 🔴 Must fix
1. **<file>:<line> — <issue> (FS01)**
   Risk: <what an attacker or another user can do>. Fix: <specific change>.

### 🟡 Should fix
1. ...

### Coverage (owasp.md)
<the report block from `../backend-dev-flow/references/rules/owasp.md`, every line filled.
For the frontend: under Idempotency and Race conditions, report double submit (one
`idempotency_key` per dialog open, FS10; a disabled button alone is not the guard) and the lost-answer
path (the uncertain state keeps the key and payload, FS12); under N+1,
report HTTP N+1 (no API call per row or in a loop, FD06; exact call assertions, FQ07)>

### ✅ Checked, no issue
- Authorization: guard + <Can> + sidebar perm for N screens; keys match the backend requirePerm
- Tokens: no Web Storage, no server-side store writes
- Integrity: no authority fields in requests; idempotency_key lifecycle; no personal data in URLs
- Rendering: no dangerouslySetInnerHTML; print builders escape values
```

If there are no findings, say so in one line and list what was checked.

## Evidence file (every run)

Write `docs/reviews/YYYY-MM-DD-<topic>-fe-security.md` (flow §7). The CI
job `SECURITY QUALITY` (`bun run check:security`) fails a change to `apps/web/src/` without it.
The file must contain these lines exactly as labels:

```markdown
# Frontend security evidence — <topic>

Skill: frontend-security-review
Scope: apps/web/src/features/<module>, apps/web/src/app/(application)/<module>
Findings: <none | numbered list with file:line and rule ID>
Remediation: <fix per finding, or "not needed">
Re-review: <what was checked again after the fixes, with the command output>
Status: PASS
```

Write `Status: PASS` only when no open finding remains. Commit the source and evidence before
the scan because it reads committed refs only (L158). For inline work, fetch `origin/main`,
calculate its merge base with `HEAD`, and run
`bun run check:security -- --base <merge-base> --head HEAD`. Put the output in `Re-review:` and,
in a `bug-fix` job (bugfix or hotfix), in the bug report's `Security:` line. Commit the evidence
update and rerun the scan. If the rerun prints the same PASS line, stop. If it fails or prints a
different line, fix the cause, commit, and repeat from the scan. Do not edit the evidence for an
identical PASS line. Under the `orchestrator`, the worker commits source and evidence; O7 runs
the scan and records its output in the ledger. If it differs from `Re-review:`, the orchestrator
sends a fix dispatch to the evidence owner, who updates and commits the file before the scan
runs again. Fast security check
(flow §2.1): with no high or medium finding, continue without a stop.
Standard and Full: then continue to the code review gate without a user stop. Under the
`orchestrator`, the security launch of a worker ends with `Outcome: checkpoint` and fixes
nothing (`orchestrator` O6, `orchestrator/references/worker-spec.md`). This checkpoint is a worker hand-back
to the orchestrator, not a user stop. The continuation launch applies the accepted fixes, runs
the final track checks, and ends with `Outcome: succeeded`.
