# Forecast Settings — Clear History Design

## Goal

`ForecastConfigHistory` is an append-only audit trail for Forecast Settings
(global settings, groups, percentages, bootstrap) that today only supports
`GET /forecast/settings/history` (list). There is no way to prune it. Add a
permissioned clear action — full wipe or age-based (`olderThan` days) — mirroring
the `activity-log` module's clean pattern, but synchronous (no BullMQ queue),
since this table grows only on settings mutations, not per request.

## Scope

Backend: new permission key, request schema, service function, controller
handler, route. Frontend: service call, mutation hook, a confirm dialog with a
mode toggle, and a gated trigger button in `history-panel.tsx`.

Out of scope: filtering the clear by `entity_type`/`group_id`/`actor` (only
`olderThan`/`all`, matching `activity-log`); async/queued execution; a new DB
index (`ForecastConfigHistory.created_at` is already indexed).

## Permission

New leaf in `packages/shared/src/rbac/permissions.ts`, `CATALOG.forecast`:

```ts
historyClear: { key: "forecast:history-clear", description: "Bersihkan riwayat konfigurasi forecast" },
```

BE gates the route with `requirePerm("forecast:history-clear")`. FE wraps the
trigger button with `<Can perm={PERMISSIONS.forecast.historyClear}>`. No route
guard or sidebar change — the action lives inside the existing, already-guarded
Forecast Settings page.

## Backend

### Schema (`packages/shared/src/forecast/settings/history.schema.ts`)

Add a request schema next to the existing `ResponseForecastHistorySchema` /
`QueryForecastHistorySchema`, mirroring `RequestActivityLogSchema`:

```ts
export const RequestForecastHistoryClearSchema = z.discriminatedUnion("mode", [
  z.object({ mode: z.literal("olderThan"), days: z.number().int().min(1, "days minimal 1") }),
  z.object({ mode: z.literal("all") }),
]);
export type RequestForecastHistoryClearDTO = z.input<typeof RequestForecastHistoryClearSchema>;
```

No new response schema. The response reuses the existing generic
`ResponseForecastCountSchema` (`{ count: number }`) from
`packages/shared/src/forecast/forecast.schema.ts`, already used by
`finalizeHandler` for the same "N rows affected" shape.

`apps/api/.../settings.schema.ts` and any FE schema file stay re-export-only —
no local schema is declared in either app.

### Service (`settings.service.ts`)

```ts
export async function clearHistory(
  input: RequestForecastHistoryClearDTO,
): Promise<ResponseForecastCountDTO> {
  const where: Prisma.ForecastConfigHistoryWhereInput =
    input.mode === "olderThan"
      ? { created_at: { lt: new Date(Date.now() - input.days * 24 * 60 * 60 * 1000) } }
      : {};
  const { count } = await prisma.forecastConfigHistory.deleteMany({ where });
  return { count };
}
```

Single `deleteMany`, no `$transaction` (R003 N/A — one mutation), no try/catch
(R007 N/A — `deleteMany` cannot raise `P2025`/`P2002`, same reasoning as
`pruneActivityLogs` in `activity-log.service.ts`). Filters on `created_at`,
which already has `@@index([created_at])` — no migration needed.

### Controller (`settings.controller.ts`)

```ts
export const clearHistoryHandler = async (c: Context) => {
  const body = getValidated<RequestForecastHistoryClearDTO>(c, "json");
  const result = await settingsService.clearHistory(body);
  await logActivity(c, "DELETE", `Cleared ${result.count} forecast config history record(s)`);
  return sendSuccess(c, result, 200);
};
```

`200`, not `202` — execution is synchronous and complete by the time the
handler returns (matches `finalizeHandler`'s pattern for the same
count-returning shape).

### Route (`settings.route.ts`)

```ts
settingsRoute.post(
    "/history/clear",
    requirePerm("forecast:history-clear"),
    validate("json", RequestForecastHistoryClearSchema),
    clearHistoryHandler,
);
```

Placed after the existing `GET /history` registration. `POST`, not `DELETE`
with a body — matches `activity-log`'s `/clean` precedent and avoids
DELETE-with-body ambiguity.

## Frontend

### Service (`apps/web/.../forecast/settings/settings.service.ts`)

