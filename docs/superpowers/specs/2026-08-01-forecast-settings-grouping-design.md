# Forecast Settings and FG Grouping Design

**Date:** 2026-08-01  
**Status:** Approved design  
**Branch:** `feature/forecast-settings-implementation`  
**Scope boundary:** `/forecast/settings`

## 1. Purpose

Build the complete Forecast configuration plane before implementing the percentage calculation engine. The feature lets authorized users configure global Forecast settings, explicit Finish Good (FG) groups, member roles, ACUAN and EDAR percentages, monthly growth assumptions, bootstrap suggestions, readiness diagnostics, and audit history.

The current Forecast Run remains on the existing `MODEL` engine. This release stores configuration needed by the future percentage engine but does not calculate or persist percentage-based Forecast results.

## 2. Locked Decisions

- The feature is contained under one `forecast/settings` backend and frontend boundary.
- RM grouping is out of scope and will receive a separate design.
- `ForecastSetting.forecast_method` is the only method field. Its default and only selectable value in this release is `MODEL`.
- The UI displays `PERCENTAGE` as disabled until its engine is implemented. There are no temporary `configured_method` or `runtime_method` fields.
- Global sales history and safety windows default to `3` and `4`, respectively, but both are editable in the range `1..12`.
- FG grouping is persisted explicitly. Runtime name matching never determines authoritative membership.
- The reference implementation at `/Users/mandalika/Documents/Mandalika/erp-v0.1.1/api/src/module/application/forecast/forecast.service.ts` informs a pure bootstrap suggestion algorithm.
- The suggestion algorithm is centralized and tested code. It does not hardcode member IDs or persisted group results.
- Bootstrap processes only Forecast-eligible (`ACTIVE` or `FAVOURITE`), non-deleted FG records that are not already grouped.
- Bootstrap output is preview-only until an authorized user confirms it.
- Existing groups and manual corrections are never changed by a later bootstrap.
- Suggested group identity uses normalized base name only, including removal of the `HAMPERS` prefix. Category/type and size influence suggested role, not group identity.
- A group uses `is_others: boolean`; `OTHERS` is not an enum or member role.
- Member roles are `ANCHOR`, `MIRROR`, `FULL_ATOM`, and `INDEPENDENT`.
- Group configuration may be saved while incomplete. Readiness issues are diagnostics, not save failures.
- Structural violations remain errors: duplicate membership, self-mirror, mirror across groups, mirror cycles, stale aggregate versions, and inactive/deleted additions.
- `distribution_percentage` remains EDAR. A new `reference_distribution_percentage` stores ACUAN.
- ACUAN is nullable so an intentional `0` remains distinguishable from an uninitialized value. When an FG first enters a Forecast Group, group create or bootstrap confirmation copies the active EDAR into ACUAN only when ACUAN is `null`. Existing ACUAN, including intentional `0`, is preserved across bootstrap, group deletion, and regrouping. Later ACUAN and EDAR edits are independent.
- ACUAN, EDAR, and SAFETY are percentage points in `0..200`; values such as `125%` are valid. Group EDAR/ACUAN totals may differ from `100%` and produce diagnostics rather than validation failures.
- ACUAN, EDAR, z-value, lead time, and safety percentage remain in `FinishGoodForecastParam` when a group is deleted.
- Deleting a group clears membership, role, and mirror source only.
- Growth is stored in percentage points within `-100..999.99`. `0` is valid and differs from a missing record.
- Mutation reasons are optional. Actor, timestamp, action, and before/after state are mandatory.
- `%EDAR` (`distribution_percentage`) and `%SAFETY` (`safety_percentage`) remain writable through Inventory FG create, update, and import under the existing `inventory:fg:write` authority. Forecast Settings is an additional authorized EDAR editor gated by `forecast:edar-manage`, and an additional authorized SAFETY editor within the group aggregate gated by `forecast:settings`; it does not replace or revoke the Inventory FG write path.
- Group edits use aggregate save and optimistic concurrency, not autosave.
- Audit history is retained without an application-level limit and exposed through server-side pagination.

## 3. Scope

### 3.1 In Scope

- Extend the Forecast settings singleton.
- Create explicit FG Forecast Groups and member configuration.
- Search Forecast-eligible FG records from the existing `FinishGood` table by code or name.
- Preview and confirm reference-based grouping suggestions.
- Configure annual monthly growth assumptions.
- Compute and expose configuration diagnostics/readiness.
- Add field-sensitive permissions for ACUAN and EDAR.
- Record and display unified configuration audit history.
- Build one responsive Forecast Settings workspace at `/forecast/settings`.

### 3.2 Out of Scope

- RM Forecast Settings or RM grouping.
- Percentage calculation engine.
- Percentage-aware Forecast Run or worker changes.
- Writing or changing `Forecast` and `FGSafetyStock` result rows from Settings.
- Manual Forecast seed/copy.
- EDAR-versus-ACUAN calculation comparison.
- Accuracy, WMAPE, bias, and actual-sales reports.
- Import/export files for settings or groups.
- UI editing of bootstrap classification rules.
- Automatic regrouping after master-data or algorithm changes.
- General Inventory FG management. This feature preserves the existing Inventory FG `%EDAR` and `%SAFETY` create/update/import contract without otherwise redesigning that module.

## 4. Architecture

The configuration plane consists of four independently testable business areas behind one route boundary. They are implemented in the canonical feature layers, not in an `internal/` directory or repository layer:

1. Global settings owns method availability, windows, and the existing lead-time toggle inside `settings.service.ts`.
2. FG group aggregate owns group identity, membership, roles, mirror links, ACUAN, EDAR, and readiness inside `settings.service.ts`.
3. Monthly growth owns one optional percentage value per calendar month inside `settings.service.ts`.
4. Unified audit owns immutable before/after records for all configuration mutations inside `settings.service.ts`.

Bootstrap suggestion is a pure domain operation in `settings.bootstrap.engine.ts` at the feature root. It receives already-filtered metadata and returns candidates without writing to the database. Diagnostics are implemented in `settings.diagnostics.engine.ts`. Bootstrap confirmation accepts a user-reviewed candidate payload and persists it through the same aggregate validation rules used by normal group creation in `settings.service.ts`.

