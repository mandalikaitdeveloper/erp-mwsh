# Frontend security evidence — list search loading, track fe-forecast

Skill: frontend-security-review (Standard tier gate, track `fe-forecast`, task T9)
Scope: apps/web/src/app/(application)/forecast/{index,rm,others,discontinue,sales-analytics}.tsx, apps/web/src/app/(application)/forecast/recipe/index.tsx, apps/web/src/test/forecast/forecast-route-loader.test.ts, apps/web/src/test/forecast/forecast-list-loaders.test.ts (diff `d48ffe3ba..HEAD`)
Findings: none. Three remarks for QA are listed under "Remarks"; none is a defect of this diff.
Remediation: none needed.
Re-review: not needed; no finding.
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
2. In-table error text of the unchanged components. Discontinue FG and Material (`fg-tab.tsx:55-57`,
   `material-tab.tsx:112-114`) show `error.message` or a generic text. This is the backend text, allowed by
   FS06. Recipe (`recipe-table.tsx:63`) shows "Gagal memuat <judul>." with no "Coba Lagi" button. D3 says
   these components stay unchanged in T9 to T20, so the wording and the retry gap belong to a later decision. They are
   a BR3 wording gap, not a security gap.
3. Forecast RM keeps awaited reads of the settings and the recommendation settings. With a cache they return at
   once and the second one re-reads in the background (`revalidateIfStale`). Without a cache, a failure of those
   reads still reaches the route error page, as before (BR4).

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