```ts
export const clearHistory = async (
    body: RequestForecastHistoryClearDTO,
): Promise<ResponseForecastCountDTO> =>
    ResponseForecastCountSchema.parse(
        await apiFetch<ResponseForecastCountDTO>(`${BASE}/history/clear`, { method: "POST", json: body }),
    );
```

Imports `RequestForecastHistoryClearSchema`/`DTO` from
`@erp/shared/forecast/settings/history.schema` and
`ResponseForecastCountSchema`/`DTO` from `@erp/shared/forecast/forecast.schema`
— both already imported patterns in this file's neighbors, no new dependency.

### Hook (`use.settings.ts`)

```ts
export function useActionClearHistory() {
  const queryClient = useQueryClient();
  return useMutation<ResponseForecastCountDTO, ApiClientError, RequestForecastHistoryClearDTO>({
    mutationFn: settingsService.clearHistory,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [...settingsKeys.all, "history"], type: "all" });
    },
  });
}
```

Naming follows `useAction*` for a `useMutation` hook (F002); explicit
`<Response, ApiClientError, Request>` generic (F004); invalidates the same
`history` query key the other mutation hooks already invalidate on write.

### UI

New file `apps/web/src/features/forecast/settings/components/clear-history-dialog.tsx`
— a dedicated `Dialog` (not the generic `ConfirmDialog`, which has no slot for
the mode toggle), following the existing `bulk-reset-confirm-dialog.tsx`
pattern:

- Two-option mode control: "Semua riwayat" vs "Lebih tua dari N hari" (number
  input, min 1, shown only when the second mode is selected).
- Destructive-styled confirm button, disabled while `useActionClearHistory()`
  is pending; label reflects pending/deleted count on success via a toast (or
  inline message) using `result.count`.
- Cancel closes without mutating.

`history-panel.tsx` gets a "Clear History" trigger button in the `CardHeader`,
next to the existing title block, wrapped in
`<Can perm={PERMISSIONS.forecast.historyClear}>` so read-only users never see a
control that would 403. Clicking it opens `ClearHistoryDialog`; on success the
already-invalidated `history` query refetches and the panel's list updates
without a manual refresh call.

## Testing

Backend:
- `settings.service.test.ts` (unit): `clearHistory` with `mode: "all"` deletes
  every row; `mode: "olderThan"` deletes only rows older than the cutoff and
  leaves newer rows; returns the correct `count` in both cases.
- `settings.routes.test.ts` (integration, `app.request`): `401` without a
  token; `403` with a token minted `is_system: false` and `forecast:history-clear`
  stripped from `perms`; `200` with a valid `superToken`
  (`perms: ALL_PERMS, is_system: true`) asserting `data.count` and that the
  Prisma-level effect matches (row count before/after).
- `packages/shared/src/rbac/permissions.test.ts`: assert
  `PERMISSIONS.forecast.historyClear === "forecast:history-clear"` and that
  `isValidPermissionKey` accepts it.
- `packages/shared/.../history.schema.test.ts` (if present, else inline):
  `RequestForecastHistoryClearSchema` accepts both modes, rejects
  `days: 0`/negative/non-integer, rejects an unknown `mode`.

Frontend:
- `use.settings.test.ts`: `useActionClearHistory` posts the right body, invokes
  `settingsService.clearHistory`, and invalidates the `history` query key on
  success.
- `settings.service.test.ts` (FE): `clearHistory` calls `POST
  ${BASE}/history/clear` with the given body and parses the response through
  `ResponseForecastCountSchema`.
- `clear-history-dialog.test.tsx` (new): mode toggle switches the day input's
  visibility; submit calls the mutation with the expected payload for each
  mode; day input validates `min 1`; cancel does not call the mutation.
- `history-panel.test.tsx`: the trigger button renders only when
  `PERMISSIONS.forecast.historyClear` is present (via the existing `<Can>` test
  harness used elsewhere in this suite) and is absent otherwise.

## SOP Compliance — Backend (`docs/conventions/sop-design-rules.md`)

