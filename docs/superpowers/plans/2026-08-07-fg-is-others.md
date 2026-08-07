# FG `is_others`: Remove from ForecastGroup, Add to FinishGood (RM-parity) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Remove the dormant `ForecastGroup.is_others` flag (Part A) and add a new `FinishGood.is_others` flag built to full BE→FE parity with the already-shipped `RawMaterial.is_others` (Part B).

**Architecture:** Part A strips one boolean out of a still-alive, still-used group-management subsystem (schema, service, bootstrap-suggestion engine, diagnostics engine, 4 FE settings components) without touching anything else in `ForecastGroup`. Part B adds a brand-new boolean to `FinishGood` and wires it through every layer RM already has for `is_others` — CRUD, a dedicated bulk-toggle endpoint, form/table/bulk-action UI, CSV import/export, Google Sheet sync — even where FG's existing plumbing (e.g. its bulk-upsert import path) has no equivalent scaffolding yet and needs new code, not a rename.

**Tech Stack:** Bun, Hono, Prisma 7 + `@prisma/adapter-pg`, Zod (`@erp/shared`), TanStack Start/Query/Router, `bun test`, Vitest.

**Spec:** `docs/superpowers/specs/2026-08-07-fg-is-others-design.md`

**Global constraints:**
- Part A and Part B touch different models/fields and can be built in either order; this plan sequences Part A first (Tasks 1-8) then Part B (Tasks 9-17) since Task 1's migration covers both.
- No new files except test files that don't already exist (none needed — every test touchpoint has an existing file).
- Non-goals from the spec apply: no `ForecastRole`/mirror/distribution changes, no FG grouping for the new field, no gating of Forecast FG by `is_others`, no route/handler renames beyond the new endpoint itself.
- **Test-file cleanup strategy** (Tasks 5, 8, 12, 16): several touched test files are 250-1250 lines with 10-35 `is_others` occurrences each. Rather than hand-transcribing every line (impractical and error-prone to write blind), those tasks use a **typecheck-driven + grep-driven removal loop**: (a) remove the field from the shared schema first, (b) run `tsc`/`typecheck` and fix every reported compile error (catches all typed object-literal and property-access occurrences), (c) grep specifically for occurrences inside `JSON.stringify(...)` call bodies (these bypass TS since `JSON.stringify` accepts `any` — not caught by step b) and remove those by hand, (d) delete the specific dedicated test cases named in each task (whole `test(...)` blocks, not just the field), (e) run the full suite and fix any remaining runtime assertion failures. This is the same rigor as a hand-written diff, adapted to file sizes where transcribing full contents blind would risk introducing errors the executor can't cross-check against.
- Run `bun test <file>` (BE, from `apps/api/`) or `bunx vitest run <file>` (FE, from `apps/web/`) after each task that touches test-covered code.
- Commit after each task.

---

## Part A — remove `ForecastGroup.is_others`

### Task 1: Database migration

**Files:**
- Modify: `apps/api/prisma/schema.prisma:220-253` (`FinishGood` model), `:348-361` (`ForecastGroup` model)
- Create: `apps/api/prisma/migrations/<timestamp>_fg_is_others_swap/migration.sql`

- [ ] **Step 1: Edit `ForecastGroup` in schema.prisma — drop the field**

Remove this line from `model ForecastGroup`:
```prisma
  is_others  Boolean   @default(false)
```
and this line:
```prisma
  @@index([is_others, updated_at])
```

- [ ] **Step 2: Edit `FinishGood` in schema.prisma — add the field**

In `model FinishGood`, add a new field after `description`:
```prisma
  description String?
  is_others   Boolean   @default(false)
```
and add a new index alongside the existing ones:
```prisma
  @@index([gender, status])
  @@index([is_others, deleted_at])
```

- [ ] **Step 3: Generate the migration**

Run (from `apps/api/`):
```bash
bunx prisma migrate dev --name fg_is_others_swap --create-only
```

- [ ] **Step 4: Replace the generated SQL with explicit statements**

Open the generated `migration.sql` and replace its contents with:
```sql
ALTER TABLE "forecast_groups" DROP COLUMN "is_others";
DROP INDEX "forecast_groups_is_others_updated_at_idx";

ALTER TABLE "finish_goods" ADD COLUMN "is_others" BOOLEAN NOT NULL DEFAULT false;
CREATE INDEX "finish_goods_is_others_deleted_at_idx" ON "finish_goods"("is_others", "deleted_at");
```

- [ ] **Step 5: Apply and regenerate the client**

```bash
bunx prisma migrate dev
bunx prisma generate
```
Expected: migration applies cleanly; Prisma Client now has `ForecastGroup` without `is_others` and `FinishGood.is_others: boolean`.

- [ ] **Step 6: Commit**

```bash
git add apps/api/prisma/schema.prisma apps/api/prisma/migrations
git commit -m "feat(db): drop ForecastGroup.is_others, add FinishGood.is_others"
```

---

### Task 2: Shared schema — remove `is_others` from group/bootstrap/history schemas

**Files:**
- Modify: `packages/shared/src/forecast/settings/group.schema.ts:33-40,55-78`
- Modify: `packages/shared/src/forecast/settings/bootstrap.schema.ts:8-28`
- Modify: `packages/shared/src/forecast/settings/history.schema.ts:41-47,60-64`

- [ ] **Step 1: Edit `group.schema.ts`**

Remove `is_others: z.boolean(),` from `RequestForecastGroupSchema` (was line 35), from `ResponseForecastGroupSummarySchema` (was line 58), and from `ResponseForecastGroupSchema` (was line 70).

- [ ] **Step 2: Edit `bootstrap.schema.ts`**

Remove `is_others: z.boolean(),` from `RequestForecastBootstrapCandidateSchema` (was line 11) and from the (non-exported) `ResponseForecastBootstrapCandidateSchema` (was line 26).

- [ ] **Step 3: Edit `history.schema.ts`**

Remove `is_others: z.boolean(),` from `groupSnapshotSchema` (was line 44) and from `bootstrapGroupSchema` (was line 62).

- [ ] **Step 4: Typecheck the shared package**

