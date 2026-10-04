# FG Edit forecast grouping

User request: add the same searchable Group forecast / Sumber mirror controls
to Edit FG. Continue the current feature branch and FULL EXECUTION workflow.
This expands the previous create-only grouping capability; no live data is
changed during implementation or testing.

## User behavior

Edit FG initializes group, role and mirror source from the existing FG/group
queries. Actors need inventory:fg:write plus forecast:read and forecast:settings
for the grouping controls and writes. Actors lacking grouping permissions can
still edit ordinary FG fields without querying Settings or sending grouping.

The existing ForecastGroupFields/SelectFilter components are reused. Mirror
source choices exclude the FG being edited. Group changes reset role/source;
role changes reset source. The user can attach an ungrouped FG, change role or
source within its group, move to another existing group, or select Tanpa grup.
No new group creation control is added.

Saving only ordinary FG fields omits grouping changes entirely. Existing
membership remains unchanged. Product/forecast-field edits and an explicit
grouping change save atomically through the existing PATCH endpoint. A stale
version keeps the form/draft open and reports 409; explicit grouping reload
refreshes its baseline without resetting unrelated unsaved product fields.
Background query updates must not silently overwrite the grouping draft.

## Canonical request contract

Add a new base schema/DTO pair in
packages/shared/src/inventory/fg/grouping/grouping.schema.ts:

```ts
RequestFGGroupingChangeSchema = {
  current: { id: UUID, version: positive integer } | null,
  next: RequestForecastGroupAssignmentSchema | null,
}
```

Objects are strict. All validation messages are Bahasa Indonesia. When current
and next identify the same group, their versions must match. Request DTO uses
z.input. This is a base subfeature schema, not a named update derivative.

Existing PATCH /api/app/inventory/fg/:slug continues composing its partial FG
schema at the route consumer. It omits the create-only forecast_group field,
then extends with optional forecast_group_change using the new shared schema.
Old requests stay compatible; the create-only field remains rejected by PATCH.
Create/Builder contracts and FG response shape remain unchanged.

Omitted forecast_group_change means preserve membership. A present change
must specify current and next, including explicit null. A stale current group
id/version or target version returns 409. Invalid structure/source/eligibility
returns existing 400 validation errors; malformed body returns 422. Missing
FG returns 404; permission failures remain 401/403. Success remains 200 with
existing ResponseFGSchema, activity log and field masking.

## Transaction and integrity

Reuse inventory/shared/fg-group.shared.ts for transaction-local grouping logic;
keep its existing create helper behavior unchanged. Before updating FG fields,
read its membership and lock affected source/target groups in sorted ID order
with conditional version increments. Capture canonical before snapshots under
those locks. Compare expected current membership again in the conditional
parameter write, preventing simultaneous ungrouped-to-different-group races.

Then perform existing FG/forecast-field writes, apply only this FG's assignment,
and append before/after GROUP UPDATE history for every affected group. Any error
rolls back product fields, parameter writes, group versions and history. Other
members' roles, EDAR, ACUAN, safety and sources are not rewritten.

New/moved members must be ACTIVE/FAVOURITE and not soft-deleted. An existing
member may remain in its current group under the same eligibility semantics as
Forecast Settings; detachment remains allowed. Preserve existing ACUAN; initialize
it from effective EDAR only when no reference exists, matching current assignment.
Detach clears group/role/source only, preserving numeric planning fields.

Reject moving/detaching an FG used as another member's mirror source; the user
must update those dependent members first. Mirror source must be another member
of the destination group. Reject cycles in the resulting group graph, consistent
with Forecast Settings validation. Missing role/source remains a readiness
warning, matching existing Create/Settings behavior.

## Frontend state/cache

A permission-gated Edit grouping component captures the current group version
and member configuration after initial query readiness. Its controlled draft
uses the shared assignment DTO; its submitted change uses the new shared change
DTO. No local wire schema mirror or new inline API fetch is introduced.

Current-group and destination-group versions are distinct when moving. Explicit
reload rebases grouping metadata; save errors never reinitialize ordinary field
values. Ordinary product form initialization occurs once per FG/slug rather than
on background refetch. Grouping mutations invalidate existing group/list/history,
forecast and FG caches through invalidateFGForecast.

## Database and SOP

No Prisma schema, migration, enum, environment variable or index change. Existing
FinishGoodForecastParam group/source FKs, ForecastGroup.version and history tables
cover the feature. Routes attach validation/permissions; controllers own HTTP,
activity and response wrapping; services/helpers remain transaction/DB-only.
Tagged SQL/Prisma parameters only. Shared contracts own DTOs; no coercion, unsafe
casts, permission invention or cross-feature service imports. Frontend keeps
semantic palette, existing layout and reusable controls under 400 lines.

## Acceptance

Shared RED/GREEN validates strict/current/next/null/same-group-version boundaries.
Real-DB service/route tests cover attach, role/source edit, move, detach, omission,
rollback, concurrent/stale versions, dependent sources, mirror cycle/self/cross-group,
eligibility, preserved other members/numeric values, permissions, history, masking
and actual serialized shared response parsing. Existing create grouping/Builder
regressions remain required.

Frontend tests cover permission query gating, current initialization, self-source
exclusion, ordinary-update omission, explicit edits/null detach, stale/reload draft
preservation, and cache invalidation. Existing logic/UI suites plus check/build
remain required. Browser remains skipped by the user's existing explicit choice;
component/API evidence does not prove live layout/focus or URL/request/rendering.

Self-review: endpoint compatibility, current/next version semantics, lock order,
atomicity, source dependencies/cycles, ACUAN preservation and UI reload behavior
are explicit. No unresolved database or response-contract prerequisite.
