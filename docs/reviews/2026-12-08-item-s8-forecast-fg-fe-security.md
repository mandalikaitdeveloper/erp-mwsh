# Frontend security evidence — item S8 forecast FG, track fe

Skill: frontend-security-review (Full tier gate, track `fe`, tasks T20–T25, checkpoint T26)
Scope: apps/web/src/features/item (Forecast step, list column and filter), apps/web/src/features/forecast (item_id contract, print, settings service), apps/web/src/features/inventory/fg (old forecast fields removed), apps/web/src/components/layout, apps/web/src/app/(application)/forecast (old recipe routes removed), apps/web/src/test (diff `0942b7d90..0eeb4ce3c`, 111 production files, 208 files in total)
Findings: none open. One non-security nit (N1) and two remarks for QA (R1, R2) are listed below.
Remediation: none needed. N1 is rejected with evidence (disposition below).
Re-review: no finding is open. Scan: `security-quality: PASS (181 changed files, 1 security scope(s))`. `bun run --cwd apps/web typecheck` exit 0 (0 `error TS`), `bun run check:parity` exit 0 (0 error, 0 warn).
Status: PASS

## Frontend security review

Entry points reviewed: 6.

| Route or component | Hook → service | Backend route and permission key |
|---|---|---|
| `FgBuilderForm` (create) → `FgBuilderStepForecast` | `useFormFgItem` → `item/fg` service | `POST /api/app/item/fg`: `item:fg:write`, plus `forecast:read` and `forecast:settings` for `forecast` (verify after merge) |
| `FgBuilderForm` (edit) | `useFormFgItem` → `PUT /api/app/item/fg/:id` (`id` is the item id) | same keys; `forecast_change` and `z_value`, `lead_time`, `safety_percentage` (verify after merge) |
| `ItemForecastGroupField`, `useGroup(id)` | `settings.service` | `GET /api/app/forecast/settings/groups(/:id)`: `forecast:read` |
| `ItemForecastGroupFilter` in `item-filter-dialog` | `useGroups`, list query `forecast_group_id` | `GET /api/app/forecast/settings/groups`: `forecast:read`; `GET /api/app/item/fg`: `item:fg:read` |
| Forecast screens (`forecast.service`) | `item_id` / `item_ids` in bodies, `reset/:item_id` in the path | `forecast:*` keys unchanged (verify after merge) |
| `settings.service.listItemOptions` | `GET /api/app/forecast/settings/item-options` | `forecast:read` (verify after merge) |

## Checklist

### 1. Authorization (FS01) — the Forecast step gate (AB1, AC17)

- `canForecast = permissions.hasAll([PERMISSIONS.forecast.read, PERMISSIONS.forecast.settingsManage])` in `fg-builder-form.tsx`.
  The keys come from `PERMISSIONS`; no raw string.
- Without `canForecast`: `builderStepsFor(canWriteRecipe, false)` drops the step `forecast`. The form default values hold no
  `forecast` key. The create body spreads `forecast` only with `canForecast && input.forecast`. The update body spreads
  `toForecastUpdateBody` only with the same condition. So a user without both keys sends no forecast field (AB1). The group
  query `useGroup(canForecast ? id : undefined)` does not run either.
- The step is not a boundary. The API checks both keys again before a group write (api.md, BR12, AC17). Marked "verify after merge".
- The list column `Grup Forecast` needs only `item:fg:read` (ui.md). The filter sits in `<Can perm={PERMISSIONS.forecast.read}>`
  because the group list needs `forecast:read`. A user without the key can still put `forecast_group_id` in the URL; the value is an id and
  `item:fg:read` allows the filter (ui.md). No finding.
- The forecast screens and the settings route keep their old guards. The old recipe routes, the menu entry, and the sidebar
  `perm` are removed together (`recipe.tsx`, `sidebar.config.ts`, `navigation-target.ts`), so no dead guard stays.

### 2. Tokens and session (FS02, FA07)

- No new token handling. The grep on the changed production files finds no `localStorage`, `sessionStorage`, `import.meta.env`,
  `window.location`, `eval`, or `console.*`.

### 3. Transport and auth errors (FS07, FS08)

- Every call stays in a service through `apiFetch`. The 409 handling is local: `isForecastGroupConflict` accepts a 409 that is not
  `STALE_VERSION` or `SKU_TAKEN`, and it sets a field error. A 401, 403, or 429 follows the existing path in `apiFetch`.

### 5. Rendering (FS03)