```mermaid
flowchart LR
    UI[Forecast Settings Workspace] --> API[/forecast/settings]
    API --> Global[Global Settings]
    API --> Groups[FG Group Aggregate]
    API --> Growth[Monthly Growth]
    API --> Audit[Unified Audit]
    Groups --> Suggest[Pure Bootstrap Suggestion]
    Suggest --> FG[(FinishGood)]
    Groups --> Param[(FinishGoodForecastParam)]
    Global --> Setting[(ForecastSetting)]
    Growth --> Percentage[(ForecastPercentage)]
    Global --> AuditDB[(ForecastConfigHistory)]
    Groups --> AuditDB
    Growth --> AuditDB
    Run[Existing Forecast Run] --> Model[MODEL Engine]
```

### 4.1 Monorepo Development Flow

The shared Zod contract in `packages/shared` is the only BE/FE fork point. Once that contract is committed, backend and frontend work proceed independently and in parallel. Frontend does not wait for Prisma migration, generated Prisma types, service, controller, or route completion.

Backend-internal order remains Database, Shared Schema/Re-export, Service, Controller/Routes, then Testing. Frontend independently follows Shared DTO imports, Service, Query Options/Hooks, UI, then Testing.

## 5. Directory Boundaries

### 5.1 Shared Contract

```text
packages/shared/src/forecast/settings/
├── settings.schema.ts
├── group.schema.ts
├── fg-option.schema.ts
├── bootstrap.schema.ts
├── percentage.schema.ts
└── history.schema.ts
```

Each file exports only the canonical pairs used by its routes: global settings uses Request + Response; groups use Request + Response + Query + Param; FG options use Query + Response; bootstrap preview uses Request + Response and exposes a reusable non-persisted candidate base; percentages use Request + Response + Query; history uses Query + Response. Create/update/confirm runtime variants are composed inline by route consumers with `.omit()`/`.required()`/`.extend()` and are never exported as `RequestCreate*` or `RequestUpdate*` mirrors. Shared enums are exported from `@erp/shared`.

### 5.2 Backend

```text
apps/api/src/modules/application/forecast/settings/
├── settings.schema.ts
├── settings.service.ts
├── settings.controller.ts
├── settings.route.ts
├── settings.bootstrap.engine.ts
└── settings.diagnostics.engine.ts
```

`settings.schema.ts` only re-exports `@erp/shared/forecast/settings/*`. Pure bootstrap and diagnostics engines use the N1-approved `.engine.ts` suffix and consume DTOs and enums from `@erp/shared`; algorithm-only metadata that never crosses the wire is a non-exported type in its consumer file. No local DTO mirror, repository layer, or extra service-unit directory is allowed. All Prisma access and business orchestration remain in the functional `settings.service.ts`; controllers and routes stay thin. `forecast.route.ts` mounts `settings.route.ts` at `/settings`; the public URLs do not change.

### 5.3 Frontend

```text
apps/web/src/features/forecast/settings/
├── settings.service.ts
├── settings.queries.ts
├── use.settings.ts
└── components/
    ├── settings-page.tsx
    ├── settings-sidebar.tsx
    ├── global-settings-panel.tsx
    ├── group-workspace.tsx
    ├── group-list.tsx
    ├── group-member-editor.tsx
    ├── bootstrap-preview-dialog.tsx
    ├── percentage-grid.tsx
    └── history-panel.tsx
```

The existing thin route remains:

```text
apps/web/src/app/(application)/forecast/settings.tsx
```

No local frontend schema mirror is created. Components import DTOs and enums directly from `@erp/shared`.

## 6. Data Model

### 6.1 Enums

```prisma
enum ForecastMethod {
  MODEL
  PERCENTAGE
}

enum ForecastRole {
  ANCHOR
  MIRROR
  FULL_ATOM
  INDEPENDENT
}

enum ForecastHistoryEntity {
  SETTINGS
  GROUP
  PERCENTAGE
  BOOTSTRAP
}

enum ForecastHistoryAction {
  CREATE
  UPDATE
  DELETE
  CONFIRM
}
```

`PERCENTAGE` exists in the contract for the final model but cannot be selected by this release's update validation. `is_others` remains a boolean.

### 6.2 ForecastSetting

Extend the singleton with:

- `forecast_method ForecastMethod @default(MODEL)`
- `sales_history_months Int @default(3)`
- `safety_window_months Int @default(4)`

Retain `use_lead_time`, `updated_by`, and `updated_at`. Service validation enforces both windows in `1..12` and rejects attempts to activate `PERCENTAGE` until the engine feature removes that guard.

### 6.3 ForecastGroup

Add:

- UUID `id`.
- Display `name`.
- Unique normalized `name_key`.
- `is_others Boolean @default(false)`.
- `version Int @default(1)` for optimistic concurrency.
- `created_by`, `updated_by`, `created_at`, and `updated_at`.
- Relation to member parameters.

Indexes cover normalized-name lookup, `is_others` filtering, and updated-time ordering where used.

### 6.4 FinishGoodForecastParam

Extend with:

- `reference_distribution_percentage Decimal(5,2)?` for ACUAN; `null` means uninitialized and `0` is an intentional value.
- Nullable indexed `forecast_group_id`.
- Nullable indexed `forecast_role`.
- Nullable indexed `mirror_source_fg_id` self-relation named `ForecastParamMirror`, plus inverse `mirror_targets FinishGoodForecastParam[]` on the same relation.
- Relation to `ForecastGroup` with group deletion setting `forecast_group_id` to null.
- Self-relation uses the same UUID/string FK type as `fg_id` and `onDelete: SetNull`.

The service explicitly clears role and mirror source when deleting a group because FK behavior alone only clears the group ID. EDAR, ACUAN, safety, z-value, and lead time are retained. Because ACUAN remains non-null after its first initialization, regrouping never copies EDAR over that retained ACUAN.

Add a composite index on `(forecast_group_id, forecast_role)` for group member and readiness queries. Direct membership on the one-to-one FG param guarantees one group per FG.

### 6.5 ForecastPercentage

Add one record per `(year, month)`:

- `value Decimal(7,2)` in percentage points.
- `updated_by`, `created_at`, and `updated_at`.
- Unique `(year, month)`.
- Index supporting year-ordered month retrieval if not satisfied by the unique index query plan.

A missing record means unconfigured. A record with `value=0` means configured flat growth.

### 6.6 ForecastConfigHistory

