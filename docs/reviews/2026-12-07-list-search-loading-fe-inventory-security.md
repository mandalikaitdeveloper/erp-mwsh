# Frontend security evidence — list search loading, track fe-inventory

Skill: frontend-security-review (Standard tier gate, track `fe-inventory`, tasks T10 and T11)
Scope: apps/web/src/app/(application)/inventory (nine list and summary routes), apps/web/src/features/inventory/issuance (four components), apps/web/src/test/inventory (diff `d48ffe3ba..HEAD`)
Findings: none. Two remarks for the QA black-box run are listed under "Remarks"; neither is a defect of this diff.
Remediation: none needed.
Re-review: not needed; no finding.
Status: PASS

## Frontend security review

Entry points reviewed: 13 screens, all read-only.

| Screen | Route → hook → service → route guard key |
|---|---|
| Inventory FG list | `inventory/fg/index.tsx` → `inventoryFgQueries.list` (`FGList`) → FG list GET → `inventory.fgRead` |
| FG stock list, FG stock summary | `fg/stock/index.tsx`, `fg/stock/summary/index.tsx` → `stockQueries.list`, `.summary` → FG stock GET → `inventory.fgStockRead` |
| Inventory RM list | `rm/index.tsx` → `inventoryRmQueries.list` → RM list GET → `inventory.rmRead` |
| RM stock summary | `rm/stock/summary/index.tsx` → `stockQueries.summary` → RM stock GET → `inventory.rmStockRead` |
| Channel Pengeluaran FG | `issuance/channels/index.tsx` → `channelQueries.list` / `useIssuanceChannelQuery` → channel list GET → `inventory.issuanceChannelManage` |
| Rekap Pengeluaran FG | `issuance/fg/rekap/index.tsx` → `issuanceQueries.rekap` / `useIssuanceRekapQuery` → FG rekap GET → `inventory.fgIssuanceRead` |
| Pengeluaran RM, Rekap Pengeluaran RM | `issuance/rm/index.tsx`, `issuance/rm/rekap/index.tsx` → `rmIssuanceQueries.list`, `.rekap` / `useRMIssuanceQuery`, `useRMIssuanceRekapQuery` → RM issuance GET → `inventory.rmIssuanceRead` |

The diff changes how a loader starts a read. It adds no route, service, hook, mutation, form, or API call. Each
loader calls `startQuery` (fe-core, `apps/web/src/lib/loader-prefetch.ts`) with the same factory call as before.
Four components read `isError` and `refetch` from hooks that already return them, and render `TableLoadError`.

## Checklist

| Area | Result | Evidence |
|---|---|---|
| 1 Authorization (FS01) | Pass | All nine `beforeLoad` guards stay as they were (`requirePermission`, `guardIssuanceChannelsRoute`, `guardRMIssuanceRoute`, `guardRMIssuanceRekapRoute`). No guard, `<Can>`, or sidebar entry changes. Permission keys come from `PERMISSIONS`. The existing guard tests in `issuance-routes.test.tsx` pass. The backend `requirePerm` stays the authority. |
| 2 Tokens and session (FS02, FA07) | Not affected | No token, cookie, Web Storage, or jotai store write in the diff. The RM loaders only read `rmIssuanceEnabledAtom`, as before. |
| 3 Transport and auth errors (FS07, FS08, FD03) | Pass | Every request still goes through the query factory and `apiFetch`. `startQuery` swallows a rejection only after the query function ran, so the 401 refresh and the session handling inside `apiFetch` are not skipped. The query client keeps its no-retry rule for 401, 403, and 429. |
| 4 Env and bundle (FS05) | Not affected | No `VITE_*` or `import.meta.env` use. |
| 5 Rendering untrusted content (FS03) | Pass | `TableLoadError` renders a fixed Indonesian text plus a constant object name set in the component. No `dangerouslySetInnerHTML`, `eval`, or `href` from user data. |
| 6 Redirects (FS04) | Not affected | No `navigate`, redirect, or `next` change. The retained `errorComponent` links are fixed paths. |
| 7 Errors (FS06, DS-W03) | Pass | The four tables never read the caught error. The user sees "Gagal memuat data <objek>. Silakan coba lagi." The server text, status, and stack do not show. The four route `errorComponent` entries stay and keep their existing behavior. |
| 8 Client trust and integrity (FF05, FS09 to FS12) | Not affected | Read paths only. No request body, no `idempotency_key`, no total or owner as authority, no personal data in a URL. The URL search holds paging, sort, filter, and period only. |
| 9 Uploads and downloads | Not affected | None. The report and CSV actions of the rekap screens are not changed. |
| 10 Dependencies | Not affected | No package added. |

Abuse cases: none new. A loader starts a request only when the cache holds no data (`staleTime: "static"`). It
adds no request that the table hook would not send under the same key. The RM list and rekap loaders still start
no request while the RM Issuance flag is false (test: "flag false: a pending query is never started"). No loop
and no call per row (FD06). Hover preload (`defaultPreload: "intent"`) runs `beforeLoad` first, so a user without
the read key starts no request.

## Remarks (not findings)

1. Error view for 403. Before this change a failed list request reached the route `errorComponent`. The four
   issuance routes showed the `ApiClientError` message of the backend. The five other routes used the router
   default `RouteError` ("Akses Ditolak" for a 403). Now the table shows the generic `TableLoadError` text for a
   403 too. The text leaks nothing, and it no longer shows backend text on the four issuance routes. The permission guard in `beforeLoad` still stops a user without the read key, and the backend
   still answers 403. This is the same remark as in the fe-core record. QA can confirm it in the black-box run.
2. Retry while the request runs. In TanStack Query the status stays `error` while a refetch runs, so the error
   panel stays on screen until the answer arrives. This is the Supplier precedent (`c98ee282c`) and D3 rule 1.
   It has no security effect.

### Coverage (owasp.md)

- Idempotency: n/a — no write.
- Race conditions: n/a — no write. A repeated loader call for the same key shares one in-flight query in TanStack Query.
- N+1: not found — one request per loader; no loop and no call per row (FD06). Loader tests assert exactly one recorded query per route.
- A01 Access control / API1 / API5 / API7: not found — `beforeLoad` guards unchanged and still run before the loader; backend `requirePerm` unchanged; tenant isolation n/a (S09).
- A02 Misconfiguration / API8: n/a — no configuration change.
- A03 Supply chain: n/a — no dependency change.
- A04 Cryptography: n/a — no cryptographic change.
- A05 Injection: not found — React text only; no HTML injection, no print change.
- A06 Insecure design / API6: not found — no authority field sent; display and prefetch only.
- A07 Authentication / API2: n/a — session and authentication unchanged.
- A08 Data integrity: n/a — no data mutation.
- A09 Logging and alerting: n/a — no logging change; the diff adds no `console.*`.
- A10 Exceptional conditions: not found — a loader rejection is swallowed on purpose and stays in the query cache; the table shows `TableLoadError` with a retry (BR3). Component tests cover all four screens.
- API3 Object properties: n/a — no request or response shape change.
- API4 Resource consumption: not found — no new request source; cache-only start (`staleTime: "static"`).
- API9 Inventory: n/a — no endpoint added or changed.
- API10 Third-party APIs: n/a — no outbound call.
