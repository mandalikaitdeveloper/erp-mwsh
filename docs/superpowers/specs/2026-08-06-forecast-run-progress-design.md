# Forecast Run — Visible Progress + Auto-Refetch

**Date:** 2026-08-06
**Branch:** feature/forecast-rm
**Scope:** `apps/web/src/features/forecast/` (FG) and `apps/web/src/features/forecast/rm/` (RM)

## Problem

Clicking "Run Forecast" (FG) / "Run Forecast RM" (RM) enqueues a BullMQ job and
the dialog closes immediately (`onSuccess: () => onOpenChange(false)` in the
submit handler). The polling infra to track the job already exists
(`useForecastRunStatus` / `useForecastRmRunStatus`, `refetchInterval` that
stops on `completed`/`failed`) but nothing observes it — the dialog is gone by
the time it matters, and no query invalidation ever fires. Net effect: the run
looks like an invisible background process, and the forecast table shows stale
data until the user manually refreshes.

Both `forecast/components/run-dialog.tsx` (FG) and
`forecast/rm/components/run-dialog.tsx` (RM) have the identical bug — same
component shape, same hook shape (`useActionRunForecast[Rm]` /
`useForecastRun[Rm]Status`). Fix both.

## Goal

- Dialog stays open while the job is `queued`/`active`, showing live progress
  (processed RM/FG count, processed record count) — no fake percentage, since
  the API doesn't report a total-eligible count.
- On `completed`: invalidate the forecast list query so the table auto-refreshes,
  show a brief success summary, then auto-close.
- On `failed`: show the error inline, do not silently close.
- Manual close (Batal / X / overlay click) is disabled while `queued`/`active`
  — the BullMQ job is fire-and-forget and can't be cancelled from the FE, so
  closing early would only hide progress, not stop the job.

## Non-goals

- No backend/schema changes. `ResponseForecastRmRunStatusDTO` /
  `ResponseForecastRunStatusDTO` already carry `state`, `progress`, `result`,
  `error` — sufficient for this design.
- No job cancellation.
- No cross-page/global progress indicator (e.g. surviving navigation away from
  the page). Out of scope — dialog-scoped only, per user decision during
  brainstorming.

## Design

### State machine (per dialog instance)

Driven by `runForecast.jobId` (local `useState` in
`useActionRunForecast[Rm]`, already persists across dialog open/close since
the dialog component stays mounted — see `forecast/rm/components/index.tsx:186`)
and `runStatus.data?.state`:

1. **Idle** (`jobId === null`): show the form (period/horizon/model selects).
   Batal/X active.
2. **Running** (`jobId !== null`, `state` is `undefined`/`queued`/`active`):
   replace form with spinner + counters from `runStatus.data.progress`:
   `"Memproses... {processed_rm_count} RM / {processed_record_count} record diproses"`.
   Batal/X disabled; `Dialog`'s `onOpenChange` is a no-op while running (block
   overlay-click/Esc close too).
3. **Completed** (`state === "completed"`): invalidate list query once (on the
   transition into this state), show `result.message` +
   `processed_rm_count`/`skipped_rm_count` summary, auto-close after 1000ms,
   then `clearJob()`.
4. **Failed** (`state === "failed"`): show `error` message + a Tutup button
   (re-enabled). Clicking Tutup closes dialog and calls `clearJob()`. Does
   **not** invalidate (nothing changed).

### Hook changes (`use.forecast.ts` / `rm/use.rm.ts`)

`useActionRunForecast[Rm]` already returns `{ ...mutation, jobId, clearJob }` —
unchanged.

`useInvalidateForecastRm` (and its FG equivalent `useInvalidateForecast`) are
file-private (not exported) — they're only called today from other action
hooks in the same file. The dialog component can't reach them directly, and
routing invalidation through the component would violate layer direction
(FL1-FL3: side effects on query state belong in the hooks layer, not
components). So the invalidate-on-completion effect goes inside
`useForecastRm[Rm]RunStatus` itself, e.g. (RM version):

