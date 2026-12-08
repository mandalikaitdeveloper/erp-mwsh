# Frontend security evidence — SOP gate gaps, track fe (T3)

Skill: frontend-security-review (Bug tier gate, track `fe`, branch `bugfix/sop-gate-gaps`)
Scope: apps/web (diff `432457f14..HEAD`): `scripts/conventions/f002-*`, stock query factories and the invalidation lists of FG, RM, reject, and transfer hooks, `amend-charges.tsx`, the FG issuance route, component, and hook, and their tests.
Findings: 1 observation (SEC-FE-1, low, no code change needed).
Remediation: SEC-FE-1 is accepted. The FG issuance search schema is `.strict()`, like the RM and FG rekap routes.
Re-review: not needed; the only finding is accepted as is, and no code changed because of it.
Status: PASS

## Frontend security review

Entry points reviewed: 1 route (`inventory/issuance/fg/`), 4 hooks (invalidation lists only), 1 component (`amend-charges.tsx`), 1 checker script.
No new service, endpoint, mutation, request body, or permission key.

| Route or hook | Change | Backend permission key (unchanged) |
|---|---|---|
| `inventory/issuance/fg/index.tsx` → `IssuanceList` | `validateSearch`, `loaderDeps`, `startQuery` loader, `errorComponent` | `inventory:fg-issuance:read` through the unchanged `beforeLoad` guard |
| `use.fg.ts`, `use.reject.ts`, `use.stock.ts` (RM), `use.transfer.ts` | invalidation keys only | none (no new call) |
| `amend-charges.tsx` | client-only row ids | none; the request still comes from `chargesFromState` |

## Findings

### SEC-FE-1 (low, observation): a strict search schema turns an unknown URL key into the route error page

`QueryFGIssuanceSchema` is `.strict()`. A bookmark or a link with an unknown search key now renders the route error page instead of the list.
Risk: availability of one screen for a stale or hand-edited URL. No data leak, no bypass: `beforeLoad` and the backend `requirePerm` are unchanged.
Proposed fix: none. The RM issuance route and the FG rekap route behave the same way.
Disposition: accepted. All in-app links (`issuance/index.tsx` redirect, the rekap link) pass only schema keys.

## Checklist

| Area | Result | Evidence |
|---|---|---|
| 1 Authorization (FS01) | Pass | `beforeLoad` `requirePermission(fgIssuanceRead)` stays. `validateSearch` runs before the guard in the router, so a bad search shows the error page; it opens no data. The loader runs only after the guard passes. `startQuery` calls the same factory (`issuanceQueries.list`) as the hook. No `<Can>`, sidebar, or key change. |
| 2 Tokens and session (FS02, FA07) | Not affected | No token, cookie, Web Storage, or store write. |
| 3 Transport and auth errors (FS07, FS08, FD03) | Pass | No new `fetch`. The loader calls the query factory through `context.queryClient`; the service still uses `apiFetch` with its 401 refresh. `startQuery` swallows only the loader-side rejection; the failed query stays in the cache and the hook shows `TableLoadError`. |
| 4 Env and bundle (FS05) | Not affected | No `VITE_*` use. |
| 5 Rendering untrusted content (FS03) | Pass | No `dangerouslySetInnerHTML`, `eval`, or `href` from user data. The error component prints `ApiClientError.message` or a fixed Indonesian text, never a stack. |
| 6 Redirects (FS04) | Not affected | No redirect or `navigate` change. |
| 7 Errors (FS06) | Pass | `TableLoadError` and the route `FGIssuanceError` show a generic or backend message. No `console.*` added. |
| 8 Client trust and integrity (FF05, FS09 to FS12) | Pass | `amend-charges.tsx`: the new row ids live in a `useRef`, outside `AmendState`. `chargesFromState` still copies named fields, so an id never reaches the request or the amend snapshot. Search params hold filters, sort, and paging only (FS11). The corrected invalidation keys only refresh caches; they change no request. |
| 9 Uploads and downloads | Not affected | None. |
| 10 Dependencies | Not affected | No package added. |

Abuse cases:

- A user without the read key is stopped by `beforeLoad`. The diff does not touch the guard (`guardFGIssuanceRoute` test unchanged).
- A forged search value (`take=9999`, `sortBy=unknown`) is rejected by `QueryFGIssuanceSchema`; the new test covers both.
- A forged row order or removal in the amend drawer changes only the client list; the server recomputes charges from the sent rows (FD09).
- Dead invalidation keys removed: a stale stock list after a posting was a data-freshness defect (a user could act on an old stock figure). The factory root keys now refresh the lists; the tests assert the call and the absence of the dead keys.

Coverage (owasp.md): not applicable beyond the table above; the diff adds no endpoint, input sink, or storage.
- Idempotency and race conditions: no mutation added or changed. The invalidation lists run after success only.
- N+1: no API call per row. The loader starts one list request.

## Checker change (F002)

`scripts/conventions/f002-mutation-hook-naming.ts` is a development script. It reads source with ts-morph and writes no file. It adds no network call and no dependency.

## Track checks (run before this file)

| Command | Exit |
|---|---|
| `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/web gate` | 0 (620 files, 6249 tests) |
| `bun run --cwd apps/web test:ui` | 0 (447 files, 5053 tests) |
| `bun .agents/skills/frontend-verify/scripts/verify-greps.ts --include-ui` | 0 (no hit) |