Add an immutable unified history model:

- `id`.
- `entity_type` and nullable `entity_id`.
- `action`.
- Validated JSON `before` and `after` snapshots, each nullable where creation/deletion requires it.
- Nullable `group_id` for efficient group filtering without parsing JSON.
- `actor_email`.
- Optional `reason`.
- `created_at`.

Indexes support `(created_at)`, `(entity_type, created_at)`, `(group_id, created_at)`, and `(actor_email, created_at)` filters. Services validate typed snapshots before persistence and response serialization.

`entity_id` is an opaque bounded string because entity identities differ: group IDs are UUIDs, global settings use singleton identity `1`, and percentage operations may use a `YYYY-MM` period key. `group_id`, when present, is always a UUID and is the indexed group filter.

History entity types are `SETTINGS`, `GROUP`, `PERCENTAGE`, and `BOOTSTRAP`. Member changes are nested inside the `GROUP` aggregate snapshot and never produce standalone `MEMBER` rows. Typed snapshots use a discriminated `kind` union matching those four entities: settings snapshots contain the four global setting values; group snapshots contain one immutable aggregate snapshot; percentage snapshots contain ordered period/value entries; bootstrap snapshots contain normalized-name-ordered group snapshots whose members are FG-code ordered. This permits bootstrap arrays without accepting arbitrary untyped JSON records.

History has no update or delete service/route. List ordering is deterministic by `(created_at DESC, id DESC)` so pagination does not reorder events that share a timestamp.

## 7. FG Group Domain Rules

### 7.1 Aggregate Save

- The client sends group identity, expected version, complete member state, and optional reason.
- The service loads the current aggregate and compares the expected version.
- A mismatch returns `409` without overwriting either side.
- Authorization is computed from the actual field diff, not merely the endpoint.
- Structural validation runs before mutation.
- Group, member params, version increment, and `ForecastConfigHistory` domain audit are written in one transaction.
- Diagnostics are recalculated from persisted state and returned with the aggregate.

The normal controller `logActivity` call is a separate fail-safe request activity written only after service success, as required by R002. It is not part of the domain transaction and must not be confused with transactional `ForecastConfigHistory`.

### 7.2 Structural Errors

The following reject the entire request:

- FG does not exist, is deleted, or is not Forecast-eligible (`ACTIVE` or `FAVOURITE`) when newly added.
- FG is already a member of another group.
- Duplicate FG appears in the payload.
- `MIRROR` source is missing from the same group when supplied as an asserted valid relation.
- Source equals target.
- Mirror links form a direct or indirect cycle.
- Group name normalization collides with another group.
- Expected version is stale.

### 7.3 Non-Blocking Diagnostics

The following may be persisted and returned as structured warnings:

- Member role is not assigned during staged setup.
- A `MIRROR` member has no source yet.
- Previously configured source later becomes unavailable.
- Group has no `ANCHOR`.
- Total EDAR differs from `100%`.
- Total ACUAN differs from `100%`.
- Member becomes inactive or deleted after configuration.
- `is_others` group contains metadata that does not match the suggestion heuristic.

Each diagnostic has a stable code, severity, optional FG slug, optional field, and human-readable details.

### 7.4 Group Deletion

Deletion runs in one transaction:

1. Verify the group exists and the requester has `forecast:settings`.
2. Clear member `forecast_group_id`, `forecast_role`, and `mirror_source_fg_id`.
3. Delete the group.
4. Write activity and audit records containing the prior aggregate.

Existing EDAR, ACUAN, safety percentage, z-value, and lead time remain unchanged.

## 8. Bootstrap Suggestion

The suggestion engine is a pure function over normalized FG metadata. It returns candidate groups and diagnostics and has no Prisma dependency.

### 8.1 Inputs

- FG slug, code, and name.
- Category slug/name.
- Size.
- Existing EDAR and ACUAN. A `null` ACUAN candidate is initialized from EDAR only when the FG is first persisted into a group; an existing non-null ACUAN is preserved.
- The service filters status `ACTIVE | FAVOURITE`, `deleted_at=null`, and empty membership before invoking the pure suggestion.
- `fg_id`, deleted state, status, and `forecast_group_id` remain persistence details in the service and are not pure-suggestion inputs.

Pure bootstrap and diagnostics use DTOs and enums from `@erp/shared`. Metadata used only for classification is defined as a non-exported type in the consuming unit; no local DTO mirror or `settings.types.ts` is introduced.

### 8.2 Rules Derived From the Reference

Group key is the uppercased, trimmed FG name after removing one leading `HAMPERS` prefix. Category slugs are compared case-insensitively after normalization.

| Priority | Metadata | Suggested group/member result |
|---|---|---|
| 1 | Category slug matches an `is_others` family: contains `display`, `kertas`, `botol`, `paper-bag`, `kartu-garansi`, `canvas-bag`, `box-uk`, or `others` | Set candidate group `is_others=true`; suggest `INDEPENDENT` because this release only configures the later manual workflow |
| 2 | Category `atomizer` | `FULL_ATOM` |
| 3 | Category `edp`, `hampers-edp`, `parfum`, `perfume`, `hampers-parfum`, or `hampers-perfume`, with size `100`, `110`, or `120` | `ANCHOR` |
| 4 | Regular `edp`, `parfum`, or `perfume` at size `100`, `110`, `120`, or `2`, and a corresponding same-family Hampers anchor exists in the candidate group | `MIRROR` to the deterministic Hampers source |
| 5 | Hampers or regular EDP/Parfum size `2` with a corresponding same-category anchor at size `100`, `110`, or `120` | `MIRROR` to that anchor |
| 6 | All other recognized or unrecognized metadata | `INDEPENDENT`; emit an ambiguity diagnostic when category or size was insufficient for a stronger role |

Mirror source selection prefers size `100`, then `110`, then `120`, and then the lowest FG code as a deterministic tie-breaker. A user may replace the suggestion before confirmation. The vocabulary and precedence live in pure constants/tests beside the suggestion unit, not scattered service branches. IDs and authoritative membership are never embedded in code.

### 8.3 Preview and Confirm

Preview queries only `ACTIVE` or `FAVOURITE`, non-deleted, ungrouped FG records. It performs no writes. The UI may change every suggested field.