```ts
export function useForecastRmRunStatus(jobId: string | null) {
    const invalidate = useInvalidateForecastRm();
    const query = useQuery({
        ...forecastRmQueries.runStatus(jobId ?? ""),
        enabled: jobId !== null,
    });
    useEffect(() => {
        if (query.data?.state === "completed") invalidate();
    }, [query.data?.state, invalidate]);
    return query;
}
```

The effect's dependency array (`query.data?.state`) only re-fires on an actual
state transition, so invalidation happens exactly once per completed run, not
once per poll tick. Mirror the same change in `useForecastRunStatus` (FG)
using `useInvalidateForecast`. The dialog stays purely declarative — it reads
`runStatus.data?.state` to pick which block to render and never calls
invalidate itself.

### Component changes (`run-dialog.tsx`, both FG and RM)

- Remove `onSuccess: () => onOpenChange(false)` from the submit handler's
  `runForecast.mutate(values, {...})` call — keep `onError` only.
- Replace the single completed/failed `useEffect` with state-specific effects:
  - transition-to-`completed` → call invalidate hook, `setTimeout` 1000ms →
    `onOpenChange(false)` + `clearJob()`.
  - transition-to-`failed` → no auto-action (user must click Tutup).
- Conditionally render: form block only when `jobId === null`; running block
  when running; completed block when `state === "completed"`; failed block
  when `state === "failed"`.
- `Dialog`'s `onOpenChange` prop wraps the parent's: ignore the close request
  while running.
- Batal button `disabled` when running; label changes to "Tutup" and stays
  enabled in the failed state.

## SOP Compliance

| Rule (ID) | Applies? | How the design satisfies it |
|-----------|----------|-----------------------------|
| Type safety — no any, as any, Record<string, any>, bare Function (F001) | Yes | New code only reads existing typed DTO fields (`ResponseForecastRmRunStatusDTO`/FG equivalent); no new `any`/casts introduced. |
| Return type `unknown` — use specific DTO (F006) | N/A | No new exported functions with a return type in this change. |
| Mutation-hook naming (F002) | Yes | No new mutation hooks added; existing `useActionRunForecast[Rm]` already follows `useAction*`. |
| Component ≤400 lines (F003, advisory) | Yes | `run-dialog.tsx` (RM/FG) currently ~110 lines; adding 3 conditional blocks stays well under 400. |
| useMutation explicit generic (F004) | N/A | No new `useMutation` call added. |
| No schema mirror — import from @erp/shared (F005, BLOCKING) | Yes | Uses existing `@erp/shared` DTOs only (`ResponseForecastRmRunStatusDTO` / FG equivalent); no local schema added. |
| No cross-feature .service.ts import (FS1) | Yes | FG and RM stay in their own feature folders; no cross-import between them. |
| Layer direction (FL1-FL3) | Yes | Change stays within existing layers: `queries.ts` (invalidate helper, already present) → hooks (`use.forecast.ts`/`use.rm.ts`, no new exports) → component (`run-dialog.tsx`). No upward imports introduced. |
| Leaf-prefix naming (FN1) | N/A | No new files. |

## Files touched

- Modify: `apps/web/src/features/forecast/use.forecast.ts` (`useForecastRunStatus`, add invalidate-on-completion effect)
- Modify: `apps/web/src/features/forecast/rm/use.rm.ts` (`useForecastRmRunStatus`, add invalidate-on-completion effect)
- Modify: `apps/web/src/features/forecast/components/run-dialog.tsx`
- Modify: `apps/web/src/features/forecast/rm/components/run-dialog.tsx`
- Test: `apps/web/src/features/forecast/run-dialog.test.tsx` (new)
- Test: `apps/web/src/features/forecast/rm/run-dialog.test.tsx` (new)

No changes to `*.queries.ts`, `*.service.ts`, or `@erp/shared` schemas —
`useInvalidateForecastRm` (`forecast/rm/use.rm.ts:160-163`) and its FG
equivalent stay file-private, called only from within their own
`use.[forecast|rm].ts` file.
