# Frontend security evidence — list search loading, track fe-forecast

Skill: frontend-security-review (Standard tier gate, track `fe-forecast`, task T9 and the O2 fix)
Scope: apps/web/src/app/(application)/forecast/{index,rm,others,discontinue,sales-analytics}.tsx, apps/web/src/app/(application)/forecast/recipe/index.tsx, apps/web/src/test/forecast/forecast-route-loader.test.ts, apps/web/src/test/forecast/forecast-list-loaders.test.ts, apps/web/src/features/forecast/{components,others/components,rm/components,recipe/components}, apps/web/src/test/forecast/forecast-list-load-error.test.tsx, apps/web/src/test/forecast/components/forecast-list.test.tsx (diff `d48ffe3ba..HEAD`)
Findings: none in the code. Orchestrator finding O2 (BR3, medium) is fixed in the second delta; see "Delta 2". Remarks 1 and 3 are for QA.
Remediation: none needed.
Re-review: delta 2 reviewed in this file (O2 fix); no new finding.
Status: PASS

## Frontend security review

Entry points reviewed: 6 routes (Forecast FG, RM, Others, Discontinue, Sales analytics, Recipe). Each route is
loader → `startQuery` → existing query factory → existing service → backend list route. The diff adds no
route, service, hook, mutation, request body, or permission key. Every `beforeLoad` and its
`requirePermission` call is unchanged. The `rm.tsx` redirect and the Recipe period redirect are unchanged.

## Checklist

| Area | Result | Evidence |
|---|---|---|
| 1 Authorization (FS01) | Pass | `beforeLoad` guards stay on all six routes (`forecast.read`, `forecastRm.read`, `forecastRecipe.read`). The loader runs after `beforeLoad`, so a user without the key starts no list request from the router. The backend `requirePerm` stays the authority. |
| 2 Tokens and session (FS02, FA07) | Not affected | No token, cookie, Web Storage, or jotai store access in the diff. |
| 3 Transport and auth errors (FS07, FS08, FD03) | Pass | A dropped loader promise still ran `apiFetch`, which does the 401 refresh and the `onAuthFail` handling inside the query function. The rejection is swallowed only by `startQuery` after that. No new `fetch`. |
| 4 Env and bundle (FS05) | Not affected | No `VITE_*` or `import.meta.env` use. |
| 5 Rendering untrusted content (FS03) | Not affected | Route files only. No JSX change except removal of two dead `pendingComponent` lines. |
| 6 Redirects (FS04) | Pass | The `rm.tsx` redirect target is a fixed path with the validated search and `group: "FFO"`. The Recipe redirect is unchanged. No user value reaches `navigate` or `redirect` unchecked. |
| 7 Errors (FS06, DS-W03) | Pass with remark | A failed list request now shows in the table component, not on the route error page. See remarks 1 and 2. |
| 8 Client trust and integrity (FF05, FS09 to FS12) | Not affected | Read paths only. No request body, no `idempotency_key`, no authority field, no personal data in a URL. |
| 9 Uploads and downloads | Not affected | None. |
| 10 Dependencies | Not affected | No package added. |

Abuse cases: none. Forecast FG with a cached horizon starts one background re-read of the settings
(`revalidate: true`), as the old loader did on every load. Without a cache the loader awaits the settings and
a failure reaches the route error (AC7, covered by the existing test). The list request starts only when the
cache has no data (`staleTime: "static"`). It uses the key the table hook uses, so the table sends no second
request. No loop and no call per row (FD06). A re-read that returns another horizon causes one more list
request under the new key (D6, [Likely]); it adds no data a user may not read.

Tests: both loader test files use fake services or a recording client. They hold no token and no secret.
They live under `src/test/` and are not part of the bundle.

## Remarks (not findings)

1. 403 view. Before this plan a failed list loader reached the route `errorComponent` ("Akses Ditolak" for a
   403). Now the table component shows its own error branch. The permission guard in `beforeLoad` still stops a
   user without the read key before any list request. The backend still answers 403. QA can confirm this in the
   black-box run.
2. In-table error text. Discontinue FG and Material (`fg-tab.tsx:55-57`, `material-tab.tsx:112-114`) show
   `error.message` or a generic text. This is the backend text, allowed by FS06. They have no "Coba Lagi" button;
   D3 left them unchanged. The four screens named in O2 (Forecast FG, Others, RM, Recipe) now use the shared
   `TableLoadError` (see "Delta 2").
3. Forecast RM keeps awaited reads of the settings and the recommendation settings. With a cache they return at
   once and the second one re-reads in the background (`revalidateIfStale`). Without a cache, a failure of those
   reads still reaches the route error page, as before (BR4).

## Delta 2: O2 fix (BR3 retry on four forecast tables)

Entry points: `ForecastList`, `ForecastOthersList`, `ForecastRmList`, `RecipeTable`. Each replaces a plain error
paragraph with `TableLoadError` and `onRetry = () => void refetch()` from its own query hook. No route, service,
hook, request body, permission key, or query key changes. `refetch` repeats the same GET with the same key.

| Area | Result | Evidence |
|---|---|---|
| 1 Authorization (FS01) | Not affected | No guard, `<Can>`, or sidebar change. A retry repeats a read the backend already authorizes with `requirePerm`. A 403 on retry shows the same in-table text and leaks nothing. |
| 3 Transport and auth errors | Pass | `refetch` goes through the same query function and `apiFetch` (401 refresh once, then `onAuthFail`). The retry adds no `fetch` and no loop. |
| 5 Rendering (FS03) | Pass | `TableLoadError` builds the text from a fixed template and a fixed object name. React escapes it. The Recipe object is `title.toLowerCase()` of two fixed literals. |
| 7 Errors (FS06, DS-W03) | Pass | The old paragraphs showed no server text. The new text names the object and the action and shows no server text, status, or stack. |
| 8 Client trust and integrity | Not affected | Read only. No body, no `idempotency_key`, no authority field, no personal data in a URL. |
| 2, 4, 6, 9, 10 | Not affected | No token, env, redirect, upload, or dependency change. |

Abuse cases: a user who clicks "Coba Lagi" many times shares one in-flight query per key in TanStack Query
and gets the same rate limit as the table search. No new request type exists. The changed test
`forecast-list.test.tsx` mocks `Link` and `useRouter` only; no secret or token is in the diff.

### Coverage (owasp.md)

- Idempotency: n/a — no write.
- Race conditions: n/a — no write. A repeated loader call for the same key shares one in-flight query in TanStack Query.
- N+1: n/a — one list request per route loader (two for Recipe and Sales analytics, fixed); no loop (FD06).
- A01 Access control / API1 / API5 / API7: not found — `beforeLoad` guards and backend `requirePerm` unchanged; tenant isolation n/a (S09).
- A02 Misconfiguration / API8: n/a — no configuration change.
- A03 Supply chain: n/a — no dependency change.
- A04 Cryptography: n/a — no cryptographic change.
- A05 Injection: not found — no HTML, no print change, no user value in a redirect.
- A06 Insecure design / API6: not found — no authority field sent; prefetch only.
- A07 Authentication / API2: n/a — session and authentication unchanged.
- A08 Data integrity: n/a — no data mutation.
- A09 Logging and alerting: n/a — no logging change; no `console.*` added.
- A10 Exceptional conditions: not found — a rejection is swallowed on purpose by `startQuery` and stays in the query cache for the table (BR3).