Confirm treats the reviewed payload as authoritative input, then re-queries affected FG records inside the transaction. If any candidate became unavailable or grouped after preview, the whole confirmation returns `409`. No partial groups are persisted.

Preview candidates never carry persisted group IDs, versions, or timestamps. Confirmation accepts `{ groups: candidateGroups, reason? }` and returns `{ groups: persistedAggregates, diagnostics }` with status `201`. Its service batches all submitted FG slugs into one relation-aware query, validates them in memory, and does not query once per candidate/member.

## 9. Monthly Growth

- GET by year returns exactly 12 slots ordered January through December.
- Missing database rows serialize as `value: null`.
- Explicit zero serializes as `value: 0`.
- PUT accepts a bulk set of changed month/value pairs and optional reason. `value:null` deletes that period and restores the missing state.
- Validation enforces month `1..12`, year `2000..2100`, unique periods per payload, and non-null values `-100..999.99`.
- Existing equal values cause no database update and no history row.
- All changed periods and their history records commit atomically.
- Readiness reports configured and missing periods; it does not run Forecast.

## 10. API Contract

All endpoints are mounted below `/api/app/forecast/settings` and explicitly gated.

| Method | Path | Permission | Success | Purpose |
|---|---|---|---|---|
| GET | `/forecast/settings` | `forecast:read` | 200 | Read singleton global settings |
| PUT | `/forecast/settings` | `forecast:settings` | 200 | Update MODEL-safe global settings |
| GET | `/forecast/settings/groups` | `forecast:read` | 200 | Paginated group list and readiness summary |
| GET | `/forecast/settings/groups/:id` | `forecast:read` | 200 | Read group aggregate |
| POST | `/forecast/settings/groups` | `forecast:settings` plus field permissions for supplied ACUAN/EDAR diffs | 201 | Create group aggregate |
| PUT | `/forecast/settings/groups/:id` | Field-sensitive | 200 | Update group aggregate |
| DELETE | `/forecast/settings/groups/:id` | `forecast:settings` | 200 | Delete group and detach members |
| GET | `/forecast/settings/fg-options` | `forecast:read` | 200 | Search Forecast-eligible FG by code/name |
| POST | `/forecast/settings/groups/bootstrap-preview` | `forecast:read` | 200 | Produce no-write suggestions |
| POST | `/forecast/settings/groups/bootstrap-confirm` | `forecast:settings` plus field permissions for supplied ACUAN/EDAR diffs | 201 | Atomically persist reviewed suggestions |
| GET | `/forecast/settings/percentages` | `forecast:read` | 200 | Return annual 12-slot growth grid |
| PUT | `/forecast/settings/percentages` | `forecast:settings` | 200 | Atomically update changed growth values |
| GET | `/forecast/settings/history` | `forecast:read` | 200 | Paginated filtered audit history |

### 10.1 Shared Wire Shapes

All responses use the project `sendSuccess(c, data, status)` envelope. Paginated data uses `{ items, total, page, take, query }`. List defaults are `page=1`, `take=25`; `take` is bounded to `1..100`. Search uses `z.string().trim().max(100).transform(value => value || undefined).optional()`.

The shared contract locks these domain shapes before BE/FE implementation:

```ts
type ForecastRole = "ANCHOR" | "MIRROR" | "FULL_ATOM" | "INDEPENDENT";
type ForecastMethod = "MODEL" | "PERCENTAGE";

type ForecastSetting = {
  forecast_method: ForecastMethod;
  use_lead_time: boolean;
  sales_history_months: number;
  safety_window_months: number;
  updated_by: string | null;
  updated_at: Date;
};

type ForecastGroupMember = {
  fg_slug: string;
  fg_code: string;
  fg_name: string;
  role: ForecastRole | null;
  mirror_source_fg_slug: string | null;
  reference_distribution_percentage: number | null;
  distribution_percentage: number;
  safety_percentage: number;
  is_forecast_eligible: boolean;
};

type ForecastDiagnosticCode =
  | "MISSING_ROLE"
  | "MISSING_MIRROR_SOURCE"
  | "INVALID_MIRROR_SOURCE"
  | "NO_ANCHOR"
  | "EDAR_TOTAL_NOT_100"
  | "ACUAN_TOTAL_NOT_100"
  | "FG_NOT_ELIGIBLE"
  | "AMBIGUOUS_SUGGESTION";

type ForecastDiagnostic = {
  code: ForecastDiagnosticCode;
  severity: "WARNING";
  fg_slug?: string;
  field?: string;
  details: string;
};

type ForecastGroupSummary = {
  id: string;
  name: string;
  is_others: boolean;
  version: number;
  member_count: number;
  warning_count: number;
  totals: { edar: number; acuan: number };
  updated_at: Date;
};

type ForecastGroupAggregate = {
  id: string;
  name: string;
  is_others: boolean;
  version: number;
  members: ForecastGroupMember[];
  diagnostics: ForecastDiagnostic[];
  totals: { edar: number; acuan: number };
  created_at: Date;
  updated_at: Date;
};

type ForecastPercentageSlot = {
  year: number;
  month: number;
  value: number | null;
  updated_by: string | null;
  updated_at: Date | null;
};
```

Group create/update base requests carry `{ name, is_others, version?, members, reason? }`; member mutation identity is `fg_slug`, never a display label or raw UUID. The POST route validates `RequestForecastGroupSchema.omit({ version: true })`; the PUT route validates `RequestForecastGroupSchema.required({ version: true })`. These runtime variants remain inline consumers, not shared named derivative exports.

Group list items use the explicit `ForecastGroupSummary` read model and never load all member rows merely to render the left workspace list. Group detail/create/update responses use `ForecastGroupAggregate`. Group delete returns a canonical mutation response `{ message: string }`.

FG options have their own Query + Response contract: bounded normalized search with page/take and items containing `fg_slug`, nullable `fg_code`, `fg_name`, and eligible FG status. The list envelope is `PaginatedResponse<ResponseForecastFgOptionDTO, QueryForecastFgOptionDTO>` at the service consumer; no `ResponseList*Schema` is created.

Bootstrap preview accepts `{ search? }`, normalizes whitespace-only search to absent, and returns editable `RequestForecastBootstrapCandidateDTO` aggregates without persisted IDs/version/timestamps. Bootstrap confirm validates an inline composition `z.object({ groups: z.array(RequestForecastBootstrapCandidateSchema).min(1), reason: z.string().trim().max(500).optional() })` and returns `{ groups: ForecastGroupAggregate[], diagnostics: ForecastDiagnostic[] }`. The candidate schema/DTO is a reusable base domain contract, not a create/update derivative.