Run (from `packages/shared/`):
```bash
bun run check
```
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add packages/shared/src/forecast/settings/group.schema.ts packages/shared/src/forecast/settings/bootstrap.schema.ts packages/shared/src/forecast/settings/history.schema.ts
git commit -m "feat(shared): remove is_others from ForecastGroup wire schemas"
```

---

### Task 3: Backend — remove `is_others` from `settings.service.ts`

**Files:**
- Modify: `apps/api/src/modules/application/forecast/settings/settings.service.ts`

- [ ] **Step 1: Trim the bootstrap-engine import**

Change:
```ts
import {
    OTHERS_CATEGORY_SLUGS,
    suggestForecastGroups,
    normalizeForecastGroupName,
} from "./settings.bootstrap.engine.js";
```
to:
```ts
import {
    suggestForecastGroups,
    normalizeForecastGroupName,
} from "./settings.bootstrap.engine.js";
```

- [ ] **Step 2: `groupSnapshot` — drop the field**

Change:
```ts
function groupSnapshot(group: {
    name: string;
    is_others: boolean;
    version: number;
    members: GroupMemberInput[];
}): ForecastConfigSnapshotDTO {
    return snapshotValid({
        kind: "GROUP",
        name: group.name,
        is_others: group.is_others,
        version: group.version,
        members: group.members.map(memberSnapshot),
    });
}
```
to:
```ts
function groupSnapshot(group: {
    name: string;
    version: number;
    members: GroupMemberInput[];
}): ForecastConfigSnapshotDTO {
    return snapshotValid({
        kind: "GROUP",
        name: group.name,
        version: group.version,
        members: group.members.map(memberSnapshot),
    });
}
```

- [ ] **Step 3: `GroupSummaryRow` type — drop the selected field**

Change:
```ts
type GroupSummaryRow = Prisma.ForecastGroupGetPayload<{
    select: {
        id: true;
        name: true;
        is_others: true;
        version: true;
        updated_at: true;
    };
}>;
```
to:
```ts
type GroupSummaryRow = Prisma.ForecastGroupGetPayload<{
    select: {
        id: true;
        name: true;
        version: true;
        updated_at: true;
    };
}>;
```

- [ ] **Step 4: `responseGroup` — drop from the diagnostics call and the DTO**

Change:
```ts
    const diagnostics = diagnoseForecastGroup({
        name: group.name,
        is_others: group.is_others,
        members: members.map((member, index) => ({
            ...member,
            category_slug: group.members[index]!.fg.category?.slug ?? null,
        })),
    });
    return {
        id: group.id,
        name: group.name,
        is_others: group.is_others,
        version: group.version,
```
to:
```ts
    const diagnostics = diagnoseForecastGroup({
        name: group.name,
        members: members.map((member, index) => ({
            ...member,
            category_slug: group.members[index]!.fg.category?.slug ?? null,
        })),
    });
    return {
        id: group.id,
        name: group.name,
        version: group.version,
```

- [ ] **Step 5: `responseGroupSummary` — drop from the DTO**

Change:
```ts
    return {
        id: group.id,
        name: group.name,
        is_others: group.is_others,
        version: group.version,
```
to:
```ts
    return {
        id: group.id,
        name: group.name,
        version: group.version,
```

- [ ] **Step 6: `hasStructureDiff` — drop the comparison**

Change:
```ts
function hasStructureDiff(
    existing: GroupRow | null,
    data: Pick<GroupRow, "name" | "is_others"> & {
        members: GroupMemberInput[];
    },
): boolean {
    if (!existing) return true;
    if (
        existing.name !== data.name ||
        existing.is_others !== data.is_others ||
        existing.members.length !== data.members.length
    ) {
        return true;
    }
```
to:
```ts
function hasStructureDiff(
    existing: GroupRow | null,
    data: Pick<GroupRow, "name"> & {
        members: GroupMemberInput[];
    },
): boolean {
    if (!existing) return true;
    if (
        existing.name !== data.name ||
        existing.members.length !== data.members.length
    ) {
        return true;
    }
```

- [ ] **Step 7: `listGroups` raw-SQL aggregate — drop the join, column, and mismatch term**

Change the `member_flags` CTE's SELECT and FROM/JOIN:
```ts
            WITH member_flags AS (
                SELECT
                    p.forecast_group_id,
                    p.fg_id,
                    p.forecast_role,
                    p.mirror_source_fg_id,
                    p.reference_distribution_percentage,
                    p.distribution_percentage,
                    fg.status,
                    fg.deleted_at,
                    g.is_others,
                    LOWER(category.slug) AS category_slug,
                    source.forecast_group_id AS source_group_id
                FROM finish_good_forecast_params p
                JOIN finish_goods fg ON fg.id = p.fg_id
                JOIN forecast_groups g ON g.id = p.forecast_group_id
                LEFT JOIN finish_good_categories category ON category.id = fg.category_id
                LEFT JOIN finish_good_forecast_params source
                    ON source.fg_id = p.mirror_source_fg_id
                WHERE p.forecast_group_id IN (${Prisma.join(groupIds)})
```
to:
```ts
            WITH member_flags AS (
                SELECT
                    p.forecast_group_id,
                    p.fg_id,
                    p.forecast_role,
                    p.mirror_source_fg_id,
                    p.reference_distribution_percentage,
                    p.distribution_percentage,
                    fg.status,
                    fg.deleted_at,
                    LOWER(category.slug) AS category_slug,
                    source.forecast_group_id AS source_group_id
                FROM finish_good_forecast_params p
                JOIN finish_goods fg ON fg.id = p.fg_id
                LEFT JOIN finish_good_categories category ON category.id = fg.category_id
                LEFT JOIN finish_good_forecast_params source
                    ON source.fg_id = p.mirror_source_fg_id
                WHERE p.forecast_group_id IN (${Prisma.join(groupIds)})
```

Then drop the `is_others_mismatch_count` computed column entirely:
```ts
                    COUNT(*) FILTER (WHERE forecast_role = 'ANCHOR')::int AS anchor_count
                    ,COUNT(*) FILTER (
                        WHERE category_slug IS NULL
                           OR BTRIM(category_slug, E' \t\n\r\f\v') = ''
                           OR is_others IS DISTINCT FROM EXISTS (
                               SELECT 1
                               FROM unnest(${othersCategoryPatterns}::text[]) AS pattern
                               WHERE category_slug LIKE pattern
                           )
                    )::int AS is_others_mismatch_count
                FROM member_flags
                GROUP BY forecast_group_id
            )
```
becomes:
```ts
                    COUNT(*) FILTER (WHERE forecast_role = 'ANCHOR')::int AS anchor_count
                FROM member_flags
                GROUP BY forecast_group_id
            )
```

Then drop it from the `warning_count` sum:
```ts
                (
                    missing_role_count
                    + missing_mirror_count
                    + invalid_mirror_count
                    + ineligible_count
                    + is_others_mismatch_count
                    + CASE WHEN anchor_count = 0 THEN 1 ELSE 0 END
                    + CASE WHEN ROUND(edar_total * 100) <> 10000 THEN 1 ELSE 0 END
                    + CASE WHEN ROUND(acuan_total * 100) <> 10000 THEN 1 ELSE 0 END
                )::int AS warning_count
```
becomes:
```ts
                (
                    missing_role_count
                    + missing_mirror_count
                    + invalid_mirror_count
                    + ineligible_count
                    + CASE WHEN anchor_count = 0 THEN 1 ELSE 0 END
                    + CASE WHEN ROUND(edar_total * 100) <> 10000 THEN 1 ELSE 0 END
                    + CASE WHEN ROUND(acuan_total * 100) <> 10000 THEN 1 ELSE 0 END
                )::int AS warning_count
```

Finally, drop the now-unused `othersCategoryPatterns` local above the query:
```ts
    const groupIds = groups.map((group) => group.id);
    const othersCategoryPatterns = OTHERS_CATEGORY_SLUGS.map(
        (slug) => `%${slug}%`,
    );
    const [aggregateRows, mirrorEdges] = groupIds.length
```
becomes:
```ts
    const groupIds = groups.map((group) => group.id);
    const [aggregateRows, mirrorEdges] = groupIds.length
```

- [ ] **Step 8: `persistGroup` — drop the field from its `data` param, the create/update payloads, and both snapshots**

Change the function signature's `data` shape:
```ts
async function persistGroup(
    tx: Tx,
    data: {
        id?: string;
        name: string;
        is_others: boolean;
        members: GroupMemberInput[];
        version: number;
    },
```
to:
```ts
async function persistGroup(
    tx: Tx,
    data: {
        id?: string;
        name: string;
        members: GroupMemberInput[];
        version: number;
    },
```

Change the update/create Prisma payloads:
```ts
            const update = await tx.forecastGroup.updateMany({
                where: { id: existing.id, version: data.version },
                data: {
                    name: data.name,
                    name_key: key,
                    is_others: data.is_others,
                    version: { increment: 1 },
                    updated_by: actorEmail,
                },
            });
```
to:
```ts
            const update = await tx.forecastGroup.updateMany({
                where: { id: existing.id, version: data.version },
                data: {
                    name: data.name,
                    name_key: key,
                    version: { increment: 1 },
                    updated_by: actorEmail,
                },
            });
```
and:
```ts
            const created = await tx.forecastGroup.create({
                data: {
                    name: data.name,
                    name_key: key,
                    is_others: data.is_others,
                    created_by: actorEmail,
                    updated_by: actorEmail,
                },
            });
```
to:
```ts
            const created = await tx.forecastGroup.create({
                data: {
                    name: data.name,
                    name_key: key,
                    created_by: actorEmail,
                    updated_by: actorEmail,
                },
            });
```

Change the before/after snapshot calls:
```ts
    const before = existing
        ? groupSnapshot({
              name: existing.name,
              is_others: existing.is_others,
              version: existing.version,
              members: inputMembers(existing),
          })
        : null;
    const after = groupSnapshot({
        name: result.name,
        is_others: result.is_others,
        version: result.version,
```
to:
```ts
    const before = existing
        ? groupSnapshot({
              name: existing.name,
              version: existing.version,
              members: inputMembers(existing),
          })
        : null;
    const after = groupSnapshot({
        name: result.name,
        version: result.version,
```

- [ ] **Step 9: `createGroup`/`updateGroup` — drop from the `persistGroup` call args**

Change:
```ts
    return prisma.$transaction((tx) =>
        persistGroup(
            tx,
            {
                name: data.name,
                is_others: data.is_others,
                members: normalizeMembers(data.members),
                version: 1,
            },
```
to:
```ts
    return prisma.$transaction((tx) =>
        persistGroup(
            tx,
            {
                name: data.name,
                members: normalizeMembers(data.members),
                version: 1,
            },
```

and in `updateGroup`:
```ts
            {
                name: data.name,
                is_others: data.is_others,
                members: normalizeMembers(data.members),
                id,
                version: data.version,
            },
```
to:
```ts
            {
                name: data.name,
                members: normalizeMembers(data.members),
                id,
                version: data.version,
            },
```

- [ ] **Step 10: `deleteGroup` — drop from the before snapshot**

Change:
```ts
            const before = groupSnapshot({
                name: group.name,
                is_others: group.is_others,
                version: group.version,
                members: inputMembers(group),
            });
```
to:
```ts
            const before = groupSnapshot({
                name: group.name,
                version: group.version,
                members: inputMembers(group),
            });
```

- [ ] **Step 11: `confirmBootstrap` — drop from candidate mapping, group creation, and the BOOTSTRAP snapshot**

Change:
```ts
        const candidates = data.groups.map((candidate) => ({
            name: candidate.name,
            nameKey: normalizeForecastGroupName(candidate.name),
            isOthers: candidate.is_others,
            members: normalizeMembers(candidate.members),
        }));
```
to:
```ts
        const candidates = data.groups.map((candidate) => ({
            name: candidate.name,
            nameKey: normalizeForecastGroupName(candidate.name),
            members: normalizeMembers(candidate.members),
        }));
```

Change:
```ts
            createdGroups = await tx.forecastGroup.createManyAndReturn({
                data: candidates.map((candidate) => ({
                    name: candidate.name,
                    name_key: candidate.nameKey,
                    is_others: candidate.isOthers,
                    created_by: actorEmail,
                    updated_by: actorEmail,
                })),
                select: { id: true, name_key: true },
            });
```
to:
```ts
            createdGroups = await tx.forecastGroup.createManyAndReturn({
                data: candidates.map((candidate) => ({
                    name: candidate.name,
                    name_key: candidate.nameKey,
                    created_by: actorEmail,
                    updated_by: actorEmail,
                })),
                select: { id: true, name_key: true },
            });
```

Change the `BOOTSTRAP` history snapshot:
```ts
                after: snapshotValid({
                    kind: "BOOTSTRAP",
                    groups: orderedGroups.map((group) => ({
                        name: group.name,
                        is_others: group.is_others,
                        members: [...group.members]
```
to:
```ts
                after: snapshotValid({
                    kind: "BOOTSTRAP",
                    groups: orderedGroups.map((group) => ({
                        name: group.name,
                        members: [...group.members]
```

- [ ] **Step 12: Typecheck**

From `apps/api/`:
```bash
bun run typecheck
```
Expected: errors remain in `settings.bootstrap.engine.ts`, `settings.diagnostics.engine.ts`, and test files (fixed in Tasks 4-5) — confirm no NEW errors inside `settings.service.ts` itself beyond what those two files' still-unfixed exports cause.

- [ ] **Step 13: Commit**

```bash
git add apps/api/src/modules/application/forecast/settings/settings.service.ts
git commit -m "feat(forecast): remove is_others from ForecastGroup service layer"
```

---

### Task 4: Backend — remove `is_others` from bootstrap + diagnostics engines

**Files:**
- Modify: `apps/api/src/modules/application/forecast/settings/settings.bootstrap.engine.ts:224-233`
- Modify: `apps/api/src/modules/application/forecast/settings/settings.diagnostics.engine.ts:11-14,107-116`

- [ ] **Step 1: `suggestForecastGroups` — drop the `is_others` candidate field**

Change:
```ts
        const candidate: ForecastBootstrapCandidate = {
            name,
            is_others: sortedMembers.some(
                (member) => isOthersCategorySlug(member.category_slug) === true,
            ),
            members: [],
        };
```
to:
```ts
        const candidate: ForecastBootstrapCandidate = {
            name,
            members: [],
        };
```

`isOthersCategorySlug` itself, `OTHERS_CATEGORY_SLUGS`, and `resolveRole`'s use of `isOthersCategorySlug` (for per-member role suggestion) are untouched.

- [ ] **Step 2: `ForecastDiagnosticGroup` type — drop `is_others`**

Change:
```ts
type ForecastDiagnosticGroup = Pick<
    ResponseForecastGroupDTO,
    "name" | "is_others"
> & { members: ForecastGroupMember[] };
```
to:
```ts
type ForecastDiagnosticGroup = Pick<
    ResponseForecastGroupDTO,
    "name"
> & { members: ForecastGroupMember[] };
```

- [ ] **Step 3: `diagnoseForecastGroup` — drop the mismatch check**

Change:
```ts
        const suggestedIsOthers = isOthersCategorySlug(member.category_slug);
        if (suggestedIsOthers === null || group.is_others !== suggestedIsOthers) {
            diagnostics.push({
                code: "AMBIGUOUS_SUGGESTION",
                severity: "WARNING",
                fg_slug: member.fg_slug,
                field: "is_others",
                details: "Klasifikasi OTHERS tidak cocok dengan metadata FG",
            });
        }
    }
```
to:
```ts
    }
```

(this removes the entire `if` block — the closing `}` shown belongs to the enclosing `for` loop, keep that one)

- [ ] **Step 4: Drop the now-unused `isOthersCategorySlug` import if this was its only use in the file**

Check remaining usages:
```bash
grep -n "isOthersCategorySlug" apps/api/src/modules/application/forecast/settings/settings.diagnostics.engine.ts
```
If the only remaining line is the `import { isOthersCategorySlug } from "./settings.bootstrap.engine.js";` itself, remove that import line. If `resolveRole`-equivalent logic elsewhere in this file still calls it, leave the import (it should — verify by reading the grep output before deciding).

- [ ] **Step 5: Typecheck**

```bash
bun run typecheck
```
Expected: remaining errors confined to test files (fixed in Task 5).

- [ ] **Step 6: Commit**

```bash
git add apps/api/src/modules/application/forecast/settings/settings.bootstrap.engine.ts apps/api/src/modules/application/forecast/settings/settings.diagnostics.engine.ts
git commit -m "feat(forecast): remove is_others from bootstrap suggestion + diagnostics engines"
```

---

### Task 5: Backend test cleanup — settings service/bootstrap/diagnostics/routes

**Files:**
- Modify: `apps/api/src/test/forecast/settings/settings.service.test.ts` (36 occurrences)
- Modify: `apps/api/src/test/forecast/settings/settings.bootstrap.test.ts` (1 occurrence)
- Modify: `apps/api/src/test/forecast/settings/settings.diagnostics.test.ts` (9 occurrences, 3 dedicated tests)
- Modify: `apps/api/src/test/forecast/settings/settings.routes.test.ts` (21 occurrences)

- [ ] **Step 1: Run typecheck to get the full list of compile errors**

From `apps/api/`:
```bash
bun run typecheck 2>&1 | grep -E "settings\.(service|bootstrap|diagnostics|routes)\.test\.ts"
```
This lists every line where an `is_others` object-literal property or property-access is now a type error (excess-property or does-not-exist).

- [ ] **Step 2: Fix every reported line in `settings.service.test.ts`**

For each reported error, delete the `is_others: <value>,` line from the object literal, or (for property-access errors like `result.is_others`) delete/adjust the assertion that reads it. Do **not** delete surrounding fixture/assertion code — only the `is_others`-specific line or clause.

Then, separately, delete the entire dedicated test case (its `test("...", async () => { ... });` block, not just fixture lines):
```
test("keeps detail diagnostics and list warning counts aligned for both is_others mismatch directions", async () => {
```
(currently starts around line 563) — this test exists solely to verify the mismatch-diagnostic/warning-count behavior being removed.

- [ ] **Step 3: Fix `settings.bootstrap.test.ts`**

Fix the one reported property-access error (`?.is_others` around line 99) by removing that assertion/expectation line.

- [ ] **Step 4: Fix `settings.diagnostics.test.ts`**

Delete these three entire test cases (their full `test(...)` blocks):
```
test("warns when an OTHERS group contains a regular forecast category", () => {
test("warns when a regular group contains an OTHERS category", () => {
test("treats missing category as ambiguous for both group types", () => {
```
(currently around lines 173, 201, 227) — all three test the removed mismatch diagnostic. Also remove the shared fixture's `is_others: false,` base field (currently line 24) if reported by typecheck.

- [ ] **Step 5: Fix `settings.routes.test.ts` — typed occurrences**

Fix every typecheck-reported line the same way as Step 2 (property-access sites like `group.is_others`, `created.is_others`, `acuanUpdated.is_others` etc. — these are typed and will be caught).

- [ ] **Step 6: Fix `settings.routes.test.ts` — untyped `JSON.stringify` occurrences**

These bypass TypeScript (`JSON.stringify` takes `any`) and won't appear in Step 1's typecheck output. Grep for them explicitly:
```bash
grep -n "is_others" apps/api/src/test/forecast/settings/settings.routes.test.ts
```
Remove `is_others: <value>,` from every remaining `JSON.stringify({...})` request-body literal reported (request bodies sent to `POST /groups`, `PUT /groups/:id`, `POST /groups/bootstrap-confirm`, and the RBAC-denial fixture bodies around line 182-186). These are functionally inert once the BE schema stops reading `is_others` (non-`.strict()` Zod schemas silently drop unknown keys), but must be removed for clarity.

- [ ] **Step 7: Run all four test files**

```bash
bun test src/test/forecast/settings/settings.service.test.ts src/test/forecast/settings/settings.bootstrap.test.ts src/test/forecast/settings/settings.diagnostics.test.ts src/test/forecast/settings/settings.routes.test.ts
```
Expected: PASS.

- [ ] **Step 8: Full backend typecheck**

```bash
bun run typecheck
```
Expected: zero remaining `is_others`-related errors under `apps/api/`.

- [ ] **Step 9: Commit**

```bash
git add apps/api/src/test/forecast/settings
git commit -m "test(forecast): remove is_others coverage from ForecastGroup tests"
```

---

### Task 6: Frontend — remove `is_others` from group-workspace + bootstrap-preview-dialog

**Files:**
- Modify: `apps/web/src/features/forecast/settings/components/group-workspace.tsx`
- Modify: `apps/web/src/features/forecast/settings/components/bootstrap-preview-dialog.tsx`

- [ ] **Step 1: `group-workspace.tsx` — form type + defaults**

Change:
```ts
    const nameForm = useForm<{ name: string; is_others: boolean; reason: string }>({
        defaultValues: { name: "", is_others: false, reason: "" },
    });
```
to:
```ts
    const nameForm = useForm<{ name: string; reason: string }>({
        defaultValues: { name: "", reason: "" },
    });
```

- [ ] **Step 2: `group-workspace.tsx` — reset calls**

In the selection-reset `useEffect`, change:
```ts
            nameForm.reset({ name: selectedGroup.name, is_others: selectedGroup.is_others, reason: "" });
```
to:
```ts
            nameForm.reset({ name: selectedGroup.name, reason: "" });
```

In `handleCreateNew`, change:
```ts
        nameForm.reset({ name: "", is_others: false, reason: "" });
```
to:
```ts
        nameForm.reset({ name: "", reason: "" });
```

In `handleReloadLatest`, change:
```ts
            nameForm.reset({ name: fresh.data.name, is_others: fresh.data.is_others, reason: "" });
```
to:
```ts
            nameForm.reset({ name: fresh.data.name, reason: "" });
```

- [ ] **Step 3: `group-workspace.tsx` — mutation payloads**

In `handleSave`, change:
```ts
        if (isCreating) {
            create.mutate({ name, is_others: values.is_others, members, reason });
        } else if (selectedId && selectedGroup?.id === selectedId && draftInitialized) {
            update.mutate({
                id: selectedId,
                body: {
                    name,
                    is_others: values.is_others,
                    version: selectedGroup.version,
                    members,
                    reason,
                },
            });
        }
```
to:
```ts
        if (isCreating) {
            create.mutate({ name, members, reason });
        } else if (selectedId && selectedGroup?.id === selectedId && draftInitialized) {
            update.mutate({
                id: selectedId,
                body: {
                    name,
                    version: selectedGroup.version,
                    members,
                    reason,
                },
            });
        }
```

- [ ] **Step 4: `group-workspace.tsx` — remove the "Others toggle" block**

Delete this entire block (the comment, the `Can` wrapper, and its contents):
```tsx
                                {/* Others toggle */}
                                <Can
                                    perm={PERMISSIONS.forecast.settingsManage}
                                    fallback={
                                        <div className="flex items-center gap-2">
                                            <span className="text-[10px] font-extrabold uppercase text-muted-foreground">
                                                Grup Others
                                            </span>
                                            <span className="text-xs text-foreground">
                                                {nameForm.watch("is_others") ? "Ya" : "Tidak"}
                                            </span>
                                        </div>
                                    }
                                >
                                    <div className="flex items-center gap-2.5">
                                        <Switch
                                            id="group-is-others"
                                            checked={nameForm.watch("is_others")}
                                            onCheckedChange={(checked) =>
                                                nameForm.setValue("is_others", checked)
                                            }
                                        />
                                        <Label
                                            htmlFor="group-is-others"
                                            className="text-[10px] font-extrabold uppercase text-muted-foreground"
                                        >
                                            Grup Others (mandiri/independent)
                                        </Label>
                                    </div>
                                </Can>

```

- [ ] **Step 5: `group-workspace.tsx` — drop now-unused imports if applicable**

Check whether `Switch` and `Label` are still used elsewhere in the file:
```bash
grep -n "Switch\|Label" apps/web/src/features/forecast/settings/components/group-workspace.tsx
```
`Label` is still used by `InputForm`'s internal rendering only if imported separately for that purpose — verify from the grep output; remove the `import { Switch } from "@/components/ui/switch";` and/or `import { Label } from "@/components/ui/label";` lines only if the grep shows zero remaining usages of that identifier.

- [ ] **Step 6: `bootstrap-preview-dialog.tsx` — request payload mapping**

Change:
```ts
    const requestCandidates: RequestForecastBootstrapCandidateDTO[] | undefined = candidates?.map((group) => ({
        name: group.name,
        is_others: group.is_others,
        members: group.members.map((member) => ({
```
to:
```ts
    const requestCandidates: RequestForecastBootstrapCandidateDTO[] | undefined = candidates?.map((group) => ({
        name: group.name,
        members: group.members.map((member) => ({
```

- [ ] **Step 7: `bootstrap-preview-dialog.tsx` — remove the per-candidate Others switch**

Change:
```tsx
                                        <div className="flex items-center gap-2">
                                            <Input
                                                type="text"
                                                value={group.name}
                                                onChange={(e) =>
                                                    patchGroup(gi, { name: e.target.value })
                                                }
                                                className="h-8 flex-1 text-xs"
                                                aria-label={`Nama grup ${gi + 1}`}
                                            />
                                            <div className="flex items-center gap-2">
                                                <Switch
                                                    id={`bootstrap-others-${gi}`}
                                                    aria-label={`Others ${group.name}`}
                                                    checked={group.is_others}
                                                    onCheckedChange={(checked) =>
                                                        patchGroup(gi, { is_others: checked })
                                                    }
                                                />
                                                <span className="text-[10px] text-muted-foreground">
                                                    Others
                                                </span>
                                            </div>
                                            <Button
```
to:
```tsx
                                        <div className="flex items-center gap-2">
                                            <Input
                                                type="text"
                                                value={group.name}
                                                onChange={(e) =>
                                                    patchGroup(gi, { name: e.target.value })
                                                }
                                                className="h-8 flex-1 text-xs"
                                                aria-label={`Nama grup ${gi + 1}`}
                                            />
                                            <Button
```

- [ ] **Step 8: `bootstrap-preview-dialog.tsx` — drop the now-unused `Switch` import**

```bash
grep -n "Switch" apps/web/src/features/forecast/settings/components/bootstrap-preview-dialog.tsx
```
If the only remaining match is the `import { Switch } from "@/components/ui/switch";` line, remove it.

- [ ] **Step 9: Commit**

```bash
git add apps/web/src/features/forecast/settings/components/group-workspace.tsx apps/web/src/features/forecast/settings/components/bootstrap-preview-dialog.tsx
git commit -m "feat(web): remove is_others toggle from group workspace + bootstrap dialog"
```

---

### Task 7: Frontend — remove `is_others` from group-list + history-snapshot-diff

**Files:**
- Modify: `apps/web/src/features/forecast/settings/components/group-list.tsx:86-93`
- Modify: `apps/web/src/features/forecast/settings/components/history-snapshot-diff.tsx:66-75,84-94`

- [ ] **Step 1: `group-list.tsx` — remove the Others badge**

Change:
```tsx
                            <div className="flex min-w-0 flex-1 flex-col">
                                <div className="flex items-center gap-2">
                                    <span className="truncate text-sm font-bold text-foreground">{g.name}</span>
                                    {g.is_others && (
                                        <StatusPill className="border px-1.5 py-0 text-[9px] font-black uppercase tracking-widest">
                                            Others
                                        </StatusPill>
                                    )}
                                </div>
```
to:
```tsx
                            <div className="flex min-w-0 flex-1 flex-col">
                                <div className="flex items-center gap-2">
                                    <span className="truncate text-sm font-bold text-foreground">{g.name}</span>
                                </div>
```

- [ ] **Step 2: `history-snapshot-diff.tsx` — drop the GROUP `type` row**

Change:
```ts
        case "GROUP": {
            const groupLabelBySlug = new Map(snapshot.members.map((member, index) => [member.fg_slug, memberLabel(member, index + 1)]));
            return [
                { key: "group:name", label: "Nama Grup", value: snapshot.name },
                { key: "group:type", label: "Tipe", value: snapshot.is_others ? "Others" : "Reguler" },
                { key: "group:version", label: "Versi", value: String(snapshot.version) },
```
to:
```ts
        case "GROUP": {
            const groupLabelBySlug = new Map(snapshot.members.map((member, index) => [member.fg_slug, memberLabel(member, index + 1)]));
            return [
                { key: "group:name", label: "Nama Grup", value: snapshot.name },
                { key: "group:version", label: "Versi", value: String(snapshot.version) },
```

- [ ] **Step 3: `history-snapshot-diff.tsx` — drop the BOOTSTRAP `type` row**

Change:
```ts
                : snapshot.groups.flatMap((group) => {
                      const labelBySlug = new Map(group.members.map((member, index) => [member.fg_slug, memberLabel(member, index + 1)]));
                      return [
                          { key: `bootstrap:${group.name}:type`, label: `${group.name} · Tipe`, value: group.is_others ? "Others" : "Reguler" },
                          { key: `bootstrap:${group.name}:count`, label: `${group.name} · Jumlah Anggota`, value: String(group.members.length) },
```
to:
```ts
                : snapshot.groups.flatMap((group) => {
                      const labelBySlug = new Map(group.members.map((member, index) => [member.fg_slug, memberLabel(member, index + 1)]));
                      return [
                          { key: `bootstrap:${group.name}:count`, label: `${group.name} · Jumlah Anggota`, value: String(group.members.length) },
```

- [ ] **Step 4: Commit**

```bash
git add apps/web/src/features/forecast/settings/components/group-list.tsx apps/web/src/features/forecast/settings/components/history-snapshot-diff.tsx
git commit -m "feat(web): remove is_others badge and history diff rows"
```

---

### Task 8: Frontend test cleanup — settings components + hooks

**Files:**
- Modify: `apps/web/src/test/forecast/settings/use.settings.test.tsx`
- Modify: `apps/web/src/test/forecast/settings/settings.service.test.ts`
- Modify: `apps/web/src/test/forecast/settings/components/bootstrap-preview-dialog.test.tsx`
- Modify: `apps/web/src/test/forecast/settings/components/history-panel.test.tsx`
- Modify: `apps/web/src/test/forecast/settings/components/group-workspace.test.tsx`
- Modify: `apps/web/src/test/forecast/settings/components/history-snapshot-diff.test.tsx`
- Modify: `apps/web/src/test/forecast/settings/components/group-list.test.tsx`

- [ ] **Step 1: Typecheck to find typed occurrences**

From `apps/web/`:
```bash
bun run typecheck 2>&1 | grep -E "forecast/settings"
```
Fix every reported line by deleting the `is_others` property/access, same discipline as Task 5 Step 2 (delete the specific line/clause, not surrounding code).

- [ ] **Step 2: Grep for remaining untyped occurrences**

```bash
grep -rn "is_others" apps/web/src/test/forecast/settings
```
Fix anything typecheck didn't catch (e.g. mock data objects typed as loosely-typed test fixtures, or string assertions like `screen.getByText("Others")` / `screen.queryByText("Others")` in `group-list.test.tsx` and `group-workspace.test.tsx` that assert the now-removed badge/switch — delete or update these assertions to match the new UI, e.g. an assertion that the Others badge/switch is absent becomes unnecessary rather than an assertion that it's present).

- [ ] **Step 3: Run the full affected test set**

From `apps/web/`:
```bash
bunx vitest run src/test/forecast/settings
```
Expected: PASS. Fix any runtime failures iteratively (re-run after each fix).

- [ ] **Step 4: Commit**

```bash
git add apps/web/src/test/forecast/settings
git commit -m "test(web): remove is_others coverage from ForecastGroup component tests"
```

---

## Part B — add `FinishGood.is_others` (RM-parity)

### Task 9: Shared schema — add `is_others` to FG + FG import schemas

**Files:**
- Modify: `packages/shared/src/inventory/fg/fg.schema.ts:17-44,46-67,69-96`
- Modify: `packages/shared/src/inventory/fg/import/import.schema.ts:1-16,30-50,71-85`

- [ ] **Step 1: `fg.schema.ts` — `RequestFGSchema` + `RequestFGDTO`**

Change:
```ts
export const RequestFGSchema = z.object({
  code: FG_CODE_SCHEMA,
  name: z.string().trim().min(1).max(100),
  size: z.coerce.number().int().min(1),
  gender: z.enum(GENDER).default("UNISEX"),
  status: z.enum(FG_STATUS).default("ACTIVE"),
  category: z.preprocess(emptyToNull, z.string().trim().nullable().optional()),
  unit: z.preprocess(emptyToNull, z.string().trim().nullable().optional()),
  description: z.string().optional(),
  z_value: z.coerce.number().positive().nullable().optional(),
  lead_time: z.coerce.number().int().min(0).nullable().optional(),
  distribution_percentage: z.coerce.number().min(0).max(200).nullable().optional(),
  safety_percentage: z.coerce.number().min(0).max(200).nullable().optional(),
});
export type RequestFGDTO = {
  code: string;
  name: string;
  size: number;
  gender?: "WOMEN" | "MEN" | "UNISEX";
  status?: "PENDING" | "ACTIVE" | "FAVOURITE";
  category?: string | null;
  unit?: string | null;
  description?: string;
  z_value?: number | null;
  lead_time?: number | null;
  distribution_percentage?: number | null;
  safety_percentage?: number | null;
};
```
to:
```ts
export const RequestFGSchema = z.object({
  code: FG_CODE_SCHEMA,
  name: z.string().trim().min(1).max(100),
  size: z.coerce.number().int().min(1),
  gender: z.enum(GENDER).default("UNISEX"),
  status: z.enum(FG_STATUS).default("ACTIVE"),
  category: z.preprocess(emptyToNull, z.string().trim().nullable().optional()),
  unit: z.preprocess(emptyToNull, z.string().trim().nullable().optional()),
  description: z.string().optional(),
  is_others: z.boolean().optional().transform((value) => value ?? false),
  z_value: z.coerce.number().positive().nullable().optional(),
  lead_time: z.coerce.number().int().min(0).nullable().optional(),
  distribution_percentage: z.coerce.number().min(0).max(200).nullable().optional(),
  safety_percentage: z.coerce.number().min(0).max(200).nullable().optional(),
});
export type RequestFGDTO = {
  code: string;
  name: string;
  size: number;
  gender?: "WOMEN" | "MEN" | "UNISEX";
  status?: "PENDING" | "ACTIVE" | "FAVOURITE";
  category?: string | null;
  unit?: string | null;
  description?: string;
  is_others?: boolean;
  z_value?: number | null;
  lead_time?: number | null;
  distribution_percentage?: number | null;
  safety_percentage?: number | null;
};
```

- [ ] **Step 2: `fg.schema.ts` — `ResponseFGSchema`**

Change:
```ts
export const ResponseFGSchema = z.object({
  code: z.string(),
  slug: z.string(),
  name: z.string(),
  gender: z.enum(GENDER),
  status: z.enum(FG_STATUS),
  size: z.number().nullable(),
  category: z.string().nullable(),
  unit: z.string().nullable(),
  description: z.string().nullable(),
  updated_by: z.string().nullable(),
```
to:
```ts
export const ResponseFGSchema = z.object({
  code: z.string(),
  slug: z.string(),
  name: z.string(),
  gender: z.enum(GENDER),
  status: z.enum(FG_STATUS),
  size: z.number().nullable(),
  category: z.string().nullable(),
  unit: z.string().nullable(),
  description: z.string().nullable(),
  is_others: z.boolean(),
  updated_by: z.string().nullable(),
```

- [ ] **Step 3: `fg.schema.ts` — `QueryFGSchema` + `QueryFGDTO`**

Change:
```ts
export const QueryFGSchema = z.object({
  category_id: z.coerce.number().int().positive().optional(),
  size_id: z.coerce.number().int().positive().optional(),
  unit_id: z.coerce.number().int().positive().optional(),
  gender: z.enum(GENDER).optional(),
  status: z.enum(FG_STATUS).optional(),
  trash: queryBool.default(false).optional(),
```
to:
```ts
export const QueryFGSchema = z.object({
  category_id: z.coerce.number().int().positive().optional(),
  size_id: z.coerce.number().int().positive().optional(),
  unit_id: z.coerce.number().int().positive().optional(),
  gender: z.enum(GENDER).optional(),
  status: z.enum(FG_STATUS).optional(),
  is_others: queryBool.optional(),
  trash: queryBool.default(false).optional(),
```

Change the matching `QueryFGDTO` type:
```ts
export type QueryFGDTO = {
  category_id?: number;
  size_id?: number;
  unit_id?: number;
  gender?: "WOMEN" | "MEN" | "UNISEX";
  status?: "PENDING" | "ACTIVE" | "FAVOURITE";
  trash?: boolean;
```
to:
```ts
export type QueryFGDTO = {
  category_id?: number;
  size_id?: number;
  unit_id?: number;
  gender?: "WOMEN" | "MEN" | "UNISEX";
  status?: "PENDING" | "ACTIVE" | "FAVOURITE";
  is_others?: boolean;
  trash?: boolean;
```

- [ ] **Step 4: `fg.schema.ts` — new bulk-forecast schema**

Add after `ParamFGSchema`:
```ts
export const RequestFGBulkForecastSchema = z.object({
  slugs: z.array(z.string().trim().min(1, "Slug FG tidak valid")).min(1).max(500),
  is_others: z.boolean(),
}).strict();
export type RequestFGBulkForecastDTO = z.input<typeof RequestFGBulkForecastSchema>;
```

- [ ] **Step 5: `import.schema.ts` — header + preprocessor**

Change:
```ts
export const FG_IMPORT_HEADERS = {
  slug: "SLUG",
  code: "CODE",
  safety: "SAFETY",
  name: "NAME",
  category: "CATEGORY",
  gender: "GENDER",
  size: "SIZE",
  uom: "UOM",
  distribution: "DISTRIBUTION",
  zValue: "Z VALUE",
  leadTime: "LEAD TIME",
} as const;
```
to:
```ts
export const FG_IMPORT_HEADERS = {
  slug: "SLUG",
  code: "CODE",
  safety: "SAFETY",
  name: "NAME",
  category: "CATEGORY",
  gender: "GENDER",
  size: "SIZE",
  uom: "UOM",
  distribution: "DISTRIBUTION",
  others: "OTHERS",
  zValue: "Z VALUE",
  leadTime: "LEAD TIME",
} as const;
```

Add an `importOthers` preprocessor above `FGImportRowSchema` (same shape as RM's):
```ts
const importOthers = z.preprocess((value) => {
  if (typeof value !== "string") return value;
  const normalized = value.trim().toUpperCase();
  if (normalized === "") return undefined;
  if (normalized === "TRUE") return true;
  if (normalized === "FALSE") return false;
  return value;
}, z.boolean().optional());
```

- [ ] **Step 6: `import.schema.ts` — wire the column into `FGImportRowSchema`**

Change:
```ts
  [FG_IMPORT_HEADERS.distribution]: z.coerce
    .number()
    .min(0)
    .max(200)
    .optional()
    .default(0),
  [FG_IMPORT_HEADERS.safety]: z.coerce.number().min(0).max(200).optional().default(0),
  [FG_IMPORT_HEADERS.zValue]: z.coerce.number().min(0).optional(),
  [FG_IMPORT_HEADERS.leadTime]: z.coerce.number().int().min(1).optional(),
});
```
to:
```ts
  [FG_IMPORT_HEADERS.distribution]: z.coerce
    .number()
    .min(0)
    .max(200)
    .optional()
    .default(0),
  [FG_IMPORT_HEADERS.safety]: z.coerce.number().min(0).max(200).optional().default(0),
  [FG_IMPORT_HEADERS.others]: importOthers,
  [FG_IMPORT_HEADERS.zValue]: z.coerce.number().min(0).optional(),
  [FG_IMPORT_HEADERS.leadTime]: z.coerce.number().int().min(1).optional(),
});
```

- [ ] **Step 7: `import.schema.ts` — `FGImportPreviewRow` type**

Change:
```ts
export type FGImportPreviewRow = {
  code: string;
  name: string;
  gender: "UNISEX" | "MEN" | "WOMEN";
  size: number;
  category: string | null;
  uom: string | null;
  distribution_percentage: number;
  safety_percentage: number;
  z_value: number | null;
  lead_time: number | null;
  slug: string | null;
  errors: string[];
  warnings: string[];
};
```
to:
```ts
export type FGImportPreviewRow = {
  code: string;
  name: string;
  gender: "UNISEX" | "MEN" | "WOMEN";
  size: number;
  category: string | null;
  uom: string | null;
  distribution_percentage: number;
  safety_percentage: number;
  is_others: boolean | undefined;
  z_value: number | null;
  lead_time: number | null;
  slug: string | null;
  errors: string[];
  warnings: string[];
};
```

- [ ] **Step 8: Typecheck the shared package**

```bash
cd packages/shared && bun run check
```
Expected: PASS.

- [ ] **Step 9: Commit**

```bash
git add packages/shared/src/inventory/fg/fg.schema.ts packages/shared/src/inventory/fg/import/import.schema.ts
git commit -m "feat(shared): add is_others to FG wire schemas + import header"
```

---

### Task 10: Backend — FG CRUD wiring + new bulk-toggle endpoint (TDD)

**Files:**
- Modify: `apps/api/src/test/inventory/fg/fg.service.test.ts`
- Modify: `apps/api/src/modules/application/inventory/fg/fg.service.ts`
- Modify: `apps/api/src/test/inventory/fg/fg.routes.test.ts`
- Modify: `apps/api/src/modules/application/inventory/fg/fg.controller.ts`
- Modify: `apps/api/src/modules/application/inventory/fg/fg.route.ts`

- [ ] **Step 1: Add a failing service test**

Read `apps/api/src/test/inventory/fg/fg.service.test.ts` first to find its existing `create`/`update`/`list` test fixtures and helper functions (e.g. an `createTestFG` or similar builder), then add test cases following that file's established pattern:
- `create()` sets `is_others: false` by default when omitted, and `is_others: true` when passed.
- `update()` can flip `is_others` on an existing FG.
- `buildFGWhere`/`list()` filters by `is_others` when the query param is a boolean.
- A new `setForecastEligibility(slugs, isOthers, actorEmail)` test: bulk-sets `is_others` on the given slugs and returns `{ affected: <count> }`, skipping soft-deleted FGs.

- [ ] **Step 2: Run the new tests to verify they fail**

```bash
bun test src/test/inventory/fg/fg.service.test.ts
```
Expected: FAIL (`is_others` doesn't exist on `FinishGood` payloads yet / `setForecastEligibility` is not exported).

- [ ] **Step 3: Wire `is_others` into `fg.service.ts`**

`mapFGResponse` — change:
```ts
const mapFGResponse = (fg: FGWithRelations): ResponseFGDTO => ({
    code: fg.code,
    slug: fg.slug,
    name: fg.name,
    gender: fg.gender,
    status: fg.status,
    size: fg.size?.size ?? null,
    category: fg.category?.name ?? null,
    unit: fg.unit?.name ?? null,
    description: fg.description ?? null,
    updated_by: fg.updated_by ?? null,
```
to:
```ts
const mapFGResponse = (fg: FGWithRelations): ResponseFGDTO => ({
    code: fg.code,
    slug: fg.slug,
    name: fg.name,
    gender: fg.gender,
    status: fg.status,
    size: fg.size?.size ?? null,
    category: fg.category?.name ?? null,
    unit: fg.unit?.name ?? null,
    description: fg.description ?? null,
    is_others: fg.is_others,
    updated_by: fg.updated_by ?? null,
```

`buildFGWhere` — change:
```ts
const buildFGWhere = (query: QueryFGDTO): Prisma.FinishGoodWhereInput => ({
    deleted_at: query.trash ? { not: null } : null,
    ...(query.status && { status: query.status as FGStatus }),
    ...(query.gender && { gender: query.gender as GENDER }),
    ...(query.category_id && { category_id: query.category_id }),
    ...(query.size_id && { size_id: query.size_id }),
    ...(query.unit_id && { unit_id: query.unit_id }),
```
to:
```ts
const buildFGWhere = (query: QueryFGDTO): Prisma.FinishGoodWhereInput => ({
    deleted_at: query.trash ? { not: null } : null,
    ...(query.status && { status: query.status as FGStatus }),
    ...(query.gender && { gender: query.gender as GENDER }),
    ...(typeof query.is_others === "boolean" && { is_others: query.is_others }),
    ...(query.category_id && { category_id: query.category_id }),
    ...(query.size_id && { size_id: query.size_id }),
    ...(query.unit_id && { unit_id: query.unit_id }),
```

`create()` — change:
```ts
            const fg = await tx.finishGood.create({
                data: {
                    code: data.code,
                    slug: normalizeSlug(data.code),
                    name: data.name,
                    gender: (data.gender ?? "UNISEX") as GENDER,
                    status: (data.status ?? "ACTIVE") as FGStatus,
                    size_id: sizeRec.id,
                    category_id: categoryRec.id,
                    unit_id: unitRec.id,
                    description: data.description ?? null,
                    updated_by: actorEmail,
                },
            });
```
to:
```ts
            const fg = await tx.finishGood.create({
                data: {
                    code: data.code,
                    slug: normalizeSlug(data.code),
                    name: data.name,
                    gender: (data.gender ?? "UNISEX") as GENDER,
                    status: (data.status ?? "ACTIVE") as FGStatus,
                    size_id: sizeRec.id,
                    category_id: categoryRec.id,
                    unit_id: unitRec.id,
                    description: data.description ?? null,
                    is_others: data.is_others ?? false,
                    updated_by: actorEmail,
                },
            });
```

`update()` — `is_others` is a direct scalar `FinishGood` column (like `name`/`status`), so it already flows through unchanged via the existing `...fgFields` spread (the destructure only pulls out `size`/`category`/`unit`/`code`/the forecast-param fields — `is_others` stays in `fgFields` automatically). No code change needed here beyond confirming the destructure list doesn't need it added — verify:
```ts
    const {
        size,
        category,
        unit,
        code: _ignored,
        z_value,
        lead_time,
        distribution_percentage,
        safety_percentage,
        ...fgFields
    } = data;
```
`is_others` is not in this destructure list, so it lands in `fgFields` and is spread into `tx.finishGood.update({ data: { ...fgFields, ... } })` as-is. Leave this function unchanged.

Add `setForecastEligibility` after `update()` (mirrors RM's `rm.service.ts`):
```ts
export const setForecastEligibility = async (
    slugs: string[],
    isOthers: boolean,
    actorEmail: string,
): Promise<{ affected: number }> => {
    const active = await prisma.finishGood.findMany({
        where: { slug: { in: slugs }, deleted_at: null },
        select: { id: true },
    });
    const result = await prisma.finishGood.updateMany({
        where: { id: { in: active.map((fg) => fg.id) } },
        data: { is_others: isOthers, updated_by: actorEmail },
    });
    for (const fg of active) {
        void enqueueFGSheetSync({ action: "upsert", fgId: fg.id });
    }
    return { affected: result.count };
};
```

- [ ] **Step 4: Run the service tests to verify they pass**

```bash
bun test src/test/inventory/fg/fg.service.test.ts
```
Expected: PASS.

- [ ] **Step 5: Add a failing route test**

Read `apps/api/src/test/inventory/fg/fg.routes.test.ts` first for its existing auth-token/request helper pattern, then add a test that `PATCH /inventory/fg/forecast-eligibility` with `{ slugs, is_others }` returns 200 and `{ affected }`, and that it's gated behind `inventory:fg:write` (403 without it) — mirror whatever pattern that file already uses for the other write-gated FG endpoints.

- [ ] **Step 6: Run to verify it fails**

```bash
bun test src/test/inventory/fg/fg.routes.test.ts
```
Expected: FAIL (404 — route doesn't exist yet).

- [ ] **Step 7: Add the controller handler**

In `fg.controller.ts`, add after `updateHandler`:
```ts
export const setForecastEligibilityHandler = async (c: Context) => {
    const body = getValidated<RequestFGBulkForecastDTO>(c, "json");
    const actorEmail = (c.get("user") as RequestUser).email;
    const data = await fgService.setForecastEligibility(body.slugs, body.is_others, actorEmail);
    await logActivity(c, "UPDATE", `Set is_others=${body.is_others} for ${data.affected} FG`);
    return sendSuccess(c, data, 200);
};
```
and add `RequestFGBulkForecastDTO` to the type import at the top of the file:
```ts
import type { RequestFGDTO, QueryFGDTO, ParamFGDTO, ResponseFGDTO } from "./fg.schema.js";
```
becomes:
```ts
import type { RequestFGDTO, QueryFGDTO, ParamFGDTO, ResponseFGDTO, RequestFGBulkForecastDTO } from "./fg.schema.js";
```

- [ ] **Step 8: Add the route**

In `fg.route.ts`, add the import:
```ts
import {
    listHandler,
    detailHandler,
    createHandler,
    updateHandler,
    changeStatusHandler,
    softDeleteHandler,
    restoreHandler,
    cleanHandler,
    exportCsvHandler,
    exportRowsHandler,
} from "./fg.controller.js";
```
becomes:
```ts
import {
    listHandler,
    detailHandler,
    createHandler,
    updateHandler,
    changeStatusHandler,
    setForecastEligibilityHandler,
    softDeleteHandler,
    restoreHandler,
    cleanHandler,
    exportCsvHandler,
    exportRowsHandler,
} from "./fg.controller.js";
```
and add `RequestFGBulkForecastSchema` to the schema import:
```ts
import {
    RequestFGSchema,
    QueryFGSchema,
    ParamFGSchema,
} from "./fg.schema.js";
```
becomes:
```ts
import {
    RequestFGSchema,
    QueryFGSchema,
    ParamFGSchema,
    RequestFGBulkForecastSchema,
} from "./fg.schema.js";
```

Add the route itself — place it right after the `changeStatus` route (both are specific PATCH paths, must be before `/:slug`):
```ts
fgRoute.patch(
    "/status/:slug",
    requirePerm("inventory:fg:write"),
    validate("param", ParamFGSchema),
    validate("query", QueryFGSchema.pick({ status: true }).required()),
    changeStatusHandler,
);
```
becomes:
```ts
fgRoute.patch(
    "/status/:slug",
    requirePerm("inventory:fg:write"),
    validate("param", ParamFGSchema),
    validate("query", QueryFGSchema.pick({ status: true }).required()),
    changeStatusHandler,
);

fgRoute.patch(
    "/forecast-eligibility",
    requirePerm("inventory:fg:write"),
    validate("json", RequestFGBulkForecastSchema),
    setForecastEligibilityHandler,
);
```

- [ ] **Step 9: Run the route test to verify it passes**

```bash
bun test src/test/inventory/fg/fg.routes.test.ts
```
Expected: PASS.

- [ ] **Step 10: Commit**

```bash
git add apps/api/src/modules/application/inventory/fg/fg.service.ts apps/api/src/modules/application/inventory/fg/fg.controller.ts apps/api/src/modules/application/inventory/fg/fg.route.ts apps/api/src/test/inventory/fg/fg.service.test.ts apps/api/src/test/inventory/fg/fg.routes.test.ts
git commit -m "feat(api): wire FG is_others through CRUD + add bulk-toggle endpoint"
```

---

### Task 11: Backend — sheet sync + import pipeline

**Files:**
- Modify: `apps/api/src/modules/application/inventory/fg/sheet/sheet.utils.ts`
- Modify: `apps/api/src/modules/application/inventory/fg/import/import.service.ts`
- Modify: `apps/api/src/modules/application/inventory/fg/import/bulk/bulk.upsert.ts`
- Modify: `apps/api/src/modules/application/inventory/fg/import/queue/import.worker.ts`
- Modify: `apps/api/src/modules/application/inventory/fg/fg.service.ts` (export row mapper)

- [ ] **Step 1: `sheet.utils.ts` — append the OTHERS column**

Change:
```ts
// Returns 8 values (B-I). Caller prepends fg.slug for append: [fg.slug, ...fgToDataRow(fg)]
export const fgToDataRow = (fg: FGWithRelations): string[] => [
    fg.code,                                                              // B: CODE
    fg.forecast_param?.safety_percentage.toString()        ?? "0",       // C: SAFETY
    fg.name,                                                              // D: NAME
    fg.category?.name                                      ?? "",        // E: CATEGORY
    fg.gender,                                                            // F: GENDER
    fg.size?.size?.toString()                              ?? "",        // G: SIZE
    fg.unit?.name                                          ?? "",        // H: UOM
    fg.forecast_param?.distribution_percentage.toString()  ?? "0",      // I: DISTRIBUTION
];
```
to:
```ts
// Returns 9 values (B-J). Caller prepends fg.slug for append: [fg.slug, ...fgToDataRow(fg)]
export const fgToDataRow = (fg: FGWithRelations): string[] => [
    fg.code,                                                              // B: CODE
    fg.forecast_param?.safety_percentage.toString()        ?? "0",       // C: SAFETY
    fg.name,                                                              // D: NAME
    fg.category?.name                                      ?? "",        // E: CATEGORY
    fg.gender,                                                            // F: GENDER
    fg.size?.size?.toString()                              ?? "",        // G: SIZE
    fg.unit?.name                                          ?? "",        // H: UOM
    fg.forecast_param?.distribution_percentage.toString()  ?? "0",      // I: DISTRIBUTION
    fg.is_others ? "TRUE" : "FALSE",                                     // J: OTHERS
];
```

`FGWithRelations` in this file is `FinishGood & { size, category, unit, forecast_param }` — `FinishGood` already includes `is_others` after Task 1's migration + `prisma generate`, so no type change needed here.

- [ ] **Step 2: `import.service.ts` — column index**

Change:
```ts
    const colIdx = {
        slug:         headers.indexOf("SLUG"),
        code:         headers.indexOf("CODE"),
        safety:       headers.indexOf("SAFETY"),
        name:         headers.indexOf("NAME"),
        category:     headers.indexOf("CATEGORY"),
        gender:       headers.indexOf("GENDER"),
        size:         headers.indexOf("SIZE"),
        uom:          headers.indexOf("UOM"),
        distribution: headers.indexOf("DISTRIBUTION"),
        zValue:       headers.indexOf("Z VALUE"),
        leadTime:     headers.indexOf("LEAD TIME"),
    };
```
to:
```ts
    const colIdx = {
        slug:         headers.indexOf("SLUG"),
        code:         headers.indexOf("CODE"),
        safety:       headers.indexOf("SAFETY"),
        name:         headers.indexOf("NAME"),
        category:     headers.indexOf("CATEGORY"),
        gender:       headers.indexOf("GENDER"),
        size:         headers.indexOf("SIZE"),
        uom:          headers.indexOf("UOM"),
        distribution: headers.indexOf("DISTRIBUTION"),
        others:       headers.indexOf("OTHERS"),
        zValue:       headers.indexOf("Z VALUE"),
        leadTime:     headers.indexOf("LEAD TIME"),
    };
```

- [ ] **Step 3: `import.service.ts` — row object + preview rows**

Change:
```ts
        const rowObj = {
            SLUG:         colIdx.slug >= 0 ? r[colIdx.slug] : undefined,
            CODE:         colIdx.code >= 0 ? (r[colIdx.code] ?? "").replace(/^'/, "") : "",
            SAFETY:       colIdx.safety >= 0 ? r[colIdx.safety] : undefined,
            NAME:         colIdx.name >= 0 ? r[colIdx.name] : "",
            CATEGORY:     colIdx.category >= 0 ? r[colIdx.category] : undefined,
            GENDER:       colIdx.gender >= 0 ? r[colIdx.gender] : undefined,
            SIZE:         colIdx.size >= 0 ? r[colIdx.size] : undefined,
            UOM:          colIdx.uom >= 0 ? r[colIdx.uom] : undefined,
            DISTRIBUTION: colIdx.distribution >= 0 ? r[colIdx.distribution] : undefined,
            "Z VALUE":    colIdx.zValue >= 0 ? r[colIdx.zValue] : undefined,
            "LEAD TIME":  colIdx.leadTime >= 0 ? r[colIdx.leadTime] : undefined,
        };
```
to:
```ts
        const rowObj = {
            SLUG:         colIdx.slug >= 0 ? r[colIdx.slug] : undefined,
            CODE:         colIdx.code >= 0 ? (r[colIdx.code] ?? "").replace(/^'/, "") : "",
            SAFETY:       colIdx.safety >= 0 ? r[colIdx.safety] : undefined,
            NAME:         colIdx.name >= 0 ? r[colIdx.name] : "",
            CATEGORY:     colIdx.category >= 0 ? r[colIdx.category] : undefined,
            GENDER:       colIdx.gender >= 0 ? r[colIdx.gender] : undefined,
            SIZE:         colIdx.size >= 0 ? r[colIdx.size] : undefined,
            UOM:          colIdx.uom >= 0 ? r[colIdx.uom] : undefined,
            DISTRIBUTION: colIdx.distribution >= 0 ? r[colIdx.distribution] : undefined,
            OTHERS:       colIdx.others >= 0 ? r[colIdx.others] : undefined,
            "Z VALUE":    colIdx.zValue >= 0 ? r[colIdx.zValue] : undefined,
            "LEAD TIME":  colIdx.leadTime >= 0 ? r[colIdx.leadTime] : undefined,
        };
```

Change the error-branch preview row:
```ts
            previewRows.push({
                code: rowObj.CODE ?? "",
                name: rowObj.NAME ?? "",
                gender: "UNISEX",
                size: 0,
                category: null,
                uom: null,
                distribution_percentage: 0,
                safety_percentage: 0,
                z_value: null,
                lead_time: null,
                slug: rowObj.SLUG ?? null,
                errors,
                warnings: [],
            });
```
to:
```ts
            previewRows.push({
                code: rowObj.CODE ?? "",
                name: rowObj.NAME ?? "",
                gender: "UNISEX",
                size: 0,
                category: null,
                uom: null,
                distribution_percentage: 0,
                safety_percentage: 0,
                is_others: undefined,
                z_value: null,
                lead_time: null,
                slug: rowObj.SLUG ?? null,
                errors,
                warnings: [],
            });
```

Change the success-branch preview row:
```ts
            previewRows.push({
                code: data.CODE,
                name: data.NAME,
                gender: data.GENDER,
                size: data.SIZE!,
                category: data.CATEGORY ?? null,
                uom: data.UOM ?? null,
                distribution_percentage: data.DISTRIBUTION ?? 0,
                safety_percentage: data.SAFETY ?? 0,
                z_value: data["Z VALUE"] ?? null,
                lead_time: data["LEAD TIME"] ?? null,
                slug: data.SLUG ?? null,
                errors: [],
                warnings: [],
            });
```
to:
```ts
            previewRows.push({
                code: data.CODE,
                name: data.NAME,
                gender: data.GENDER,
                size: data.SIZE!,
                category: data.CATEGORY ?? null,
                uom: data.UOM ?? null,
                distribution_percentage: data.DISTRIBUTION ?? 0,
                safety_percentage: data.SAFETY ?? 0,
                is_others: data.OTHERS,
                z_value: data["Z VALUE"] ?? null,
                lead_time: data["LEAD TIME"] ?? null,
                slug: data.SLUG ?? null,
                errors: [],
                warnings: [],
            });
```

- [ ] **Step 4: `bulk.upsert.ts` — `BulkFGRow` type**

Change:
```ts
export type BulkFGRow = {
    slug: string | null;
    code: string;
    name: string;
    gender: "UNISEX" | "MEN" | "WOMEN";
    category_id: number | null;
    size_id: number;
    unit_id: number | null;
    safety_percentage: number;
    distribution_percentage: number;
    z_value: number | null;
    lead_time: number | null;
    updated_by: string;
};
```
to:
```ts
export type BulkFGRow = {
    slug: string | null;
    code: string;
    name: string;
    gender: "UNISEX" | "MEN" | "WOMEN";
    category_id: number | null;
    size_id: number;
    unit_id: number | null;
    safety_percentage: number;
    distribution_percentage: number;
    is_others: boolean | undefined;
    z_value: number | null;
    lead_time: number | null;
    updated_by: string;
};
```

- [ ] **Step 5: `bulk.upsert.ts` — Phase U (slug-match update) raw SQL**

Change:
```ts
        const updateValues = slugRows.map(
            (row) =>
                Prisma.sql`(
                ${row.slug},
                ${row.code},
                ${row.name},
                ${row.gender},
                ${row.category_id},
                ${row.size_id},
                ${row.unit_id},
                ${row.updated_by}
            )`,
        );
        const updatedRows = await tx.$queryRaw<UpsertedRow[]>`
            UPDATE finish_goods SET
                code        = v.code,
                name        = v.name,
                gender      = CAST(v.gender AS "GENDER"),
                category_id = CAST(v.category_id AS INTEGER),
                size_id     = CAST(v.size_id AS INTEGER),
                unit_id     = CAST(v.unit_id AS INTEGER),
                updated_by  = v.updated_by,
                updated_at  = NOW(),
                deleted_at  = NULL
            FROM (VALUES ${Prisma.join(updateValues)})
                AS v(slug, code, name, gender, category_id, size_id, unit_id, updated_by)
            WHERE finish_goods.slug = v.slug
            RETURNING finish_goods.id, finish_goods.code
        `;
        upserted.push(...updatedRows);
```
to:
```ts
        const updateValues = slugRows.map(
            (row) =>
                Prisma.sql`(
                ${row.slug},
                ${row.code},
                ${row.name},
                ${row.gender},
                ${row.category_id},
                ${row.size_id},
                ${row.unit_id},
                ${row.is_others ?? null},
                ${row.updated_by}
            )`,
        );
        const updatedRows = await tx.$queryRaw<UpsertedRow[]>`
            UPDATE finish_goods SET
                code        = v.code,
                name        = v.name,
                gender      = CAST(v.gender AS "GENDER"),
                category_id = CAST(v.category_id AS INTEGER),
                size_id     = CAST(v.size_id AS INTEGER),
                unit_id     = CAST(v.unit_id AS INTEGER),
                is_others   = COALESCE(CAST(v.is_others AS BOOLEAN), finish_goods.is_others),
                updated_by  = v.updated_by,
                updated_at  = NOW(),
                deleted_at  = NULL
            FROM (VALUES ${Prisma.join(updateValues)})
                AS v(slug, code, name, gender, category_id, size_id, unit_id, is_others, updated_by)
            WHERE finish_goods.slug = v.slug
            RETURNING finish_goods.id, finish_goods.code
        `;
        upserted.push(...updatedRows);
```

- [ ] **Step 6: `bulk.upsert.ts` — Phase I (code-match insert) raw SQL**

Change:
```ts
        const fgValues = codeRows.map(
            (row) =>
                Prisma.sql`(
                ${crypto.randomUUID()},
                ${row.code},
                ${normalizeSlug(row.code)},
                ${row.name},
                CAST(${row.gender} AS "GENDER"),
                ${row.category_id},
                ${row.size_id},
                ${row.unit_id},
                ${row.updated_by},
                ${now},
                ${now}
            )`,
        );

        if (mode === "update") {
            const res = await tx.$queryRaw<UpsertedRow[]>`
                INSERT INTO finish_goods
                    (id, code, slug, name, gender, category_id, size_id, unit_id, updated_by, created_at, updated_at)
                VALUES ${Prisma.join(fgValues)}
                ON CONFLICT (code) DO UPDATE SET
                    name        = EXCLUDED.name,
                    gender      = EXCLUDED.gender,
                    category_id = EXCLUDED.category_id,
                    size_id     = EXCLUDED.size_id,
                    unit_id     = EXCLUDED.unit_id,
                    updated_by  = EXCLUDED.updated_by,
                    updated_at  = NOW(),
                    deleted_at  = NULL
                RETURNING id, code
            `;
            upserted.push(...res);
        } else {
            const res = await tx.$queryRaw<UpsertedRow[]>`
                INSERT INTO finish_goods
                    (id, code, slug, name, gender, category_id, size_id, unit_id, updated_by, created_at, updated_at)
                VALUES ${Prisma.join(fgValues)}
                ON CONFLICT (code) DO NOTHING
                RETURNING id, code
            `;
            upserted.push(...res);
        }
```
to:
```ts
        const fgValues = codeRows.map(
            (row) =>
                Prisma.sql`(
                ${crypto.randomUUID()},
                ${row.code},
                ${normalizeSlug(row.code)},
                ${row.name},
                CAST(${row.gender} AS "GENDER"),
                ${row.category_id},
                ${row.size_id},
                ${row.unit_id},
                ${row.is_others ?? false},
                ${row.updated_by},
                ${now},
                ${now}
            )`,
        );
        const forecastEligibilityValues = codeRows.map((row) =>
            Prisma.sql`(${row.code}, ${row.is_others ?? null})`,
        );

        if (mode === "update") {
            const res = await tx.$queryRaw<UpsertedRow[]>`
                INSERT INTO finish_goods
                    (id, code, slug, name, gender, category_id, size_id, unit_id, is_others, updated_by, created_at, updated_at)
                VALUES ${Prisma.join(fgValues)}
                ON CONFLICT (code) DO UPDATE SET
                    name        = EXCLUDED.name,
                    gender      = EXCLUDED.gender,
                    category_id = EXCLUDED.category_id,
                    size_id     = EXCLUDED.size_id,
                    unit_id     = EXCLUDED.unit_id,
                    is_others   = COALESCE(
                        (SELECT CAST(f.is_others AS BOOLEAN)
                         FROM (VALUES ${Prisma.join(forecastEligibilityValues)}) AS f(code, is_others)
                         WHERE CAST(f.code AS VARCHAR(100)) = EXCLUDED.code),
                        finish_goods.is_others
                    ),
                    updated_by  = EXCLUDED.updated_by,
                    updated_at  = NOW(),
                    deleted_at  = NULL
                RETURNING id, code
            `;
            upserted.push(...res);
        } else {
            const res = await tx.$queryRaw<UpsertedRow[]>`
                INSERT INTO finish_goods
                    (id, code, slug, name, gender, category_id, size_id, unit_id, is_others, updated_by, created_at, updated_at)
                VALUES ${Prisma.join(fgValues)}
                ON CONFLICT (code) DO NOTHING
                RETURNING id, code
            `;
            upserted.push(...res);
        }
```

- [ ] **Step 7: `import.worker.ts` — map preview rows into `BulkFGRow`**

Change:
```ts
    const bulkRows: BulkFGRow[] = rowsToProcess.map((r) => ({
        slug:                    r.slug ?? null,

        code:                    r.code,
        name:                    r.name,
        gender:                  r.gender,
        category_id:             r.category ? categoryMap.get(r.category)! : null,
        size_id:                 sizeMap.get(r.size)!,
        unit_id:                 r.uom ? unitMap.get(r.uom)! : null,
        safety_percentage:       r.safety_percentage,
        distribution_percentage: r.distribution_percentage,
        z_value:                 r.z_value,
        lead_time:               r.lead_time,
        updated_by:              "SYSTEM_IMPORT",
    }));
```
to:
```ts
    const bulkRows: BulkFGRow[] = rowsToProcess.map((r) => ({
        slug:                    r.slug ?? null,

        code:                    r.code,
        name:                    r.name,
        gender:                  r.gender,
        category_id:             r.category ? categoryMap.get(r.category)! : null,
        size_id:                 sizeMap.get(r.size)!,
        unit_id:                 r.uom ? unitMap.get(r.uom)! : null,
        safety_percentage:       r.safety_percentage,
        distribution_percentage: r.distribution_percentage,
        is_others:               r.is_others,
        z_value:                 r.z_value,
        lead_time:               r.lead_time,
        updated_by:              "SYSTEM_IMPORT",
    }));
```

- [ ] **Step 8: `fg.service.ts` — export row mapper**

In `resolveFGExportRows`, change:
```ts
    const rows = (items as FGWithRelations[]).map((fg): FGExportRow => ({
        slug: fg.slug,
        code: fg.code,
        name: fg.name,
        category: fg.category?.name ?? "",
        gender: fg.gender,
        size: fg.size?.size ?? "",
        uom: fg.unit?.name ?? "",
        distribution: fg.forecast_param?.distribution_percentage?.toNumber() ?? 0,
        safety: fg.forecast_param?.safety_percentage?.toNumber() ?? 0,
        zValue: fg.forecast_param?.z_value?.toNumber() ?? "",
        leadTime: fg.forecast_param?.lead_time ?? "",
        status: fg.status,
        updatedBy: fg.updated_by ?? "",
    }));
```
to:
```ts
    const rows = (items as FGWithRelations[]).map((fg): FGExportRow => ({
        slug: fg.slug,
        code: fg.code,
        name: fg.name,
        category: fg.category?.name ?? "",
        gender: fg.gender,
        size: fg.size?.size ?? "",
        uom: fg.unit?.name ?? "",
        distribution: fg.forecast_param?.distribution_percentage?.toNumber() ?? 0,
        safety: fg.forecast_param?.safety_percentage?.toNumber() ?? 0,
        others: fg.is_others ? "TRUE" : "FALSE",
        zValue: fg.forecast_param?.z_value?.toNumber() ?? "",
        leadTime: fg.forecast_param?.lead_time ?? "",
        status: fg.status,
        updatedBy: fg.updated_by ?? "",
    }));
```

- [ ] **Step 9: Typecheck**

```bash
cd apps/api && bun run typecheck
```
Expected: PASS.

- [ ] **Step 10: Commit**

```bash
git add apps/api/src/modules/application/inventory/fg/sheet/sheet.utils.ts apps/api/src/modules/application/inventory/fg/import apps/api/src/modules/application/inventory/fg/fg.service.ts
git commit -m "feat(api): wire FG is_others through sheet sync + import/export pipeline"
```

---

### Task 12: Backend test cleanup — FG import/sheet coverage

**Files:**
- Modify: `apps/api/src/test/inventory/fg/fg.service.test.ts` (export row assertions, if present)
- Check: any BE-side FG import test coverage

- [ ] **Step 1: Search for existing BE FG import test coverage**

```bash
find apps/api/src/test/inventory/fg -iname "*import*"
```
If no BE-side import test file exists for FG (unlike RM, which has `apps/api/src/test/inventory/rm/import/import.service.test.ts` and `import.worker.test.ts`), this is pre-existing untested surface — do not add new test infrastructure beyond what's needed to verify Task 11's changes; instead:

- [ ] **Step 2: Verify the sheet/export column via existing `fg.service.test.ts` coverage**

Grep for existing export-row test coverage:
```bash
grep -n "resolveFGExportRows\|exportRows\|exportCsv" apps/api/src/test/inventory/fg/fg.service.test.ts
```
If tests exist for the export row shape, add an assertion that `others` reflects `is_others` for a fixture row (follow the file's existing pattern for asserting other export columns like `distribution`/`safety`). If no such coverage exists, skip — this task then has no code changes and exists only to confirm (via Step 1/2's greps) that Task 11 introduced no regressions needing new test scaffolding.

- [ ] **Step 3: Run the full FG backend test suite**

```bash
cd apps/api && bun test src/test/inventory/fg
```
Expected: PASS.

- [ ] **Step 4: Commit (only if Step 2 added an assertion)**

```bash
git add apps/api/src/test/inventory/fg/fg.service.test.ts
git commit -m "test(api): cover FG is_others in export row mapping"
```
If Step 2 made no changes, skip this commit — nothing to commit.

---

### Task 13: Frontend — FG service + hook wiring (TDD)

**Files:**
- Modify: `apps/web/src/features/inventory/fg/fg.service.ts`
- Modify: `apps/web/src/features/inventory/fg/use.fg.ts`
- Modify: `apps/web/src/test/inventory/fg/fg.service.test.ts`

- [ ] **Step 1: Add a failing service test**

Read `apps/web/src/test/inventory/fg/fg.service.test.ts` first for its existing mock/fetch-assertion pattern (mirrors how RM's FE service tests assert on `apiFetch` call args), then add a test asserting `fgService.bulkForecast({ slugs, is_others })` calls `PATCH ${BASE}/forecast-eligibility` with the right body — same shape as whatever RM-equivalent test exists for `rmService.bulkForecast`, if one does (check `apps/web/src/test/inventory/rm/rm.service.test.ts` for the pattern to mirror; if RM's FE service has no dedicated test for `bulkForecast`, follow this file's general `apiFetch`-call-assertion style instead).

- [ ] **Step 2: Run to verify it fails**

```bash
cd apps/web && bunx vitest run src/test/inventory/fg/fg.service.test.ts
```
Expected: FAIL (`fgService.bulkForecast` is not a function).

- [ ] **Step 3: Add `is_others` to `toParams` and add `bulkForecast`**

Change:
```ts
const toParams = (q: QueryFGDTO = {}): QueryParams => ({
    category_id: q.category_id,
    size_id: q.size_id,
    unit_id: q.unit_id,
    gender: q.gender,
    status: q.status,
    trash: q.trash ? true : undefined,
    search: q.search,
    sortBy: q.sortBy,
    sortOrder: q.sortOrder,
    page: q.page,
    take: q.take,
    visibleColumns: q.visibleColumns,
});
```
to:
```ts
const toParams = (q: QueryFGDTO = {}): QueryParams => ({
    category_id: q.category_id,
    size_id: q.size_id,
    unit_id: q.unit_id,
    gender: q.gender,
    status: q.status,
    is_others: q.is_others,
    trash: q.trash ? true : undefined,
    search: q.search,
    sortBy: q.sortBy,
    sortOrder: q.sortOrder,
    page: q.page,
    take: q.take,
    visibleColumns: q.visibleColumns,
});
```

Add near the other write exports (after `changeStatus`):
```ts
// ─── BULK ──────────────────────────────────────────────────────────
export const bulkForecast = (body: RequestFGBulkForecastDTO): Promise<{ affected: number }> =>
    apiFetch(`${BASE}/forecast-eligibility`, { method: "PATCH", json: body });
```

Add `RequestFGBulkForecastDTO` to the imports at the top of the file:
```ts
import type { RequestFGDTO, ResponseFGDTO, QueryFGDTO } from "./fg.schema";
```
becomes:
```ts
import type { RequestFGDTO, ResponseFGDTO, QueryFGDTO } from "./fg.schema";
import type { RequestFGBulkForecastDTO } from "@erp/shared/inventory/fg/fg.schema";
```

- [ ] **Step 4: Run to verify it passes**

```bash
cd apps/web && bunx vitest run src/test/inventory/fg/fg.service.test.ts
```
Expected: PASS.

- [ ] **Step 5: Add `bulkForecast` to `useActionInventoryFG`**

In `use.fg.ts`, add the import:
```ts
import type {
    RequestFGDTO,
    ResponseFGDTO,
    QueryFGDTO,
} from "./fg.schema";
import type { ResponseFGExportRowsDTO } from "@erp/shared/inventory/fg/fg.schema";
```
becomes:
```ts
import type {
    RequestFGDTO,
    ResponseFGDTO,
    QueryFGDTO,
} from "./fg.schema";
import type { ResponseFGExportRowsDTO, RequestFGBulkForecastDTO } from "@erp/shared/inventory/fg/fg.schema";
```

Add the mutation inside `useActionInventoryFG()`, after `printAll`:
```ts
    const bulkForecast = useMutation<
        { affected: number },
        ApiClientError,
        RequestFGBulkForecastDTO
    >({
        mutationKey: ["inventory.fg", "forecast-eligibility"],
        mutationFn: (body) => fgService.bulkForecast(body),
        onSuccess: (data) => {
            setNotif({
                title: "Ubah Status Others",
                message: `${data.affected} produk diperbarui`,
            });
            invalidate();
        },
        onError: (err) => {
            setError({ message: err.message || "Gagal mengubah status others" });
        },
    });
```

Change the function's return statement:
```ts
    return {
        changeStatus,
        remove,
        restore,
        clean,
        exportCsv,
        printAll,
    };
```
to:
```ts
    return {
        changeStatus,
        remove,
        restore,
        clean,
        exportCsv,
        printAll,
        bulkForecast,
    };
```

- [ ] **Step 6: Typecheck**

```bash
cd apps/web && bun run typecheck
```
Expected: PASS.

- [ ] **Step 7: Commit**

```bash
git add apps/web/src/features/inventory/fg/fg.service.ts apps/web/src/features/inventory/fg/use.fg.ts apps/web/src/test/inventory/fg/fg.service.test.ts
git commit -m "feat(web): add FG bulkForecast mutation for is_others toggle"
```

---

### Task 14: Frontend — FG create/edit form checkbox

**Files:**
- Modify: `apps/web/src/features/inventory/fg/components/form/create.tsx`
- Modify: `apps/web/src/features/inventory/fg/components/form/edit.tsx`

- [ ] **Step 1: `create.tsx` — import `Checkbox`**

Add to the imports:
```tsx
import { EnhancedCreatableCombobox } from "@/components/ui/form/createable.combobox";
```
becomes:
```tsx
import { EnhancedCreatableCombobox } from "@/components/ui/form/createable.combobox";
import { Checkbox } from "@/components/ui/checkbox";
```

- [ ] **Step 2: `create.tsx` — default value**

Change:
```ts
    const form = useForm({
        resolver: zodResolver(RequestFGSchema),
        defaultValues: {
            code: "",
            name: "",
            gender: "UNISEX",
            status: "ACTIVE",
            category: "",
            unit: "",
            description: "",
            z_value: 1.65,
            lead_time: 30,
            distribution_percentage: 0,
            safety_percentage: 0,
        },
    });
```
to:
```ts
    const form = useForm({
        resolver: zodResolver(RequestFGSchema),
        defaultValues: {
            code: "",
            name: "",
            gender: "UNISEX",
            status: "ACTIVE",
            category: "",
            unit: "",
            description: "",
            is_others: false,
            z_value: 1.65,
            lead_time: 30,
            distribution_percentage: 0,
            safety_percentage: 0,
        },
    });
```

- [ ] **Step 3: `create.tsx` — checkbox in JSX**

Add right after the `TextareaForm` (description) block, before the closing `</div>` of the left column, and before the `<Can perm={PERMISSIONS.inventory.fgWrite}>` planning-fields block:
```tsx
                    <TextareaForm
                        control={form.control}
                        name="description"
                        label="DESKRIPSI"
                        placeholder="Keterangan tambahan..."
                        error={form.formState.errors.description}
                        className="h-[96px]"
                    />
                    <div className="flex items-center gap-2">
                        <Checkbox id="fg-create-others" checked={form.watch("is_others")} onCheckedChange={(v) => form.setValue("is_others", v === true)} />
                        <label htmlFor="fg-create-others" className="text-xs font-bold text-muted-foreground cursor-pointer">Others</label>
                    </div>
                </div>
```
(this replaces the existing `TextareaForm` block plus its closing `</div>` — the `TextareaForm` itself is unchanged, only the checkbox + relocated `</div>` are added after it)

- [ ] **Step 4: `edit.tsx` — same three changes**

Repeat Steps 1-3 for `edit.tsx`: add the `Checkbox` import, add `is_others: false` to `defaultValues`, add the same checkbox block (with `id="fg-edit-others"`) after the `TextareaForm`.

Additionally, in `edit.tsx`'s `useEffect` that calls `form.reset()` when `fg` loads, change:
```ts
            form.reset({
                code: fg.code,
                name: fg.name,
                gender: fg.gender,
                status: fg.status,
                size: fg.size ?? undefined,
                category: fg.category,
                unit: fg.unit,
                description: fg.description ?? "",
                z_value: fg.forecast_param?.z_value ?? 1.65,
                lead_time: fg.forecast_param?.lead_time ?? 30,
                distribution_percentage: fg.forecast_param?.distribution_percentage ?? 0,
                safety_percentage: fg.forecast_param?.safety_percentage ?? 0,
            });
```
to:
```ts
            form.reset({
                code: fg.code,
                name: fg.name,
                gender: fg.gender,
                status: fg.status,
                size: fg.size ?? undefined,
                category: fg.category,
                unit: fg.unit,
                description: fg.description ?? "",
                is_others: fg.is_others ?? false,
                z_value: fg.forecast_param?.z_value ?? 1.65,
                lead_time: fg.forecast_param?.lead_time ?? 30,
                distribution_percentage: fg.forecast_param?.distribution_percentage ?? 0,
                safety_percentage: fg.forecast_param?.safety_percentage ?? 0,
            });
```

- [ ] **Step 5: Typecheck**

```bash
cd apps/web && bun run typecheck
```
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add apps/web/src/features/inventory/fg/components/form/create.tsx apps/web/src/features/inventory/fg/components/form/edit.tsx
git commit -m "feat(web): add Others checkbox to FG create/edit forms"
```

---

### Task 15: Frontend — FG table column + bulk-action buttons

**Files:**
- Modify: `apps/web/src/features/inventory/fg/components/table/columns.tsx`
- Modify: `apps/web/src/features/inventory/fg/components/index.tsx`

- [ ] **Step 1: `columns.tsx` — add the `is_others` column**

Add a new column definition right after the `gender` column and before the `...(canViewForecast ? forecastColumns : [])` spread (so it's always visible, matching RM's ungated behavior per the spec's default resolution):
```tsx
    {
        id: "gender",
        accessorKey: "gender",
        header: () => (
            <span className="text-[9px] font-black uppercase">GENDER</span>
        ),
        cell: ({ row }) => (
            <StatusPill
                className={cn(
                    row.original.gender === "MEN" && "bg-info/10 text-info border-info/25",
                    row.original.gender === "WOMEN" && "bg-destructive/10 text-destructive border-destructive/25",
                    row.original.gender === "UNISEX" && "bg-muted text-foreground border-border"
                )}
            >
                {row.original.gender}
            </StatusPill>
        ),
    },
    ...(canViewForecast ? forecastColumns : []),
```
to:
```tsx
    {
        id: "gender",
        accessorKey: "gender",
        header: () => (
            <span className="text-[9px] font-black uppercase">GENDER</span>
        ),
        cell: ({ row }) => (
            <StatusPill
                className={cn(
                    row.original.gender === "MEN" && "bg-info/10 text-info border-info/25",
                    row.original.gender === "WOMEN" && "bg-destructive/10 text-destructive border-destructive/25",
                    row.original.gender === "UNISEX" && "bg-muted text-foreground border-border"
                )}
            >
                {row.original.gender}
            </StatusPill>
        ),
    },
    {
        id: "is_others",
        header: () => <span className="text-[9px] font-black uppercase">OTHERS</span>,
        cell: ({ row }) =>
            row.original.is_others ? (
                <span className="rounded-full px-2 py-0.5 text-[9px] font-black border uppercase tracking-widest bg-success/10 text-success border-success/25">
                    AKTIF
                </span>
            ) : (
                <span className="rounded-full px-2 py-0.5 text-[9px] font-black border uppercase tracking-widest bg-muted text-muted-foreground border-border">
                    NONAKTIF
                </span>
            ),
    },
    ...(canViewForecast ? forecastColumns : []),
```

- [ ] **Step 2: `index.tsx` — destructure `bulkForecast` from the action hook**

Change:
```ts
    const { changeStatus, remove, restore, clean, exportCsv, printAll } = useActionInventoryFG();
```
to:
```ts
    const { changeStatus, remove, restore, clean, exportCsv, printAll, bulkForecast } = useActionInventoryFG();
```

- [ ] **Step 3: `index.tsx` — add the bulk-action buttons**

In the `hasSelected` action bar, change:
```tsx
                                <div className="flex items-center gap-2">
                                    <Button
                                        variant="ghost"
                                        size="sm"
                                        className="h-8 text-xs font-bold text-info hover:bg-info/10"
                                        onClick={() => {
                                            const selectedRows = data.filter((r) =>
                                                selectedSlugs.includes(r.slug),
                                            );
                                            const { columns, rows } = rowsFromResponseFG(selectedRows);
                                            const ok = printFGList(
                                                columns,
                                                rows,
                                                `Daftar Finished Goods (${selectedRows.length} item)`,
                                            );
                                            if (!ok) {
                                                setError({
                                                    message:
                                                        "Popup print diblokir browser. Izinkan popup untuk situs ini.",
                                                });
                                            }
                                        }}
                                    >
                                        <Printer className="h-3.5 w-3.5 mr-1.5" /> Print PDF
                                    </Button>
                                </div>
```
to:
```tsx
                                <div className="flex items-center gap-2">
                                    <Button
                                        variant="ghost"
                                        size="sm"
                                        className="h-8 text-xs font-bold text-success hover:bg-success/10"
                                        disabled={bulkForecast.isPending}
                                        onClick={() => bulkForecast.mutate({ slugs: selectedSlugs, is_others: true })}
                                    >
                                        <ToggleLeft className="h-3.5 w-3.5 mr-1.5" />
                                        {bulkForecast.isPending ? "Memproses..." : "Tandai Others"}
                                    </Button>
                                    <Button
                                        variant="ghost"
                                        size="sm"
                                        className="h-8 text-xs font-bold text-foreground hover:bg-muted"
                                        disabled={bulkForecast.isPending}
                                        onClick={() => bulkForecast.mutate({ slugs: selectedSlugs, is_others: false })}
                                    >
                                        <ToggleLeft className="h-3.5 w-3.5 mr-1.5" />
                                        {bulkForecast.isPending ? "Memproses..." : "Batal Others"}
                                    </Button>
                                    <div className="h-4 w-px bg-primary/20" />
                                    <Button
                                        variant="ghost"
                                        size="sm"
                                        className="h-8 text-xs font-bold text-info hover:bg-info/10"
                                        onClick={() => {
                                            const selectedRows = data.filter((r) =>
                                                selectedSlugs.includes(r.slug),
                                            );
                                            const { columns, rows } = rowsFromResponseFG(selectedRows);
                                            const ok = printFGList(
                                                columns,
                                                rows,
                                                `Daftar Finished Goods (${selectedRows.length} item)`,
                                            );
                                            if (!ok) {
                                                setError({
                                                    message:
                                                        "Popup print diblokir browser. Izinkan popup untuk situs ini.",
                                                });
                                            }
                                        }}
                                    >
                                        <Printer className="h-3.5 w-3.5 mr-1.5" /> Print PDF
                                    </Button>
                                </div>
```

- [ ] **Step 4: `index.tsx` — import `ToggleLeft`**

Change:
```tsx
import {
    Plus,
    Upload,
    Search,
    Trash2,
    X,
    Printer,
    RefreshCw,
    FileSpreadsheet,
} from "lucide-react";
```
to:
```tsx
import {
    Plus,
    Upload,
    Search,
    Trash2,
    X,
    Printer,
    RefreshCw,
    FileSpreadsheet,
    ToggleLeft,
} from "lucide-react";
```

- [ ] **Step 5: Typecheck**

```bash
cd apps/web && bun run typecheck
```
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add apps/web/src/features/inventory/fg/components/table/columns.tsx apps/web/src/features/inventory/fg/components/index.tsx
git commit -m "feat(web): add is_others column + bulk-action buttons to FG list"
```

---

### Task 16: Frontend test cleanup — FG master data

**Files:**
- Modify: `apps/web/src/test/inventory/fg/fg.schema.test.ts` (verify, may need no change)
- Check: `apps/web/src/test/inventory/fg/fg-form-permissions.test.tsx` for form-field assumptions affected by the new checkbox

- [ ] **Step 1: Run the full FG frontend test suite**

```bash
cd apps/web && bunx vitest run src/test/inventory/fg
```
Expected: some failures possible if `fg-form-permissions.test.tsx` (or similar) asserts an exact set of visible form fields/checkboxes that the new "Others" checkbox now changes the count/shape of.

- [ ] **Step 2: Fix any reported failures**

For each failure, read the specific assertion, and either (a) update it to account for the new field if it enumerates form fields, or (b) leave it unchanged if it's unrelated. Do not guess — read the actual failure output before editing.

- [ ] **Step 3: Re-run until green**

```bash
cd apps/web && bunx vitest run src/test/inventory/fg
```
Expected: PASS.

- [ ] **Step 4: Commit (only if Step 2 made changes)**

```bash
git add apps/web/src/test/inventory/fg
git commit -m "test(web): update FG tests for is_others field"
```

---

### Task 17: Full verification

**Files:** none (verification only)

- [ ] **Step 1: Repo-wide grep — confirm `ForecastGroup.is_others` fully gone**

```bash
grep -rn "ForecastGroup" -A2 apps/api/prisma/schema.prisma | grep -A2 "model ForecastGroup"
grep -rln "is_others" apps/api/src/modules/application/forecast/settings apps/web/src/features/forecast/settings
```
Expected: schema.prisma's `ForecastGroup` block has no `is_others` field; the second grep returns no files (or only files confirmed clean by earlier tasks — re-verify none slipped through).

- [ ] **Step 2: Repo-wide grep — confirm `FinishGood.is_others` is wired everywhere expected**

```bash
grep -rln "is_others" apps/api/src/modules/application/inventory/fg apps/web/src/features/inventory/fg packages/shared/src/inventory/fg
```
Expected: `fg.schema.ts` (BE+FE+shared), `fg.service.ts` (BE+FE), `fg.controller.ts`, `fg.route.ts`, `sheet.utils.ts`, `import.schema.ts`, `import.service.ts`, `bulk.upsert.ts`, `import.worker.ts`, `use.fg.ts`, `create.tsx`, `edit.tsx`, `columns.tsx`, `index.tsx`.

- [ ] **Step 3: Backend gate**

```bash
cd apps/api && bun run gate
```
Expected: PASS.

- [ ] **Step 4: Frontend gate**

```bash
cd apps/web && bun run gate
```
Expected: PASS.

- [ ] **Step 5: Shared package gate**

```bash
cd packages/shared && bun run gate
```
Expected: PASS.

- [ ] **Step 6: Backend full test suite**

```bash
cd apps/api && bun run test
```
Expected: PASS — definitive check that the migration + every service/route change work together against the real test DB.

- [ ] **Step 7: Manual smoke**

Start the dev stack and confirm:
- Forecast Settings → FG Grouping tab: group create/edit no longer shows an "Others" toggle; existing groups load and save fine without it; bootstrap preview no longer shows per-candidate Others switches; history entries for GROUP/BOOTSTRAP snapshots no longer show a "Tipe" row.
- Inventory → Finished Goods: create/edit form shows an "Others" checkbox; table shows an OTHERS column (AKTIF/NONAKTIF); selecting rows shows "Tandai Others"/"Batal Others" bulk actions that work; CSV export includes an OTHERS column; CSV import with an OTHERS column sets the field correctly; Google Sheet sync includes the OTHERS column.
- Forecast FG (read + run) is unaffected — still shows/processes FG based on existing eligibility, `is_others` has no effect on it.

- [ ] **Step 8: Commit (only if Step 7 surfaced fixup edits)**

If manual smoke testing required fixes, commit them with a `fix(forecast):` or `fix(fg):` message. Otherwise skip — Task 16's commit (or Task 15's, if Task 16 had nothing to commit) is the last one.

---

## Self-Review Notes

- **Spec coverage:** Part A decisions 1-2 → Tasks 1-8 (schema/service/engines/FE/tests, data reset via plain column drop). Part B decisions 3-5 → Tasks 1, 9-16 (new field, full RM-parity wiring, no Forecast FG gating — Task 17 Step 7 explicitly verifies the non-gating behavior).
- **Non-goals honored:** no task touches `ForecastRole`/mirror/distribution/`resolveRole`/`isOthersCategorySlug`'s role-suggestion use; no FG grouping model introduced for Part B; no Forecast-FG-read/run changes anywhere in this plan.
- **Type consistency:** `is_others` used identically as the field name across every layer for both parts (DB column → Prisma field → Zod schema → service param → controller body → FE query/form field), matching the naming already established by the shipped RM change. The one internal param rename (`isOthers` inside `setForecastEligibility`, Task 10) mirrors RM's `setForecastEligibility(slugs, isOthers, actorEmail)` exactly and doesn't leak into any external contract.
- **Large test files:** Tasks 5, 8, 12, 16 use a typecheck/grep/test-run-driven fix loop instead of blind full-file transcription for the four largest settings test files (up to 1248 lines) — flagged explicitly in Global Constraints so the executor understands why these four tasks read differently from the rest of the plan.