| Rule (ID) | Applies? | How the design satisfies it |
|---|---|---|
| Schema in `@erp/shared` only — BE re-exports (R005 / CS1) | yes | `RequestForecastHistoryClearSchema` added to `packages/shared/src/forecast/settings/history.schema.ts`; response reuses `ResponseForecastCountSchema` from `packages/shared/src/forecast/forecast.schema.ts`. `apps/api/.../settings.schema.ts` stays `export * from "@erp/shared/..."` only, no local `z.object` |
| Schema 4-pair + Iron Law (R005) | N/A | Action schema (clear command), not a CRUD resource — follows the `RequestActivityLogSchema` precedent (discriminated-union command schema alongside the feature's Response/Query pair), not derived `Create*/Update*` |
| Mutation handler logActivity (R002) | yes | `clearHistoryHandler` calls `logActivity(c, "DELETE", ...)` |
| ≥2 mutations → $transaction (R003) | N/A | Single `deleteMany` call |
| Single mutation try/catch (R007) | N/A | `deleteMany` never raises `P2025`/`P2002` — same as `pruneActivityLogs` |
| ApiResponse not c.json (R004) | yes | `sendSuccess(c, result, 200)` |
| Route default export (R006) | yes | New route registered on the existing default-exported `settingsRoute` |
| DB-isolation — only service touches prisma (D1) | yes | Only `settings.service.ts` imports `config/prisma`; controller/route call the service |
| Layer direction / naming / cycles (L1-L3, N1/N2, B1, C1, C2, S1) | yes | New functions added to existing `settings.{schema,service,controller,route}.ts` files; no new module, no cross-feature import |
| Index design (backend-database) | N/A | Filters on `created_at`, already covered by `@@index([created_at])`; no new column, no migration |
| Raw SQL safety (backend-service §B) | N/A | Prisma `deleteMany`, no raw SQL |
| HTTP status codes (backend-controller-routes) | yes | `200` — synchronous mutation with an immediate result, matching `finalizeHandler` |
| Type safety — no any, Record<string, any>, bare Function (R001) | yes | `RequestForecastHistoryClearDTO`/`ResponseForecastCountDTO` from Zod inference; typed `Prisma.ForecastConfigHistoryWhereInput` |
| Testing — unit + integration (backend-testing) | yes | Unit: `settings.service.test.ts`. Integration: `settings.routes.test.ts` (401/403 with `is_system:false`/200) |
| Import pipeline (backend-import-pipeline) | N/A | Synchronous, no BullMQ/Redis lock |
| Export CSV (backend-export-csv) | N/A | Not an export endpoint |

## SOP Compliance — Frontend (`docs/conventions/frontend-sop-design-rules.md`)

| Rule (ID) | Applies? | How the design satisfies it |
|---|---|---|
| Type safety — no any, as any, Record<string, any>, bare Function (F001) | yes | All new code typed via imported DTOs; no `any`/`Record<string, any>` |
| Return type `unknown` — use specific DTO (F006) | yes | `clearHistory` returns `Promise<ResponseForecastCountDTO>` |
| Mutation-hook naming (F002) | yes | `useActionClearHistory` |
| Component ≤400 lines (F003, advisory) | yes | `clear-history-dialog.tsx` is a small, single-purpose dialog |
| useMutation explicit generic (F004) | yes | `useMutation<ResponseForecastCountDTO, ApiClientError, RequestForecastHistoryClearDTO>` |
| No schema mirror — import from @erp/shared (F005, BLOCKING) | yes | Request/Response schemas imported from `@erp/shared`; no local `z.object` re-declaration |
| No cross-feature .service.ts import (FS1) | yes | All new code stays inside `features/forecast/settings/` |
| Layer direction (FL1-FL3) | yes | `history.schema.ts` (shared) → `settings.service.ts` → `use.settings.ts` → `clear-history-dialog.tsx`/`history-panel.tsx`; no upward import |
| Leaf-prefix naming (FN1) | yes | `clear-history-dialog.tsx` — no dotted-compound repeating an ancestor folder |

## Rollout Notes

- Existing `superToken`/`ALL_PERM_KEYS` seed fixtures used by backend tests
  need the new key to keep asserting `200`; `is_system: true` bypass makes
  this automatic for the seeded superadmin/developer positions, but any
  non-system role fixture that should hold the permission needs an explicit
  update via `PUT /rbac/positions/:id/permissions` (out of scope for this
  change — no existing non-system role is expected to need it immediately).
- No data migration: this only adds new code paths that operate on the
  existing `forecast_config_histories` table.
