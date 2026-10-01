# Frontend security gate

Date2026-10-01. INLINE frontend-security-review + rbac-permissions. Scope: recipe routes/components/transports/hooks and canonical print HTML dependency. Actual browser UIT explicitly deferred by user; this is code inspection with available prior test evidence.

```text
Scope: apps/web
Skill: frontend-security-review
Findings: F01 status polling continues after auth/rate-limit errors
Remediation: authorized by user; F01 interval stops on401/403/429
Re-review: F01 regression GREEN6; auth/XSS checklist inspected again
Status: PASS
```

## F01 — medium — polling repeats rejected requests (skill §6)

File: `apps/web/src/features/forecast/recipe/import/import.queries.ts:14`.

Status query sets retry:false but its refetchInterval stops only for blank ID or terminal state. A403 after permission removal,401 after failed refresh, or429 while last state remains queued/active therefore triggers another getStatus every second. Query retry policy does not disable interval polling. The UI already has “Periksa Status” after errors; repeat polling on auth/rate-limit failures violates auth-error handling contract and can keep hitting a rejected endpoint.

Approved and implemented fix: stop interval polling when query.state.error is ApiClientError with401/403/429; retain transient network recovery or choose explicit manual retry behavior. Add factory regression asserting interval=false for those statuses, plus queued/active/terminal coverage. Do not clear session for429 or implement a new refresh loop.

## Checklist inspection

| Area | Evidence / result |
| --- | --- |
| Route guard | list read, import write, parent Outlet no read guard; matching explicit BE gates |
| Controls | Import/Buat/Kelola/Hapus write Can; CSV/list/single print read Can |
| Sidebar | existing Recipes leaf uses read; direct write-only import permitted by route. No new import sidebar entry; discoverability can be considered at quality gate |
| Credentials | no new Web Storage/token persistence; transport through apiFetch/apiFetchBlob; no auth data in file/popup URL |
| Redirects | fixed /forecast/recipe and /forecast/recipe/import targets; namespaced query updates only |
| React text | FG/RM/descriptions/issues rendered as JSX text; no dangerouslySetInnerHTML |
| Print HTML | canonical helper escapes ampersand/angle brackets/quotes in titles, labels and cells; fixed inline script only; external text is not script interpolation |
| Client trust | shared transport parsing for preview/status/export report; backend validates uploads/execute independently; errors rendered |
| Auth pipeline | shared API refresh once/retry once,429 rethrown without logout; global query retry excludes401/403/429; interval exception F01 |
| Env | no new VITE_* or client secrets |
| Downloads/popups | object URL revoked in finally; popup closes on report failure and blocked popup becomes actionable error |

## Reviewed file SHA256

- `apps/web/src/features/forecast/recipe/import/import.queries.ts`: `51067d372bb1ee0db339a3334a2765c24a1a15748d40646ae0ef6ef463d861e1`
- `apps/web/src/features/forecast/recipe/import/use.import.ts`: `56bf47d9e9fda750903a245e112c8fcdcce3bf3013bcdd093b02979a09f83bee`
- `apps/web/src/features/forecast/recipe/use.recipe.ts`: `3d359fbc3ba41579a6ec1630cb3680fee6d27fbf1fce9af1445702db01411830`
- `apps/web/src/features/forecast/recipe/components/recipe-print.ts`: `c0b89f2670bad668fe373db7445bf1caf2cda6c41209cb192ef01f050cc08fdb`
- `apps/web/src/lib/utils/print-report.ts`: `49e8020228b3ab7fe77f5ff5cc915c9cc21511b2fab78f6b55064a470181283c`

## Evidence and gate

Previous FE logic751 tests/UI667 tests passed; focused print/action/list9 passed; build/check passed with known F005 FE-only URL wrapper warning. Those checks do not prove real permission redirects or browser visuals. This was the initial evidence before F01 remediation. F01 is now CLOSED by six passing factory tests and code re-review below; user approval is recorded.

## Approved closure

User “lanjutkan semua Task hingga selesai kecuali UIT Browser” authorizes remediation and subsequent gates. F01 RED3 failures -> GREEN6. Popup exception handling now enters try/finally; pure print helper moved to feature root to correct layer direction, contents unchanged. Browser permission/visual verification remains BLOCKED by user; PASS describes scoped code review, not browser UIT. Earlier pending statements above describe the initial checkpoint.
