# Inventory FG Remediation Design

- **Status:** Design approved in conversation; written spec pending user review
- **Branch:** `bugfix/inventory-fg-remediation`
- **Date:** 2026-09-15
- **Source findings:** [`docs/bugfix/inventory-fg-review-findings.md`](../../bugfix/inventory-fg-review-findings.md)

## 1. Goal

Remediate the confirmed Inventory FG frontend and backend defects while preserving existing endpoints, permissions, sheet synchronization, import matching, and database structure.

The central identity rule is:

- `code` is a required business code entered at create time and immutable afterward.
- `slug` is generated automatically by the backend from `name` at create time.
- `slug` is immutable after creation.

## 2. Confirmed behavior

### 2.1 Create

The create request continues to require `code`, `name`, and the existing required FG fields. The backend creates a new slug from `normalizeSlug(name)` inside the existing transaction.

Slug generation must:

1. Reject a name whose normalized base is empty.
2. Return the base when it is unused.
3. Try `base-2`, `base-3`, and later suffixes when the base is already used.
4. Bound the retry loop and return a controlled client error if the bound is exceeded.
5. Use the transaction client for collision checks so the helper follows the create transaction boundary.

The code unique constraint remains authoritative for duplicate business codes. A duplicate-code error must not be presented as a slug error, and a non-code unique error must not be presented as a duplicate-code error.

### 2.2 Edit

The edit form displays the existing code as readonly/disabled and does not treat it as an editable field. The update request may continue to accept the shared partial DTO for compatibility, but the service must not mutate `code` or `slug`.

The update test contract will explicitly prove that attempting to send a different code leaves the stored code and slug unchanged. This protects the immutable identity rule even if a client bypasses the UI.

### 2.3 Import

`SLUG` remains optional in the FG import format:

- Existing row with a valid slug: match by slug; the imported code must equal the existing immutable code, otherwise preview marks the row invalid.
- Existing row without a slug: match by code according to the existing import contract.
- New row without a matching slug: generate slug from `NAME`, never from `CODE`.
- Unknown supplied slug continues to be rejected by preview as it is an invalid matcher.
- Existing records are never changed to a different code by import; this prevents an import-only bypass of the immutable-code rule.

The import bulk path must use the same normalized-name and collision policy as CRUD. It may use a transaction-local prefetch or equivalent parameterized strategy to avoid per-row unbounded database work, but it must preserve unique constraints under concurrent imports.

### 2.4 Frontend validation

The FE form schema remains a form-only extension. It must preserve every shared `code` constraint and may add the existing stricter UI rules for name and whitespace. The FE is UX validation; the BE remains the trust boundary.

### 2.5 UI controls

Replace raw buttons in:

- status changer in the FG table;
- “Pilih semua/Kosongkan” in CSV export;
- “Pilih semua/Kosongkan” in print.

The replacement must retain the existing dropdown event semantics, focus behavior, accessible names, and compact design tokens.

## 3. Architecture and data flow

```text
Create/Edit form
    -> shared request validation + FE form-only rules
    -> apiFetch / validated BE route
    -> FG service transaction
       -> resolve master references
       -> generate unique slug from name for new records
       -> persist FG and forecast parameters
    -> response + sheet sync enqueue

FG import preview
    -> optional SLUG matcher validation
    -> cached preview owned by actor
    -> worker payload validation
    -> bulk upsert
       -> preserve existing slug matches
       -> generate name-based slug for new rows
```

The slug helper belongs to the FG service/import boundary rather than the generic `normalizeSlug` utility. `normalizeSlug` remains a pure normalization function; the FG helper owns database uniqueness and the domain-specific empty-base policy.

## 4. Error handling

- Empty normalized name slug: controlled `BadRequestError` with a message instructing the user to provide a name containing usable characters.
- Duplicate `code`: preserve the existing client-facing duplicate-code response.
- Unexpected unique constraint: do not mislabel it as duplicate code; map it using the repository Prisma error policy or rethrow for the global handler when the cause cannot be identified safely.
- Existing not-found and permission behavior remains unchanged.
- Import preview and worker warnings remain actionable and must identify whether a row was skipped, matched, restored, or created.

## 5. Testing strategy

