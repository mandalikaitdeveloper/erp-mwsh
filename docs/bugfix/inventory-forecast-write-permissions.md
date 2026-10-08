# Inventory forecast write permissions

Current branch: `feature/outlet-legacy-parity`. Owner: root. Execution: FULL,
following the user's instruction to fix and commit on the current branch.
No new database model, migration, enum, permission key or wire schema.

## Contract

Inventory Master write permissions remain necessary for Master mutations.
Explicit FG planning fields (`z_value`, `lead_time`, `distribution_percentage`,
`safety_percentage`) additionally require `inventory:fg-forecast:write` on
POST `/api/app/inventory/fg`, PATCH `/api/app/inventory/fg/:slug` and POST
`/api/app/inventory/fg/builder`. Explicit RM `z_value` additionally requires
`inventory:rm-forecast:write` on POST `/api/app/inventory/rm`, PUT
`/api/app/inventory/rm/:slug` and NEW RM items in the FG builder.

An explicit zero or null is a write. Missing permission returns standard 403
before any Master mutation. Omitted fields preserve existing parameters on
updates and permit server defaults on creation. System claims keep the existing
`hasPerm`/`requirePerm` bypass. Read permissions continue masking the values in
responses independently of writes; Forecast-result permissions remain separate.

FG CSV import always upserts planning percentages, so POST
`/api/app/inventory/fg/import/execute` requires both FG Master and FG Forecast
write. Preview/status remain unchanged. RM import requires RM Forecast write
only when valid cached rows provide a Z-value; imports without a Z-value remain
available to Master writers. Enqueue-time authorization precedes worker writes.

Frontend hides unauthorized planning inputs and omits their form defaults from
mutation bodies. Existing-record edits need parameter read access as well as
write access before submitting those fields, avoiding overwriting masked values
with defaults. Create/builder may submit known new values with write access.
Permission dialog describes these controls as Master parameters with active
read/write meaning; no key or stored role selection is removed.

## Tasks and verification

- [x] Backend conditional authorization with real route tests: missing write,
  read-only, both writes, system bypass, zero/null, defaults and atomic denial.
- [x] Builder/import alternate-path tests and frontend payload/input tests.
- [x] Frontend labels, documentation, CHANGELOG and security evidence.
- [x] Affected tests, type/convention checks, builds, security/code review.
- [ ] Commit only this fix; preserve unrelated staged Safety Stock plan.

Required skills: rbac-permissions, backend-controller-routes,
backend-service (RM import), backend-type-safety, backend-testing,
backend-security-review; frontend-ui-design, frontend-type-safety,
frontend-testing, frontend-security-review, frontend-code-review;
postman:api-engineer; verification-before-completion.

Browser verification: skipped — explicitly declined for this scope.
API/schema/DTO shape remains unchanged; additional authorization and 403 cases
are documented here and in each inventory API README/integration guide.

Fresh regression evidence: backend affected 150 tests / 7 files passed with
PostgreSQL/Redis test backup/restore. Frontend affected 87 tests / 21 files
passed; final full frontend logic 1,064 and UI 915 passed. Full web check/build,
Postman JSON, workflow/parity and security scan passed. Independent backend and
frontend reviewers found no issues. Final API typecheck/build exited 0;
convention checks reported zero errors/warnings and architecture checks passed.