Percentage GET query is `{ year: 2000..2100 }`. Percentage PUT is `{ year, values: Array<{ month, value: number | null }>, reason? }`, with unique months. Both GET and PUT return the complete ordered twelve-slot year after the operation.

History query supports `entity_type`, `action`, UUID `group_id`, `actor`, `start_date`, `end_date`, `page`, and `take`; it has no ambiguous general `search` field. Dates use `YYYY-MM-DD` UTC semantics: `start_date` is inclusive at `00:00:00Z`, `end_date` is inclusive through the calendar day by querying `< next-day 00:00:00Z`, and `start_date > end_date` is rejected by shared validation. Audit enums include `SETTINGS`, `GROUP`, `PERCENTAGE`, and `BOOTSTRAP` entity types plus `CREATE`, `UPDATE`, `DELETE`, and `CONFIRM` actions.

Shared Zod source will express these shapes through canonical base schema/DTO pairs and composed action fields. This section is the locked semantic contract; implementation must not invent additional required fields independently on BE or FE.

### 10.2 Permissions

- Existing `forecast:read` gates every read and preview endpoint.
- Existing `forecast:settings` gates global settings, growth, group identity, `is_others`, membership, role, mirror source, group SAFETY (`safety_percentage`), group create/delete, and bootstrap confirmation.
- New `forecast:acuan-manage` gates every ACUAN write, including automatic first-group initialization from EDAR.
- New `forecast:edar-manage` gates EDAR changes made through Forecast Settings.
- System users retain the existing `is_system` bypass.
- Backend is authoritative. Frontend route guard, sidebar visibility, and `<Can>` controls are UX only.
- A mixed payload that changes any unauthorized field is rejected as a whole with `403`; fields are never silently stripped.
- Inventory FG create, update, and import continue accepting both `distribution_percentage` and `safety_percentage` under `inventory:fg:write`. Omitted values retain the existing create/import defaults and partial-update semantics. Forecast Settings edits of EDAR independently require `forecast:edar-manage`.

Inventory FG and Forecast Settings are both valid writers of the same persisted `FinishGoodForecastParam.distribution_percentage`; the last successful transaction supplies the active EDAR value. Inventory FG mutations retain their existing ActivityLog behavior, while mutations through Forecast Settings additionally write `ForecastConfigHistory` in the Settings transaction.

For group create and bootstrap confirmation, automatic `ACUAN = EDAR` initialization is an ACUAN write. If any affected FG has `reference_distribution_percentage = null` and the actor lacks `forecast:acuan-manage`, the whole operation returns `403` before mutation. No group, membership, ACUAN, version, or history row is partially written. Once ACUAN is non-null, including intentional `0`, unchanged ACUAN is preserved and does not require `forecast:acuan-manage`; an explicit later ACUAN change does.

Route authorization and service authorization have distinct responsibilities:

| Endpoint category | Explicit route middleware | Service authorization |
|---|---|---|
| All GET and bootstrap preview | `requirePerm("forecast:read")` | None beyond validated current data scope |
| Global settings, growth, group create/delete, bootstrap confirm | `requirePerm("forecast:settings")` | Create/confirm additionally compare current member ACUAN/EDAR against submitted values and require their field permissions when changed |
| Group aggregate update | `requireAnyPerm("forecast:settings", "forecast:acuan-manage", "forecast:edar-manage")` | Persisted-state diff wholly rejects every unauthorized changed field |

Controllers pass a concrete internal permission context `{ canManageStructure, canManageAcuan, canManageEdar }` to create/update/confirm services. Services never receive Hono Context and never call `hasPerm` themselves. System users retain middleware bypass, and the controller permission context treats `is_system` as all three capabilities.

### 10.3 Query Behavior

- Group, FG-option, and history lists are server-paginated.
- Search strings are trimmed, bounded, and whitespace-only strings normalize to absent values.
- Sort and filter values use shared enums/allowlists.
- FG option search reads the existing `FinishGood` database source by code or name, includes `ACTIVE` and `FAVOURITE`, and does not create a duplicate source.

### 10.4 Error Semantics

| Status | Meaning |
|---|---|
| 400 | Domain rule violation or duplicate normalized group name according to project P2002 mapping |
| 401 | Missing or invalid authentication |
| 403 | Missing route permission or attempted unauthorized field change |
| 404 | Group or FG not found |
| 409 | Optimistic version conflict, stale bootstrap, duplicate membership race, or protected relation conflict |
| 422 | Shared Zod validation failure |

Configuration warnings are successful response data, not HTTP failures.

P2002 mapping is operation/constraint-aware rather than global: normalized `ForecastGroup.name_key` collisions map to `400`; singleton first-write preserves the existing winner/loser retry behavior; percentage period races resolve inside the transaction to one final value without duplicate rows. Concurrent assignment of the same FG is not delegated to P2002: member attachment uses conditional `updateMany` guarded by `forecast_group_id IS NULL` or the same aggregate, and `count !== expected` maps to `409`. P2025 maps to `404` only when the requested persisted resource disappeared; a failed version-guard `updateMany` maps to `409`.

### 10.5 Backend Service Contract

The functional public service exports and signatures are locked as follows; derivative request types remain inline:

