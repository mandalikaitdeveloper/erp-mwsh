# Frontend security evidence — item S3b-2 RM engine, track fe

Skill: frontend-security-review (Standard gate, track `fe`, task T17)
Scope: apps/web/src/features/forecast/rm, apps/web/src/test/forecast/rm (diff `48310b0e8..HEAD -- apps/web/`, 6 files)
Findings: none open. One non-security note (N1) is listed below with a proposed fix.
Remediation: none applied in this launch (T17 writes findings only). N1 goes to the reviewer as an open nit.
Re-review: first review of this track at commit `a13b8f352`. `gate`, `verify-greps --include-ui` (no hit, 70 added lines), and `check-parity --strict` exit 0.
Status: PASS

## Frontend security review

Entry points reviewed: 3. Routes (`rm.tsx`, `rm-tmp.tsx`) are unchanged and keep `requirePermission`.

| Component | Hook → service | Backend route and permission key |
|---|---|---|
| Recommendation list (`index.tsx`) | `use.rm`, `rm.queries` → `rm.service` | `GET /api/app/forecast/rm`: `forecast:rm:read` (verify after merge, be T12) |
| Sementara list (`forecast-rm-tmp-list.tsx`) | same | same |
| Run dialog (`run-dialog.tsx`) | `useActionRunForecastRm`, `useForecastRmRunStatus` → `rm.service` | `POST /run`, `GET /run/:jobId`: `forecast:rm:run` (verify after merge, be T11) |

## Checklist

1. Authorization (FS01): pass. The change removes an Alert only. The Run button keeps `<Can perm={PERMISSIONS.forecastRm.run}>` and `!fgForecastActive`. No new screen, key, or sidebar entry. No new super-admin logic.
2. Tokens and session (FS02, FA07): pass. No token, cookie, `localStorage`, or `sessionStorage` code touched.
3. Transport (FS07, FS08): pass. No new API call. `rm.service.run` and `getRunStatus` are unchanged (`encodeURIComponent` on the job id).
4. Env and bundle (FS05): pass. No `import.meta.env` use added.
5. Rendering (FS03): pass. The skipped SKU list renders `skipped_items` strings as React text nodes. No `dangerouslySetInnerHTML`, `eval`, or `new Function`.
6. Redirects (FS04): pass. No `navigate` or `window.location` added.
7. Errors (FS06): pass. No `error.stack` and no `console.*` added.
8. Client trust and integrity (FF05, FS09–FS12): pass. The run body keeps `item_id`, month, year, horizon, and model. The skipped list is display only. The shared run request has no `idempotency_key`; none is needed. No personal data in a URL.
9. Uploads and downloads: pass. None.
10. Dependencies: pass. `package.json` is unchanged; `check:audit` is not required.

### Findings and notes

- **N1 (nit, no security impact)** — `run-dialog.tsx` uses `key={sku}` for the skipped list. If the backend returned a duplicate SKU, React would warn about a duplicate key. Proposed fix: key on `${sku}-${index}` as the FG dialog does. Disposition: open for the reviewer; the backend sends each skipped item once.

## Coverage (owasp.md)

- Access control: `<Can>` and route guards unchanged; the backend owns the check (verify after merge).
- Injection and XSS: no HTML sink added; SKU text is escaped by React.
- Idempotency and race conditions: no new mutation.
- HTTP N+1: no API call per row or in a loop.
- Sensitive data and logs: none added.

## Entry-point match: `ui.md` Elements and permission matrix against components

| `ui.md` row | Component | Result |
|---|---|---|
| Line 14 `/forecast/rm` identity: SKU first, Nama with `FG`/`RM` chip, Run | `index.tsx`; `item-identity.test.tsx` (SKU, chip, Run visible with FG Forecast inactive) | PASS |
| Lines 24–25 Alert "Mode RM Issuance…" removed by S3b-2 | `index.tsx`, `forecast-rm-tmp-list.tsx`: Alert and imports removed; test asserts no `alert` role | PASS |
| Line 74 month columns from `monthly_data` | `columns.tsx` (existing path); test asserts month value 321 from `monthly_data` | PASS |
| Line 75 "Safety" from `effective_safety_stock` | `columns.tsx:360` reads `planning?.safety_stock ?? effective_safety_stock`; test asserts 777 | PASS (see note below) |
| Line 84 Run, `forecast:rm:run` (`item_id?`) | `index.tsx` and `forecast-rm-tmp-list.tsx` `<Can>` Run; `run-dialog.tsx` sends `item_id` | PASS |
| Line 124 permission matrix Run: deny unless `forecast:rm:run` | `<Can perm={PERMISSIONS.forecastRm.run}>` | PASS (UX layer; backend is the authority) |
| README AC32 only the item row shows | `item-identity.test.tsx` AC32 test (one body row, old rm row absent) | PASS (mocked hook; service side in be T12) |

Note on line 75: the column reads `planning.safety_stock` first and falls back to `effective_safety_stock`. If be T12 returns `planning` in RM_ENGINE mode with another value, that value wins. Check this after the be merge.
