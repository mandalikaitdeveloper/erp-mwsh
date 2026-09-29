# Forecast Others Bulk Reset and Table Consistency — Design Spec

Date: 2026-09-29  
Branch: `feature/forecast-member-order`  
Status: Draft for user review  
Scope: Forecast Others backend bulk reset and frontend table behavior/presentation

## Problem

Forecast Others has only per-row reset and its table does not expose the same
multi-select actions and table controls as Forecast Master. The generic FG
bulk-reset operation has no `is_others` restriction, so it must not be called
directly by this page for bulk reset.

## Approved decisions

1. Bulk reset follows Forecast Master semantics: reset only selected FG Others,
   starting from the selected start month/year and forward. Past periods and
   `FINALIZED` rows remain untouched.
2. Forecast Others keeps its domain-specific columns and content. Table
   interaction and presentation follow the active Forecast Master pattern:
   multi-select, selected-action toolbar, sortable code, and DataTable column
   controls/reordering/visibility.
3. Backend bulk reset has an Others-specific route and only resolves active,
   non-deleted `FinishGood` rows where `is_others = true`.
4. Existing per-row reset behavior is outside this change.
5. No UAT document or browser/UAT execution is requested by the user. Existing
   repository checks and a focused visual inspection remain implementation
   verification requirements; do not create a standalone UAT deliverable.

## Scope

### Backend

- Add `PATCH /forecast/others/bulk-reset` with `forecast:adjust` permission.
- Reuse the canonical `RequestForecastSchema` selection of `fg_slugs`, `month`,
  and `year`, and the existing `ResponseForecastResetSchema`; no shared DTO or
  database change is expected.
- Reuse the established transactional reset semantics: forecast and safety
  stock are deleted only for periods at or after the requested period whose
  forecast status is not `FINALIZED`.
- Resolve requested slugs with `is_others = true` and `deleted_at = null` as a
  server-side invariant. Regular FG, deleted FG, unknown slugs, and selected
  Others with no resettable forecast are skipped and reflected by
  `skipped_count`; they must never be mutated by this endpoint.
- Keep activity logging consistent with the existing bulk reset, identifying
  the operation as an Others bulk reset.
- Update the existing Forecast Others scope README, frontend integration
  contract, and Postman entry for the endpoint. Do not create a standalone
  UAT/browser checklist per the user's instruction.
- Add service/route tests for successful Others reset, forward-period behavior,
  finalized preservation, mixed regular/Others slug isolation, unknown slugs,
  and permission validation.

### Frontend

- Add controlled `RowSelectionState` to Forecast Others, keyed by `fg_slug`,
  with selection reset when start period or page changes, following Forecast
  Master behavior.
- Show the same selected-count action toolbar and permission-gated Bulk Reset
  action used by Forecast Master. Open a confirmation dialog listing selected
  codes and explaining forward-only reset plus preservation of past/finalized
  periods.
- Add a Forecast Others bulk-reset service/action hook targeting the dedicated
  endpoint. Invalidate Forecast Others and relevant Forecast query caches on
  success and report deleted/skipped counts.
- Keep all existing Others-specific columns and row actions. Align the
  Forecast Others table ID/persisted controls, sortable code header, column
  visibility/reordering behavior, row-selection styling, and surrounding table
  treatment with active Forecast Master conventions without changing the
  business content or filter semantics.
- Gate both row selection and bulk action with `forecast:adjust`.
- Preserve CSV/print, filters, period/horizon controls, manual edits,
  finalization, and pagination.

## Contract

| Method | Path | Permission | Request | Response |
|---|---|---|---|---|
| PATCH | `/forecast/others/bulk-reset` | `forecast:adjust` | Existing forecast reset fields: `fg_slugs`, `month`, `year` | Existing `ResponseForecastResetSchema`: `forecast`, `safety_stock`, `skipped_count` |

The endpoint owns the `is_others=true` boundary regardless of which slugs the
client submits. The generic `/forecast/bulk-reset` remains unchanged for
Forecast Master.

## Non-goals

- Changing database schema, shared Zod schemas, generic Forecast Master reset,
  or per-row reset behavior.
- Changing Forecast Others columns, calculations, filters, permission keys,
  or finalize semantics.
- Creating or running a standalone UAT/browser test checklist.

## Acceptance criteria

1. A user with `forecast:adjust` can select multiple current-page FG Others and
   invoke Bulk Reset from the selected-action toolbar.
2. Confirmation clearly shows the selected FG codes and the reset period rule;
   cancel performs no mutation.
3. The endpoint deletes only non-finalized Others forecast/safety-stock rows
   from the requested start period forward; historical and finalized rows are
   preserved.
4. Regular FG, deleted FG, and unknown FG slugs submitted to the Others
   endpoint are not mutated, and are included in the skipped count.
5. A successful reset closes the dialog, clears selection as appropriate,
   invalidates the relevant Forecast caches, and reports reset/skipped totals.
6. Forecast Others retains its domain-specific table data while selection,
   sorting, column controls, toolbar, pagination, and table styling follow the
   active Forecast Master pattern.
7. Users lacking `forecast:adjust` cannot select rows or invoke bulk reset.
8. Relevant API tests, frontend action/query tests as required by testing
   policy, typecheck, and repository gates pass; affected UI states are visually
   inspected without creating a separate UAT deliverable.

## Database and compatibility decision

No migration or Prisma generation is expected: `FinishGood.is_others`, the
forecast/safety-stock relations, and the request/response schemas already
exist. This is a scoped service/route and frontend integration change, with the
Others-only filter enforced in the backend transaction's FG resolution.