```ts
getGlobalSettings(): Promise<ResponseForecastSettingDTO>
updateGlobalSettings(data: RequestForecastSettingDTO, actorEmail: string): Promise<ResponseForecastSettingDTO>
listGroups(query: QueryForecastGroupDTO): Promise<PaginatedResponse<ResponseForecastGroupSummaryDTO, QueryForecastGroupDTO>>
getGroup(id: string): Promise<ResponseForecastGroupDTO>
createGroup(data: Omit<RequestForecastGroupDTO, "version">, permissions: ForecastSettingsPermissions, actorEmail: string): Promise<ResponseForecastGroupDTO>
updateGroup(id: string, data: RequestForecastGroupDTO & Required<Pick<RequestForecastGroupDTO, "version">>, permissions: ForecastSettingsPermissions, actorEmail: string): Promise<ResponseForecastGroupDTO>
deleteGroup(id: string, actorEmail: string): Promise<ResponseForecastMutationDTO>
listFgOptions(query: QueryForecastFgOptionDTO): Promise<PaginatedResponse<ResponseForecastFgOptionDTO, QueryForecastFgOptionDTO>>
previewBootstrap(data: RequestForecastBootstrapDTO): Promise<ResponseForecastBootstrapDTO>
confirmBootstrap(data: { groups: RequestForecastBootstrapCandidateDTO[]; reason?: string }, permissions: ForecastSettingsPermissions, actorEmail: string): Promise<ResponseForecastBootstrapConfirmDTO>
getPercentages(query: QueryForecastPercentageDTO): Promise<ResponseForecastPercentageDTO[]>
updatePercentages(data: RequestForecastPercentageDTO, actorEmail: string): Promise<ResponseForecastPercentageDTO[]>
listHistory(query: QueryForecastHistoryDTO): Promise<PaginatedResponse<ResponseForecastHistoryDTO, QueryForecastHistoryDTO>>
```

`settings.service.ts` is the only owner of the Prisma singleton. Internal service units are still service-layer code and may query typed injected database/transaction dependencies; schema, controller, route, pure bootstrap, and diagnostics files never touch the database. `listGroups`, `listFgOptions`, and `listHistory` use `GetPagination` and echo the validated query in the paginated response.

Aggregate update transaction ordering is fixed: load aggregate and all submitted FG params inside the transaction; validate version/eligibility/membership/mirrors; compute authorization from persisted values; execute version-guarded group `updateMany` and require `count === 1`; detach removed members; attach submitted members with conditional `updateMany` ownership guards and require the expected count; update remaining member fields; re-read the aggregate; compute diagnostics; append one typed `ForecastConfigHistory`; commit. Create and bootstrap confirmation compare submitted ACUAN/EDAR to existing `FinishGoodForecastParam` values, not to synthetic zero/null baselines. Before diff authorization, they resolve each member's effective ACUAN as `existing ACUAN ?? existing EDAR`; this first-write copy is persisted atomically with membership and requires `forecast:acuan-manage`. A non-null existing ACUAN always wins over bootstrap fallback data unless the authorized user explicitly edits it.

Stable ordering is fixed: groups `(updated_at DESC, id DESC)`, FG options `(code ASC NULLS LAST, slug ASC)` implemented with Prisma-compatible deterministic ordering, percentages `month ASC`, and history `(created_at DESC, id DESC)`. Bootstrap confirmation performs one batched candidate query and in-memory maps, never per-member await queries.

Global settings persist all four mutable values after migration. The concurrent first-write fallback must atomically write the winning request's complete setting values and exactly one corresponding history row per successful update operation.

### 10.6 Controller, Route, And Activity Contract

Controllers are thin: `getValidated` payload, typed user/permission context, one service call, mutation `logActivity`, then `sendSuccess(c, data, status)`. `ForecastConfigHistory` is transactional domain audit; controller `logActivity` is fail-safe request activity after service success. A successful no-op PUT still creates ActivityLog because a request mutation occurred, while it creates no domain history when persisted values did not change.

| Method/path below `/forecast/settings` | Middleware | Validation | Status | Activity |
|---|---|---|---|---|
| GET `/` | `forecast:read` | none | 200 | none |
| PUT `/` | `forecast:settings` | global Request | 200 | UPDATE |
| GET `/groups` | `forecast:read` | group Query | 200 | none |
| GET `/groups/:id` | `forecast:read` | group Param | 200 | none |
| POST `/groups` | `forecast:settings` | group Request omit version | 201 | CREATE |
| PUT `/groups/:id` | any settings/acuan/edar | group Param + Request required version | 200 | UPDATE |
| DELETE `/groups/:id` | `forecast:settings` | group Param | 200 | DELETE |
| GET `/fg-options` | `forecast:read` | FG-option Query | 200 | none |
| POST `/groups/bootstrap-preview` | `forecast:read` | bootstrap preview Request | 200 | none |
| POST `/groups/bootstrap-confirm` | `forecast:settings` | inline confirm Request | 201 | CREATE with created-group count |
| GET `/percentages` | `forecast:read` | percentage Query | 200 | none |
| PUT `/percentages` | `forecast:settings` | percentage Request | 200 | UPDATE |
| GET `/history` | `forecast:read` | history Query | 200 | none |

Static bootstrap routes are registered before `/groups/:id`. `settings.route.ts` default-exports its Hono instance and `forecast.route.ts` mounts it once at `/settings`; every row above declares its own permission middleware.

## 11. Audit Design

Every mutation records the user-visible operation after service success through the normal controller activity logger. The same transaction as the domain mutation records typed configuration history.

History supports filters for entity/action, group, actor, and date range. Responses are paginated. UI detail renders field-oriented differences, with validated `before` and `after` snapshots available for complete inspection. Optional reason remains visibly empty when not supplied; it is never fabricated.

Bootstrap confirmation produces exactly one `BOOTSTRAP/CONFIRM` history row for the operation. Its `after` snapshot contains the ordered created aggregate snapshots; group order is normalized name ascending and members are FG code ascending. Normal group CRUD produces one history row per aggregate mutation, not one row per field.

## 12. Frontend Design

### 12.1 Navigation

One route, `/forecast/settings`, contains a local left sidebar:

- Global & Engine
- FG Grouping
- Growth Bulanan
- Audit History

The selected panel is stored in a validated URL search parameter such as `?section=groups`. Refresh, browser history, and deep links preserve context without introducing additional routes or feature folders.

The route guard and Settings sidebar item require `forecast:read`, matching GET authorization. Users who only have read permission can inspect every panel. Structure, global, and growth controls use `forecast:settings`; ACUAN controls use `forecast:acuan-manage`; EDAR controls use `forecast:edar-manage`; SAFETY controls in the group editor use `forecast:settings`. Role provisioning must grant `forecast:read` alongside any settings mutation permission.

### 12.2 Global & Engine

- `MODEL` is active.
- `PERCENTAGE` is visible but disabled with an explanation that its engine is under development.
- Sales and safety windows are editable from `1..12`.
- Existing lead-time behavior remains editable.
- One explicit Save action submits the global settings mutation.

### 12.3 FG Grouping Workspace

