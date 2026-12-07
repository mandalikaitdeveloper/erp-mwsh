# Frontend security evidence — list search loading, track fe-admin

Skill: frontend-security-review (Standard tier gate, track `fe-admin`, tasks T14 to T18)
Scope: apps/web/src/app/(application)/activity-log, integration-client, master/charge-category, master/unit; apps/web/src/features/activity-log/components, integration-client, master/unit/components, master/charge-category/components, user (components, use.user.ts, user-access.ts), me/act-as/components/act-as-target-table.tsx; apps/web/src/test of the same modules (diff `d48ffe3ba..HEAD`)
Findings: none. Two remarks are listed under "Remarks"; neither is a defect of this diff.
Remediation: none needed.
Re-review: not needed; no finding.
Status: PASS

## Frontend security review

Entry points reviewed: 6 read-only list screens. Each follows route loader → `startQuery` (`@/lib/loader-prefetch`)
→ feature query factory → `<feature>.service.ts` → `apiFetch` → backend route.

| Screen | Loader | UI guard in `beforeLoad` (backend `requirePerm` not re-read in this track) |
|---|---|---|
| Log Aktivitas | `activityLogQueries.list` | `PERMISSIONS.activityLog.read` |
| Integrasi API | `integrationClientQueries.list` | `PERMISSIONS.system.integrationRead` |
| Jenis Biaya PO | `chargeCategoryQueries.list` | `PERMISSIONS.master.chargeCategoryRead` |
| Satuan UOM | `inventoryUnitQueries.list` | `PERMISSIONS.master.unitRead` |
| Manajemen User, full view | `userQueries.list` via `prefetchUserManagement` | `requireUserManagementAccess` (`user:read` or act-as capability) |
| Manajemen User, target view | `actAsQueries.targets` via `prefetchUserManagement` | `requireUserManagementAccess` |

The diff adds no route, service, mutation, permission key, or API call. Loaders start the same query that the
table hook already sends under the same key. The diff changes what the table area shows while the list loads
and when it fails.

## Checklist

| Area | Result | Evidence |
|---|---|---|
| 1 Authorization (FS01) | Pass | Every `beforeLoad` guard stays as it was (`requirePermission` on four routes, `requireUserManagementAccess` on `/user`). `user/index.tsx` is unchanged. `<Can>` and the sidebar entries are not touched. The backend `requirePerm` stays the authority. |
| 2 Tokens and session (FS02, FA07) | Not affected | No token, cookie, Web Storage, or jotai store write. `user-access.ts` still reads the store only to choose a query. |
| 3 Transport and auth errors (FS07, FS08, FD03) | Pass | The helper swallows a rejection only after `apiFetch` has run its 401 refresh and `onAuthFail` handling inside the query function. The query client keeps its no-retry rule for 401, 403, and 429. |
| 4 Env and bundle (FS05) | Not affected | No `VITE_*` or `import.meta.env` use. |
| 5 Rendering untrusted content (FS03) | Pass | `TableLoadError` builds its text from a fixed template and a fixed object name in each screen. React escapes it. No `dangerouslySetInnerHTML`, `eval`, or `href` from user data. |
| 6 Redirects (FS04) | Pass | The `/user` redirect to `/` is unchanged and still comes from `beforeLoad`. The diff adds no `navigate`, redirect, or `next` value. |
| 7 Errors (FS06, DS-W03) | Pass | The five error branches never read the caught error. The user sees "Gagal memuat data <objek>. Silakan coba lagi." The server text, status, and stack do not show. The existing Alert of the act-as target view is unchanged. |
| 8 Client trust and integrity (FF05, FS09 to FS12) | Not affected | Read paths only. No request body, no `idempotency_key`, no owner or total sent as authority. The search term stays a URL filter, as before. |
| 9 Uploads and downloads | Not affected | None. |
| 10 Dependencies | Not affected | No package added. |

Abuse cases:

- A user without the read key opens the URL. `beforeLoad` stops the route before the loader runs. A direct API call
  still gets 403 from the backend.
- A user repeats a search quickly. Each key starts one request, and a repeated key shares one in-flight query. There
  is no loop and no call per row (FD06).
- A failed request shows the generic text and "Coba Lagi". The retry calls `refetch` of the screen's own hook. It
  repeats the same read and sends no new authority value.

## Remarks (not findings)

1. Error view for 403. Before this plan, a failed loader reached the route `errorComponent`, which shows "Akses
   Ditolak" for a 403. These five routes now show the in-table generic text for the same failure. The text leaks
   nothing. `beforeLoad` still stops a user without the key before the list request starts. This is the same remark
   as in the fe-core record (remark 1). QA can confirm it in the black-box run.
2. `/user` loader during the bootstrap race. `holdsUserRead` returns true while the current user is not loaded yet.
   The loader then starts the full-list query for a caller who may lack `user:read`. This behavior existed before the
   diff (the loader awaited the same query). The backend answers 403, the failed entry stays in the cache, and
   `UserManagementPage` shows the target view for that caller, so no error text shows. The change does not make it worse.

### Coverage (owasp.md)

- Idempotency: n/a — no write.
- Race conditions: n/a — no write. A repeated loader call for the same key shares one in-flight query in TanStack Query.
- N+1: n/a — one request per loader call; no loop (FD06).
- A01 Access control / API1 / API5 / API7: not found — no guard change; backend `requirePerm` unchanged; tenant isolation n/a (S09).
- A02 Misconfiguration / API8: n/a — no configuration change.
- A03 Supply chain: n/a — no dependency change.
- A04 Cryptography: n/a — no cryptographic change.
- A05 Injection: not found — React text only; no HTML injection, no print change.
- A06 Insecure design / API6: not found — no authority field sent; display and prefetch only.
- A07 Authentication / API2: n/a — session and authentication unchanged.
- A08 Data integrity: n/a — no data mutation.
- A09 Logging and alerting: n/a — no logging change; the diff adds no `console.*`.
- A10 Exceptional conditions: not found — a loader rejection is swallowed on purpose and stays in the query cache for the table (BR3). The `/user` loader test proves that a failed list request raises no unhandled rejection.
