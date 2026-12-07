# Frontend security evidence — list search loading, track fe-core

Skill: frontend-security-review (Standard tier gate, track `fe-core`, tasks T7 and T8)
Scope: apps/web/src/lib/loader-prefetch.ts, apps/web/src/components/table-load-error.tsx, apps/web/src/test/lib, apps/web/src/test/components/table-load-error.test.tsx (diff `84562ac49..HEAD`)
Findings: none. Two remarks for the route and screen groups are listed under "Remarks"; neither is a defect of this diff.
Remediation: none needed.
Re-review: delta below (QA finding Q1, commit `5e53f35c3`). Scan after the delta: `security-quality: PASS (118 changed files, 1 security scope(s))`.
Status: PASS

## Frontend security review

Entry points reviewed: 0 new. The diff adds two shared building blocks and their tests. It adds no route,
service, hook, mutation, or API call. `startQuery` and `startInfiniteQuery` receive the `queryClient` and an
existing query factory call from the route loader. They import no service, no `apiFetch`, and nothing from
`src/features/` (FD07). `TableLoadError` renders `RouteError` with a fixed Indonesian text.

## Checklist

| Area | Result | Evidence |
|---|---|---|
| 1 Authorization (FS01) | Not affected | No screen, guard, `<Can>`, or sidebar entry changes. Guards stay in `beforeLoad` of each route. The backend `requirePerm` stays the authority. |
| 2 Tokens and session (FS02, FA07) | Not affected | No token, cookie, Web Storage, or jotai store access in the diff. |
| 3 Transport and auth errors (FS07, FS08, FD03) | Pass | The helper swallows a rejection only after `queryClient.query` rejects. `apiFetch` has already run its 401 refresh and `onAuthFail` handling inside the query function, so the session redirect is not lost. The query client keeps its no-retry rule for 401, 403, and 429. |
| 4 Env and bundle (FS05) | Not affected | No `VITE_*` or `import.meta.env` use. |
| 5 Rendering untrusted content (FS03) | Pass | `TableLoadError` builds its text from a fixed template and a caller-supplied object name. React escapes it. No `dangerouslySetInnerHTML`, `eval`, or `href` from user data. |
| 6 Redirects (FS04) | Not affected | No `navigate`, redirect, or `next` value. |
| 7 Errors (FS06, DS-W03) | Pass | The component never reads the caught error. The user sees "Gagal memuat data <objek>. Silakan coba lagi." The server text, status, and stack do not show. |
| 8 Client trust and integrity (FF05, FS09 to FS12) | Not affected | Read paths only. No request body, no `idempotency_key`, no total or owner sent as authority, no personal data in a URL. |
| 9 Uploads and downloads | Not affected | None. |
| 10 Dependencies | Not affected | No package added. `QueryExecuteOptions` and `InfiniteQueryExecuteOptions` come from the installed `@tanstack/react-query` 5.104. |

Abuse cases: none. The helper reads through the existing query factories. It starts a request only when the
cache holds no data (`staleTime: "static"`) or when the caller asks for `revalidate: true`. It adds no
request that the table hook would not send under the same key. No loop and no call per row (FD06).

The test support file `loader-probe.ts` lives under `src/test/` and is not part of the bundle.

## Remarks (not findings)

1. Error view for 403. Before this plan a list loader error reached the route `errorComponent`, which shows
   "Akses Ditolak" for a 403. A route that now uses `startQuery` shows the in-table `TableLoadError` for the same
   failure. The text is generic and leaks nothing. The permission guard in `beforeLoad` still stops a user
   without the read key before the list request starts, and the backend still answers 403. The screen groups
   (T9 to T20) keep their `beforeLoad` guards (BR4). QA can confirm this in the black-box run.
2. Silent loader failure. A failed list request no longer reaches the route error page. It shows in the table
   with "Coba Lagi" (BR3). A screen group that forgets the error branch shows an empty table instead. D3 rule 1
   and the per-screen tests (T11, T13, T15 to T18, T20) guard this.

## Delta: QA finding Q1 (commit `5e53f35c3`)

Scope: `apps/web/src/components/route-error.tsx`, `apps/web/src/components/table-load-error.tsx`, and
their tests under `apps/web/src/test/components/`. Skill: frontend-security-review.

Change: `RouteError` takes an optional `title` prop for the heading of a non-403 error.
`TableLoadError` passes the fixed string "Gagal Memuat Data". The default heading and the 403 heading
"Akses Ditolak" do not change. `DefaultRouteError` does not change.

Findings: none.

| Area | Result | Evidence |
|---|---|---|
| FS03 Rendering | Pass | `title` renders as a React text node. The only caller passes a literal. No HTML, no `href`. |
| FS06 Errors | Pass | The heading is a fixed string. The server text, status, and stack still do not show in `TableLoadError`. |
| FS01 Authorization | Pass | The 403 branch ignores `title`: the test "keeps Akses Ditolak for a 403 even when a title is given" proves it. A 403 never shows "Gagal Memuat Data". |
| Other areas | Not affected | No token, redirect, env, request, mutation, or dependency change. |

### Coverage (owasp.md)

- Idempotency: n/a — no write.
- Race conditions: n/a — no write. A repeated loader call for the same key shares one in-flight query in TanStack Query.
- N+1: n/a — one request per helper call; no loop (FD06).
- A01 Access control / API1 / API5 / API7: not found — no guard changes; backend `requirePerm` unchanged; tenant isolation n/a (S09).
- A02 Misconfiguration / API8: n/a — no configuration change.
- A03 Supply chain: n/a — no dependency change.
- A04 Cryptography: n/a — no cryptographic change.
- A05 Injection: not found — React text only; no HTML injection, no print change.
- A06 Insecure design / API6: not found — no authority field sent; display and prefetch only.
- A07 Authentication / API2: n/a — session and authentication unchanged.
- A08 Data integrity: n/a — no data mutation.
- A09 Logging and alerting: n/a — no logging change; the helper adds no `console.*`.
- A10 Exceptional conditions: not found — a rejection is swallowed on purpose and stays in the query cache for the table (BR3); the helper's test proves that no unhandled rejection reaches the process.