- Desktop uses searchable groups on the left and the selected aggregate editor on the right.
- Mobile uses a stacked navigation flow and member cards, not a horizontally scrolling table.
- Readiness, total EDAR, total ACUAN, and warning counts remain visible near the aggregate header.
- Member rows/cards show FG code and name, role, conditional mirror source, ACUAN, EDAR, SAFETY, and remove action.
- Raw UUIDs are never used as labels.
- Edits remain local until Save Group.
- Bootstrap opens a review dialog before confirmation.

### 12.4 Growth Grid

- Show one calendar year with 12 inputs.
- Desktop uses four columns; mobile uses one or two columns.
- Explicit `0%` is marked valid/flat.
- Missing values have a distinct warning state.
- Optional reason accompanies bulk save.

### 12.5 Audit History

- Server pagination and filters.
- Clicking a row expands detail inline.
- Primary detail is a readable field diff rather than raw JSON.

### 12.6 Loading and Failure States

- Initial panel loading uses panel-level skeletons.
- Background refetch does not replace existing content or close dialogs.
- Query errors preserve the selected panel and show a panel-level error state without a retry action. Recovery uses the next normal query lifecycle or navigation rather than a feature-specific retry control.
- Field errors render near their controls.
- Mutation failure preserves unsaved form state.
- A `409` preserves local edits and offers reload of the latest aggregate; it never overwrites automatically.
- Stale bootstrap identifies changed candidates and requires a new preview.

## 13. Testing Strategy

### 13.1 Shared Contract

- Schema defaults, bounds, transformations, and response parse tests.
- `0` versus missing growth tests.
- Enum and permission registry tests.
- Invalid duplicate periods, oversized searches, and malformed aggregate tests.

### 13.2 Backend

- Pure bootstrap tests for base-name normalization, `HAMPERS`, anchors, full atom, mirror pairing, independent fallback, `is_others`, and ambiguous metadata.
- Service tests for aggregate transaction rollback, duplicate membership race, normalized-name race, version conflict, mirror self/cross-group/cycle rejection, and non-blocking diagnostics.
- Field-sensitive authorization tests for structure, ACUAN, EDAR, automatic null-ACUAN initialization, and mixed payloads.
- Growth tests for missing, explicit zero, bounds, no-op updates, and transaction rollback.
- Growth tests for clearing an existing value with `null` back to missing.
- Audit snapshot, actor, optional reason, filtering, and pagination tests.
- Group deletion tests proving EDAR, ACUAN, safety, z-value, and lead time survive while group/role/mirror are cleared.
- Route integration tests using `app.request()` for 401, 403 with `is_system:false`, success statuses, validation, and canonical response parsing.
- Migration verification proving existing Forecast rows and settings survive with `forecast_method=MODEL`.
- Regression tests proving Settings mutations do not write Forecast result rows and existing Run remains MODEL.

Backend tests use the real PostgreSQL test database and real route stack; Prisma is not mocked. Service fixtures use unique prefixes and scoped cleanup. Route tokens use `TEST_SUPERADMIN_ID`/`TEST_STAFF_ID` with this matrix: system superuser; read-only; settings plus read; ACUAN plus read; EDAR plus read; exact mixed combinations; and no-permission `is_system:false`.

Field authorization tests assert persisted state before and after the entire rejected payload: structure-only with settings succeeds only when every affected FG already has non-null ACUAN; first grouping with null ACUAN and settings-only returns `403` with no writes; settings+ACUAN initializes ACUAN from EDAR; ACUAN-only with ACUAN succeeds; EDAR-only with EDAR succeeds; ACUAN+EDAR with only one permission returns `403` and changes neither; structure+ACUAN with settings only returns `403` and changes neither; system user bypass succeeds.

Race outcomes are deterministic: concurrent normalized-name creates produce one success and one `400`; concurrent assignment of one FG to different groups produces one success and one `409`; concurrent updates with the same expected version produce one success and one `409`; stale bootstrap confirmation produces `409` and zero groups; concurrent singleton GETs both succeed with one row; concurrent first-write PUTs persist complete untorn requests and one domain history row per successful update.

Every paginated route test asserts HTTP status and envelope fields, then parses each item with its shared item response schema; no list response schema is introduced. Representative global/group/growth/bootstrap mutations record `Forecast` and `FGSafetyStock` counts before and after and prove Settings never writes result rows.

Transaction rollback tests use real database constraints/races or typed injected transaction dependencies, never a mocked Prisma singleton. Migration preservation is tested with a pre-target-migration database harness when available; otherwise the test is explicitly named a schema/default compatibility test and migration SQL is inspected for additive-only behavior rather than making a false pre/post migration claim.

### 13.3 Frontend

- Service endpoint and serialization tests.
- Query-key scoping and invalidation tests.
- Mutation hooks with explicit `ApiClientError` generics.
- Route search normalization and permission guard tests.
- Route/sidebar/control tests for read-only, structure editor, ACUAN editor, EDAR editor, mixed-permission, and system-user states.
- Global panel MODEL-only activation behavior.
- Group loading, empty, warnings, permission-specific fields, aggregate save, and conflict states.
- Bootstrap preview correction and confirmation tests.
- Desktop table and mobile stacked-card tests.
- Growth zero-versus-missing and annual grid tests.
- Audit filter, pagination, and inline expansion tests.

## 14. Rollout and Compatibility

1. Add shared enums, permissions, and contracts.
2. Deploy additive database migration with `MODEL` defaults and nullable group fields.
3. Deploy settings backend and frontend in parallel after the shared contract commit.
4. Configure and review groups, ACUAN, EDAR, windows, and growth while Run remains MODEL.
5. Implement percentage calculation and enable `PERCENTAGE` selection in a separate feature cycle.

Existing Forecast data remains valid. No migration infers group membership. Existing `distribution_percentage` remains EDAR. Inventory FG retains `%EDAR` and `%SAFETY` fields across create, update, import, response, export, and sheet workflows. Forecast Settings adds a separately permissioned EDAR editing path without removing Inventory FG compatibility. Existing settings GET/PUT URLs remain compatible, but their response/request contracts gain the approved global fields.

## 15. Security Considerations

