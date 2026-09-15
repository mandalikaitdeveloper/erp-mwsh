# Me and Master Unit Remediation Design

**Date:** 2026-09-14  
**Branch:** `bugfix/me-unit-remediation`  
**Status:** Implemented on `bugfix/me-unit-remediation`; final interactive browser review remains environment-dependent.

## Goal and scope

Remediate the verified `me`, `me/address`, profile-photo, sidebar user-menu, and `master/unit` findings documented in [`docs/bugfix/me-unit-review-findings.md`](../../bugfix/me-unit-review-findings.md).

The existing Unit model and module remain the foundation. FG and RM continue to auto-create or reuse Unit records through `getOrCreateUnit`; this remediation does not force selector-only behavior.

## Architecture

### Master Unit

`master/unit` becomes the canonical CRUD surface for shared Unit records used by Finish Good and Raw Material.

- Request input is `name`; the backend generates a normalized unique `slug`.
- Create and update use the existing Unit model and preserve database uniqueness.
- Rename regenerates the slug because the slug is not a public URL identifier.
- Delete is rejected with a conflict when FG/RM rows still reference the Unit.
- Bulk delete uses the same permission and reference-safety rules as single delete and is atomic.
- List sorting uses a shared enum-backed `sortBy`/`sortOrder` contract and a backend whitelist.
- Every route gets explicit permission middleware, validation, activity logging, and project-standard error mapping.
- FE adds route guard, sidebar permission, `<Can>` write gates, and field-level API error mapping.
- The Unit form uses the project Form primitive and contains only the name field.

### `me` and submodules

- Profile and address mutations use `ApiClientError` generics.
- Form components catch `mutateAsync()` failures and call `handleApiFormError(error, form.setError)` for 400/422 field issues.
- Non-field failures use `errorAtom`; success continues using `notificationAtom`.
- Profile/password/photo/address service wrappers do not contain no-op catches.
- Sidebar dropdown links to `/me` and permission-aware `/settings`.
- Address loading uses the same skeleton treatment as profile loading.
- `/me/photo` receives a route-level body limit and pre-parse content-length guard; service MIME, size, image conversion, and generated-key checks remain.
- `me` and `me/address` remain self-scoped. Their exception from business permission requirements is documented and protected by ownership tests.

## Data flow and error handling

BE validation remains canonical in `@erp/shared`. FE forms provide UX validation only. Mutation errors flow as follows:

1. `apiFetch` throws `ApiClientError`.
2. The form component maps structured validation details to form fields.
3. Unmapped or non-validation errors are sent to the global error atom.
4. Successful mutations invalidate the relevant query key and notify the user.

Unit slug generation and FG/RM `getOrCreateUnit` use the same normalization helper. Database uniqueness remains the final race-safety boundary; P2002 is translated to a project-standard conflict error.

## Testing and verification

### Backend

- Unit service tests cover slug generation, collision handling, rename behavior, referenced-delete conflict, sorting whitelist, and P2002/P2025 mapping.
- Route integration tests cover permission matrix, validation, CRUD status codes, activity logging, and self-scoped address ownership/default behavior.
- Photo route tests cover oversized multipart requests, invalid MIME, invalid image data, and successful upload.

### Frontend

- Logic tests cover Unit query/mutation keys, invalidation, form payloads, and `ApiClientError` field mapping.
- RBAC tests cover Unit route visibility, sidebar visibility, and write controls.
- Browser/manual verification covers dropdown navigation, settings permission behavior, loading/empty/error states, keyboard/focus, and responsive layout.

Automated FE logic, type, convention, shared, and backend Unit integration gates are recorded in the implementation plan and bugfix record. Interactive browser tooling was not available in this execution environment, so that presentation-only gate remains a manual follow-up.

### Gates

Run relevant shared tests, backend/frontend gates, typechecks, security reviews, code reviews, and full verification before claiming completion.

## SOP Compliance

### Backend

| Rule | Decision |
|---|---|
| Shared schema / R005 | Unit wire schemas remain in `@erp/shared`; BE re-exports only. |
| R002 | Every Unit mutation and existing `me` mutation logs activity. |
| R003 | Slug/related multi-write operations use a transaction where required. |
| R004/R006 | Controllers use `sendSuccess`; route files default-export Hono instances. |
| R007 | Unit single-row mutations map P2002/P2025 through the project helper. |
| R009 | No `z.coerce`; query values use shared boundary helpers. |
| Authorization | Unit routes use explicit permissions; self-scoped `me` exception is documented and tested. |
| Testing | Service and integration route coverage is mandatory. |

### Frontend

| Rule | Decision |
|---|---|
| F001/F006 | No `any` or lazy exported `unknown`; explicit DTO/error types. |
| F002/F004 | Mutation hooks use action/form naming and explicit DTO generics. |
| F005/F007 | Wire schemas come from `@erp/shared`; no local wire mirror or coercion. |
| FS1/FL1-FL3 | No cross-feature service imports; layer direction remains schema → service → queries → hooks → components. |
| RBAC | Unit route guard, sidebar permission, and `<Can>` write gates are all required. |
| Testing | FE logic/RBAC tests plus browser verification for presentation behavior. |

## Scope boundaries

This remediation does not rewrite FG/RM creation flows, migrate existing Unit rows, introduce a new Unit database model, or add business permissions to self-scoped `me` routes. Those behaviors require a separate product or authorization decision.
