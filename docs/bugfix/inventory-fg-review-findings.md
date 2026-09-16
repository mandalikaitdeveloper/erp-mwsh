# Inventory FG Review Findings

**Branch:** `bugfix/inventory-fg-remediation`
**Review date:** 2026-09-15
**Scope:** `apps/web/src/features/inventory/fg`, `apps/api/src/modules/application/inventory/fg`, and `packages/shared/src/inventory/fg`
**Review mode:** read-only evidence review before remediation

## Confirmed findings

### FG-01 — Raw HTML buttons break the Shadcn-first UI contract

**Severity:** High UI consistency issue
**Rule:** `frontend-ui-design`, frontend code review Styling & UI

Raw `<button>` elements exist in the status dropdown and in the “Pilih semua” controls for CSV export and print. The rest of the feature uses Shadcn primitives.

**Locations:**

- `apps/web/src/features/inventory/fg/components/table/columns.tsx:242`
- `apps/web/src/features/inventory/fg/components/fg-export-button.tsx:86`
- `apps/web/src/features/inventory/fg/components/fg-print-button.tsx:96`

**Remediation:** Replace them with Shadcn `Button` variants while preserving keyboard behavior, dropdown selection behavior, accessible labels, and compact styling.

### FG-02 — FE form schema drops shared `code` validation

**Severity:** High validation consistency issue
**Rule:** F005, frontend type-safety, frontend security client-trust boundary

`RequestFGSchemaForm` redefines `code` with `z.string()` after extending the shared request schema. Because Zod field definitions are replaced, the FE no longer applies the shared minimum-length and anti-spreadsheet-formula checks. The BE still validates the request, so this is not a BE authorization bypass, but invalid values reach submission instead of receiving inline FE feedback.

**Locations:**

- `apps/web/src/features/inventory/fg/fg.schema.ts:14-17`
- `packages/shared/src/inventory/fg/fg.schema.ts:5-8`

**Remediation:** Compose the form-only rule from the shared `FG_CODE_SCHEMA` or otherwise preserve all shared constraints. Keep the stricter display-oriented name rule local to the form boundary.

### FG-03 — Edit form presents immutable `code` as editable

**Severity:** High functional issue

The edit form resets and submits `code`, but the service destructures it into `_ignored`. The API returns success while silently leaving the database value unchanged.

**Locations:**

- `apps/web/src/features/inventory/fg/components/form/edit.tsx:115-122`
- `apps/api/src/modules/application/inventory/fg/fg.service.ts:210-220`

**Product decision:** `code` is required on create and immutable after create.

**Remediation:** Render code as readonly/disabled in edit, omit it from the editable update payload, and add a regression test proving that an attempted code change cannot mutate the record.

### FG-04 — FG slug uses `code` instead of `name`

**Severity:** High identity contract issue

The current CRUD create path assigns `slug: normalizeSlug(data.code)`. This differs from the intended domain behavior and from the RM pattern: slug should be derived from the product name. The current API does already generate slug automatically; users do not manually enter slug in the CRUD form.

**Locations:**

- `apps/api/src/modules/application/inventory/fg/fg.service.ts:151-155`
- `apps/api/src/test/inventory/fg/fg.service.test.ts:63-66`

**Remediation:** Generate new FG slugs from `name`. Keep slug immutable after creation so existing URLs, sheet references, and import matchers remain stable.

### FG-05 — Slug generation is not collision-safe and can produce an empty slug

**Severity:** Critical data integrity issue

The current create path calls `normalizeSlug()` once and relies on the unique database constraint. Distinct valid codes/names can normalize to the same slug, and values containing only stripped characters can produce an empty slug. The create catch block then reports every `P2002` as a duplicate code.

**Examples:**

- `FG/01` and `FG01` can normalize to the same slug.
- A name with no remaining slug characters can normalize to an empty string.

**Locations:**

- `apps/api/src/modules/application/inventory/fg/fg.service.ts:151-154,198-201`
- `apps/api/src/lib/utils/normalize-slug.ts:1-8`
- `apps/api/prisma/schema.prisma:276-279`

**Remediation:** Add a transaction-scoped FG slug generator based on `name`, reject an empty normalized base, append `-2`, `-3`, and so on for collisions, and distinguish duplicate code errors from other unique constraint failures.

### FG-06 — FG import bulk path also derives new slugs from `code`

**Severity:** High consistency issue

The import bulk insert path uses `normalizeSlug(row.code)` for rows without an existing `SLUG`. This would reintroduce the wrong source and collision behavior after the CRUD path is fixed.

**Location:** `apps/api/src/modules/application/inventory/fg/import/bulk/bulk.upsert.ts:80-97`

**Remediation:** Preserve optional `SLUG` matching for existing records. An existing `SLUG` must carry the same immutable `CODE`; a mismatch is an import validation error, not an update. For new rows, generate the slug from `NAME` using the same collision-safe policy as CRUD. Do not change the slug or code for an existing record.

## Findings from the review that are not current bugs

### FG-07 — P2002 mapping on update

The current update path ignores `code`, and slug is immutable, so no active unique field is currently changed by the update operation. P2002 mapping should be added if a future update path changes a unique field; it is not required as a standalone behavior change in this remediation.

### FG-08 — Type-safety tightening

The FG area contains a small number of forced casts around Hono user context, BullMQ status/return values, and caught errors. These should be tightened where the remediation touches the files, but no existing `any`, `z.coerce`, unsafe token storage, raw SQL interpolation, or unguarded FG route was found in the production paths reviewed.

## Security and quality review result

- Every reviewed FG route and sub-route has explicit `requirePerm`.
- Mutating routes use validation middleware and controllers use `sendSuccess`.
- Import upload handling validates multipart content type, MIME type, and file size.
- Workers parse job payloads with Zod at processing entry.
- Raw SQL in FG bulk import uses Prisma parameterization.
- No token storage, `dangerouslySetInnerHTML`, or open redirect was found in the reviewed FG FE scope.

## Baseline verification

The following checks passed before remediation:

- `apps/web`: `bun run check:conventions`
- `apps/web`: `bun run typecheck`
- `apps/api`: `bun run check:conventions`
- `apps/api`: `bun run typecheck`

No source code was changed during the review.