- No `dangerouslySetInnerHTML`. The group name, the SKU, and the item name render as React text nodes (column, review section, select label).
- `forecast-print.ts` writes `item.sku` and `item.name` as `parts` values. The print builder escapes parts through `escapeHtml`
  as before (the diff changes the fields only). No finding.

### 7. Errors (FS06)

- The group conflict shows a fixed Indonesian message (`GROUP_CONFLICT_MESSAGE`). Other errors go through `handleApiFormError`
  with the backend message. No `error.stack`.

### 8. Client trust and integrity (FF05, FS09–FS12)

- Authority: the body holds the group `id`, `version`, and `role` the user picked, and the loaded `version` for the optimistic
  check. The server checks the version and the permission. The browser sends no owner, total, or status.
- Path ids: `item_id` is an opaque id from the response. `reset/${encodeURIComponent(item_id)}` encodes the segment. The client
  assumes no ownership: every item route is a permission check on the server, and the application has no per-user ownership
  (`docs/product-context.md`: no tenant). The server must return 404 for an unknown id (verify after merge).
- Idempotency: the shared request schemas `RequestCreateFgItemSchema` and `RequestUpdateFgItemSchema` carry no `idempotency_key`
  (grep on `packages/shared/src/item/item.schema.ts`). The save is guarded as before: `useSingleFlight`, the item `version`
  (stale version → 409 `STALE_VERSION`), the unique SKU (`SKU_TAKEN`), and the uncertain-outcome state (`MutationOutcomeNotice`,
  "Kirim Ulang"). This diff does not change that path. The update `forecast_change` carries the `current` version of the group,
  so a resend after a lost answer meets the version check and does not apply twice. FS10 and FS12: no new finding.
- Uncertain outcome: the step keeps the form read-only while the outcome is uncertain (unchanged `locked` logic). "Muat Ulang"
  reads the item and the group again before the next save (`groupQuery.refetch()`).
- URL content: `forecast_group_id` is an id or the word `none`. No name, email, or phone number goes to a URL. The group name stays out of the query keys.
- Form validation is UX only (`ForecastFormSchema` uses the shared wire limits). The server validates again.
- Destructive actions: the diff removes screens and adds none.

### 9. Uploads and downloads

- The import template (`import-view.ts`) adds four header names. It shows them to every `item:fg:write` user. The server checks a filled
  forecast cell for both keys (ui.md, AC18). See R1. CSV export of the item list comes from the backend as a `Blob`; no `exportToCSV` use is added.

### 10. Dependencies

- No package change in the diff (`apps/web/package.json` untouched). `check:audit` not needed.

## Coverage (owasp.md)

- Broken access control: UI layers present; the API is the boundary; marked "verify after merge" for each key above.
- Injection / XSS: no HTML sink added; print parts escaped.
- Idempotency and race conditions: no `idempotency_key` in the schema; the version check and `useSingleFlight` guard the save (unchanged); double submit and lost answer follow the existing outcome layer.
- HTTP N+1: one `useGroups` call (take 100) for the filter and one `useGroup` call for the stored group. No call per row or in a loop.
- Sensitive data: no personal data in URLs, logs, or storage.
- Insecure design: the client sends no forecast field without both keys.
- Dependencies: no change.

## Not a finding

- N1 (nit, rejected): `ui.md` writes the empty list cell as "–" (en dash). `columns.tsx` renders "—" (em dash), like the four other empty cells of the same file. Rejected with evidence: consistency with the existing column code; no security impact. The ARC or SA may align the sign in `ui.md`.
- R1 (remark for QA): the FG import template lists the forecast columns for a user without the forecast keys. The server refuses a filled cell (AC18). QA checks the row error "Tidak punya izin mengubah forecast."
- R2 (remark for QA): after the `be` merge, run the black box checks for AB1 (a PUT and a POST with `forecast` from a token without `forecast:settings` return 403) and for an unknown `item_id` (404).

## Checked, no issue

- Authorization: step gate, `<Can>` on the filter, removed menu entry; keys match api.md (verify after merge).
- Tokens: no Web Storage, no env, no server store writes.
- Integrity: no authority fields; version-guarded group change; no personal data in URLs.
- Rendering: no `dangerouslySetInnerHTML`; SKU and name render as text; print parts escaped.
- Commands: `bun run --cwd apps/web typecheck` exit 0 (saved to `/tmp/item-s8-forecast-fg/fe-tc.txt`); `bun run check:parity` exit 0, 0 error, 0 warn.