- Every route has explicit `requirePerm` or the existing explicit `requireAnyPerm`; no permission is inherited implicitly from the parent route.
- Field authorization uses persisted-state diffs to prevent unauthorized values hidden inside aggregate payloads.
- Group/member IDs are validated against current database state to prevent IDOR and cross-group mirror injection.
- Search inputs and filters are shared-schema validated and bounded.
- All cross-table writes are transactional.
- No unsafe raw SQL interpolation is required by this design.
- Audit snapshots exclude credentials and unrelated personal data.
- Frontend permission controls do not replace backend enforcement.

## 16. Backend SOP Compliance

| Rule (ID) | Applies? | How the design satisfies it |
|---|---|---|
| Schema in `@erp/shared` only, BE re-exports (R005 / CS1) | Yes | Wire schemas live in `packages/shared/src/forecast/settings/`; `settings.schema.ts` only re-exports them. |
| Schema 4-pair + Iron Law (R005) | Yes | Each shared settings subdomain provides canonical base pairs; action contracts are composed without exported `RequestCreate*` or `RequestUpdate*` mirrors. |
| Mutation handler `logActivity` (R002) | Yes | Every settings POST/PUT/DELETE handler logs after successful service completion. |
| Two or more mutations use `$transaction` (R003) | Yes | Group aggregate, bootstrap confirm, group delete, growth/history, and domain/history writes are atomic. |
| Single mutation try/catch (R007) | Yes | Singleton updates and any isolated mutation map P2002/P2025 with project Prisma error helpers. |
| `ApiResponse`, not `c.json` (R004) | Yes | Thin controllers call the named `sendSuccess(c, data, status)` export with explicit status codes. |
| Route default export (R006) | Yes | `settings.route.ts` default-exports its Hono instance and is mounted by `forecast.route.ts`. |
| DB isolation, only service touches Prisma (D1) | Yes | Only the functional `settings.service.ts` imports Prisma; pure engines, schema, controller, and route do not access DB. |
| Layer direction, naming, cycles (L1-L3, N1/N2, B1, C1, C2, S1) | Yes | The feature uses only `settings.{schema,service,controller,route}.ts` plus root-level N1-approved `settings.*.engine.ts` pure units; no `internal/` directory, repository layer, cross-feature service import, or upward import is allowed. |
| Index design (backend-database) | Yes | Indexes cover group normalized name, membership, role, mirror source, percentage periods, and all supported history filters; migration is required. |
| Raw SQL safety (backend-service §B) | Yes | Summary aggregation and guarded bulk writes use typed, parameterized Prisma tagged SQL with `Prisma.join`, fixed SQL identifiers, row-count guards, and transaction boundaries. No unsafe interpolation or `$queryRawUnsafe` is permitted. |
| HTTP status codes (backend-controller-routes) | Yes | Reads/updates return 200, aggregate creates/confirm return 201, and documented 4xx mappings follow project rules. |
| Type safety, no `any`, `Record<string, any>`, bare `Function` (R001) | Yes | DTOs, diagnostics, history snapshots, Prisma rows, and transaction clients use concrete types and Zod narrowing. |
| Testing, unit plus integration (backend-testing) | Yes | Pure suggestion/service/race tests and real route integration tests are specified. |
| Import pipeline (backend-import-pipeline) | N/A | Bootstrap is DB preview/confirm, not a user-uploaded file pipeline or BullMQ workload. |
| Export CSV (backend-export-csv) | N/A | No export endpoint is included. |

## 17. Frontend SOP Compliance

| Rule (ID) | Applies? | How the design satisfies it |
|---|---|---|
| Type safety, no `any`, `as any`, `Record<string, any>`, bare `Function` (F001) | Yes | Services, queries, hooks, forms, diagnostics, and components consume concrete shared DTOs. |
| Return type `unknown`, use specific DTO (F006) | Yes | All exported service and hook return types use shared response DTOs or typed query results. |
| Mutation-hook naming (F002) | Yes | Writes use `useFormSettings*`; non-form bootstrap actions use `useActionSettings*`. |
| Component at most 400 lines (F003, advisory) | Yes | The workspace is split into sidebar, global, group, bootstrap, percentage, and history components. |
| `useMutation` explicit generic (F004) | Yes | Every mutation specifies response DTO, `ApiClientError`, and request DTO. |
| No schema mirror, import from `@erp/shared` (F005, blocking) | Yes | Frontend imports settings schemas, DTOs, and enums directly; no local schema re-export is created. |
| No cross-feature `.service.ts` import (FS1) | Yes | All data access remains inside `features/forecast/settings/settings.service.ts`. |
| Layer direction (FL1-FL3) | Yes | Shared contract imports feed service, query options, hooks, then components; lower layers never import UI. |
| Leaf-prefix naming (FN1) | Yes | The leaf folder is `settings`, so files use `settings.service.ts`, `settings.queries.ts`, and `use.settings.ts`. |

## 18. Acceptance Criteria

- Authorized users can manage MODEL-safe global settings under `/forecast/settings`.
- `PERCENTAGE` is visible but cannot be activated.
- Authorized users can create, edit, inspect, and delete explicit FG groups.
- Group deletion retains all non-membership Forecast parameters.
- Bootstrap previews only active ungrouped FG records and never writes before confirmation.
- User-reviewed bootstrap confirmation is atomic and race-safe.
- Partial configurations persist with structured diagnostics.
- ACUAN, EDAR, and structure permissions are enforced independently by backend diffs.
- Users can manage annual growth with explicit distinction between `0%` and missing.
- Users can clear a configured growth period back to missing.
- Read-only users can open Settings; each mutation control is independently permission-gated while backend field-diff authorization remains authoritative.
- Inventory FG create, update, and import continue to persist `%EDAR` and `%SAFETY`; Forecast Settings can also edit EDAR when the actor has `forecast:edar-manage`.
- ACUAN, EDAR, and SAFETY accept `0..200`; first grouping initializes only null ACUAN from current EDAR and requires `forecast:acuan-manage`.
- Every Forecast Settings mutation produces ActivityLog and transactional ForecastConfigHistory. Inventory FG EDAR/SAFETY mutations retain existing ActivityLog behavior and do not create ForecastConfigHistory.
- The responsive UI matches the approved sidebar workspace, desktop editor, mobile cards, annual grid, and inline audit detail.
- Existing Forecast Run behavior and result persistence remain MODEL-only and unchanged.
- Shared, backend, and frontend targeted tests plus repository checks pass before completion.