### Shared and backend logic

- Preserve existing shared FG schema tests and add/adjust coverage only if the canonical code contract changes.
- Service test: slug comes from name.
- Service test: same normalized name receives a suffix.
- Service test: empty normalized slug is rejected.
- Service test: duplicate code remains a duplicate-code error.
- Service test: update cannot mutate code or slug.
- Import test: new row slug comes from name.
- Import test: existing supplied slug and code remain stable.
- Import test: a slug/code mismatch is rejected during preview.
- Route tests: existing auth, validation, and CRUD contracts remain green.

### Frontend logic and UI

- Form schema test: empty and formula-like code values fail at the FE boundary.
- Form behavior test or focused component assertion: edit code is readonly/disabled and is not offered as an editable identity field.
- Existing table/export/print tests remain green; add a focused UI assertion only if the current test partition supports the control behavior.
- Visual/browser verification: status dropdown, export dropdown, print dropdown, keyboard focus, disabled states, and responsive form layout.

Presentation-only styling does not require placeholder TDD; visual verification is the required evidence for the Shadcn replacements.

## 6. Scope and non-goals

In scope:

- FG CRUD slug source and collision handling.
- FG import bulk slug handling.
- FG code immutability behavior.
- FE shared validation preservation.
- FG Shadcn button consistency.
- Regression tests and verification evidence.

Out of scope:

- Database migrations or schema changes.
- Changing endpoint identifiers from slug to ID.
- Migrating RM, Warehouse, or other modules.
- Redesigning the import file format.
- Adding new permissions.
- Making `code` auto-generated from `name`.

## 7. SOP Compliance

### Backend

| Rule | Applies | Design compliance |
|---|---|---|
| R001 type safety | Yes | Use Prisma transaction types, explicit row types, and narrowing instead of new `any` or unchecked casts. |
| R002 logActivity | Yes | Existing mutating controllers retain their activity logging; no new mutation route is added. |
| R003 transaction | Yes | Slug collision checks and FG/forecast writes stay within the existing create transaction; import bulk writes retain transaction boundaries. |
| R004 sendSuccess | Yes | No controller response style changes. |
| R005 schema single source | Yes | Reuse shared FG request/import schemas; no new local wire-contract object is introduced. |
| R006 default route export | Yes | Existing route exports remain unchanged. |
| R007 Prisma error mapping | Yes | Create/update error handling is tightened without exposing raw database errors. |
| R009 no `z.coerce` | Yes | No coercion is introduced. |
| Security `requirePerm` | Yes | Existing explicit route gates remain unchanged and will be regression-tested. |
| Import pipeline | Yes | Worker payload validation and actor-owned cache behavior remain intact. |

### Frontend

| Rule | Applies | Design compliance |
|---|---|---|
| F001 strict type safety | Yes | No new `any`, unchecked external casts, or DTO index signatures. |
| F002 mutation naming | No | No new mutation hook is introduced. |
| F003 component size | Yes | Existing component sizes are checked; no component is expanded beyond the rule without extraction. |
| F004 explicit mutation generic | No | Existing mutation generics remain explicit; no new mutation is planned. |
| F005 shared schema | Yes | Form-only extension preserves shared constraints and does not create a local wire mirror. |
| F007 no `z.coerce` | Yes | No coercion is introduced. |
| FS1 cross-feature service imports | No | Existing feature boundaries remain unchanged. |
| FL1-FL3 layer direction | Yes | Schema, service, hooks, and components remain in their existing direction. |
| Frontend security | Yes | No token, redirect, XSS, or environment behavior changes. |
| Shadcn-first UI | Yes | All affected action controls use approved Shadcn primitives and semantic tokens. |

## 8. Verification and completion criteria

The remediation is ready for review when:

1. All findings in the linked issue list are either fixed or explicitly classified as non-bug/non-goal.
2. Focused shared, backend, and frontend tests pass.
3. `apps/web` and `apps/api` convention checks and typechecks pass.
4. Affected package gates pass.
5. Backend and frontend security/code reviews are rerun after implementation.
6. Visual/browser verification confirms the affected dropdowns and edit form behavior.
7. The final diff contains only the issue list, spec, implementation changes, tests, and verification evidence for this remediation.
