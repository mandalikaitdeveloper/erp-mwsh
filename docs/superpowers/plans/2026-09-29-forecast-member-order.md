# Forecast FG Member Order Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use `subagent-driven-development` or `executing-plans` to implement this plan task-by-task, after explicit mode and executor selection. Steps use checkboxes for tracking.

**Goal:** Display main perfume products, Vial 2ML, Atomizer, 15ML, other products, and Display/Tester in that order within sales-ranked Forecast groups.

**Architecture:** Replace role-based SQL display priority with category/size priority in the existing reader. Join master data before ID pagination, preserve group sales and ungrouped ordering, and hydrate in SQL ID order. No database or shared wire contract changes.

**Tech Stack:** Bun, Hono, Prisma 7, PostgreSQL, existing Redis-backed test environment.

---

## Execution Context

- Execution mode: `FULL EXECUTION` (user selected `1` on 2026-09-29)
- Executor: `Inline execution in this session` (user requested current branch/no worktree on 2026-09-29)
- Worktree: Not used; user explicitly requested execution in this branch.
- Working directory: `/Users/mandalika/Documents/ERP-FLAMBOYAN`
- Branch: `feature/forecast-member-order`; base/PR target: `main`.
- Base and unchanged contract reference: `8ba2d6d6a258891b06aeed474a9c740fa1f5f8dc`.
- Approved spec: `docs/superpowers/specs/2026-09-29-forecast-member-order-design.md`.
- Controller owns task/evidence updates and approval checkpoints.
- Preserve unrelated local edits, including `apps/web/src/features/inventory/fg/fg.schema.ts`; do not stage them.

## File ownership and dependencies

| Task | Owner | Files | Depends on |
| --- | --- | --- | --- |
| 1 | Selected executor | Existing models/contract inspected; plan evidence only | Plan approval and explicit mode |
| 2 | Backend executor | `apps/api/src/test/forecast/forecast.service.test.ts`, `apps/api/src/modules/application/forecast/internal/forecast.read.shared.ts` | 1 |
| 3 | Backend executor | `apps/api/src/test/forecast/forecast.routes.test.ts` | 2 |
| 4 | Reviewer/controller | `docs/superpowers/reviews/2026-09-29-forecast-member-order-security-evidence.md`, this plan | 3 |
| 5 | Reviewer/controller | This plan and submitted change range | 4 and security checkpoint approval |

No frontend consumer implementation track is needed. Database and shared-contract no-change gates still precede backend implementation. Tasks 2/3 serialize to observe RED before GREEN and avoid simultaneous test resets.

## Global Constraints and SOP Compliance

- Follow the approved spec's complete SOP table: R001/R008 typed SQL and DTOs, D1 service-only DB access, L1-L3/N1-N2/B1/C1-C2/S1 existing layer structure, R005/CS1 canonical shared contract, R009 no coercion, safe parameterized SQL and indexed master-data joins.
- R002/R003/R007 mutation/audit rules, R004/R006/controller-status changes, import/export/queue skills: N/A, because this is read-only ordering without those layer changes.
- Load `using-superpowers`, `feature-context-load`, and `backend-dev-flow` before implementation; load full layer skills and required references before each task.
- Read `.agents/prompt-execution.md` and resolve `using-git-worktrees` before implementation. Do not silently relocate the working directory or copy secrets/test environments.
- Tests use real existing `apps/api/.env.test` PG/Redis, with prefix-scoped fixtures. Never override DB/Redis variables, mock Prisma, create a new database, or run the migration suite for this no-migration change.
- Apply `docs/conventions/testing-policy.md` before generic TDD. Record actual failures (not connection errors) before production edits.
- Ordering happens in all three SQL ID-page branches before LIMIT/OFFSET. No frontend page-local sorting or fetching all rows into memory.
- Group score remains total eligible member issuance across all channels for the selected preceding month; search/status do not alter the score. No Atomizer-only score, new filters, rank field, or role reassignment.
- Size precedes perfume-family preference: 120ML EXT before 110ML PERFUME, but 120ML PERFUME before 120ML EXT.
- Unknown/missing master data remains visible; Display/Tester classification takes precedence over family/size. Ungrouped members retain requested row sorting, not new category priority.
- FULL mode still pauses after security review and backend quality review; STEP-BY-STEP also pauses before each layer. Reviews do not grant themselves permission to apply fixes.
- Keep hooks enabled. Finalize/push/PR only with current authorization and fresh verification; preserve all user edits.

### TASK 1: Establish baseline and no-change prerequisite gates

**REQUIRED SKILL:** `feature-context-load`, `backend-dev-flow`, `backend-database`, `backend-schema-dto`, `frontend-schema-dto`, `backend-type-safety`, `backend-testing`, `using-git-worktrees`

**Verification:** Forecast service/routes baseline and shared Forecast contract suite pass; model/index and Query/Response contract inspection show no database/shared-contract change is needed.

**Files:** Inspect `apps/api/prisma/schema.prisma`, `packages/shared/src/forecast/forecast.schema.ts`, the Forecast reader/service/routes, and `docs/conventions/reference-features.md` / `gotchas.md`. Record evidence in this plan; no production edits.

- [x] Read AGENTS/workflow/product context, approved spec, execution prompt, and applicable full skills. Mode is FULL EXECUTION, executor inline, and user explicitly requested no worktree.
- [x] Load Forecast context. `docs/conventions/reference-features.md`, `docs/conventions/gotchas.md`, and `apps/api/docs/application/forecast/README.md` are absent. Per feature-context-load fallback, nearest structural neighbor is `forecast/rm/internal/rm-forecast.read.shared.ts` with its service and tests; inspected it for the shared reader shape. No unrelated docs were created.
- [x] Confirmed `FinishGood.category_id` / `size_id` and their relations, `FinishGoodCategory.id`, `FinishGoodSize.id`, `FinishGoodForecastParam.forecast_group_id`, `ForecastGroup.id`, `FGIssuance` period indexes, and category/size FK indexes. No new schema field/index is required; no migration or Prisma generation is needed.
- [x] Verified canonical Forecast Query/Response schema and BE re-export remain sufficient: code/need_produce, ASC/DESC, category/size response fields already exist. Contract commit reference is base `8ba2d6d6a258891b06aeed474a9c740fa1f5f8dc`; no shared edit/empty commit required.
- [x] From `apps/api`, baseline command `bun test --serial src/test/forecast/forecast.service.test.ts src/test/forecast/forecast.routes.test.ts` first failed under sandbox localhost isolation (0 pass, 104 connection failures). Re-ran the identical command with approved localhost access via the existing `.env.test`: 161 pass, 0 fail across 2 files.
- [x] From `packages/shared`, `bun test src/forecast/` → 110 pass, 0 fail across 4 files; `bun run check` → conventions 0 errors/0 warnings and TypeScript exit 0.

### TASK 2: Service TDD for member hierarchy and SQL ordering

**REQUIRED SKILL:** `backend-service`, `backend-type-safety`, `backend-testing`, `test-driven-development`

**Verification:** `bun test --serial src/test/forecast/forecast.service.test.ts`, `bun run typecheck`, and `bun run check` from `apps/api`; all member-order, group-sales, role-calculation, eligibility and bounded-query tests pass.

**Files:** Modify the existing Forecast service test and internal reader only. Reuse `createFg`, `createGroupSalesFixtures`, `createCountingDatabase`, existing actor/prefix constants, and cleanup hooks.

- [x] Added a scoped fixture helper with unique category slugs and existing/upserted dimension sizes. Cleanup deletes only FGs, categories with the fixture slug prefix, and the existing group/issuance fixtures.

```ts
async function createMemberOrderFixtures() {
    const group = await prisma.forecastGroup.create({
        data: { name: "Member order", name_key: "TEST-GROUP-MEMBER-ORDER" },
    });
    const specs = [
        { key: "Z-P120", category: "PERFUME INTENSE", size: 120, role: "INDEPENDENT" },
        { key: "Y-E120", category: "EXT", size: 120, role: "INDEPENDENT" },
        { key: "X-P110", category: "Parfum", size: 110, role: "INDEPENDENT" },
        { key: "W-E110", category: "EXT", size: 110, role: "INDEPENDENT" },
        { key: "V-P-UNKNOWN-SIZE", category: "PERFUME INTENSE", size: null, role: "INDEPENDENT" },
        { key: "V-V2E", category: "perfume intense", size: 2, role: "INDEPENDENT" },
        { key: "U-V2P", category: "ext", size: 2, role: "INDEPENDENT" },
        { key: "T-ATOM", category: "Atomizer", size: 10, role: "FULL_ATOM" },
        { key: "S-15", category: "Glass Woman", size: 15, role: "INDEPENDENT" },
        { key: "R-OTHER", category: "Unclassified", size: 10, role: null },
        { key: "Q-MISSING", category: null, size: null, role: null },
        { key: "B-DISPLAY", category: "Display Parfum", size: 120, role: "ANCHOR" },
        { key: "A-TESTER", category: "Tester EXT", size: 15, role: "MIRROR" },
    ] as const;
    const rows = [];
    for (const [index, spec] of specs.entries()) {
        const fg = await createFg(`MEMBER-${spec.key}`);
        const category = spec.category === null ? null :
            await prisma.finishGoodCategory.create({ data: {
                slug: `fc-svc-member-order-${index}`, name: spec.category,
            } });
        const size = spec.size === null ? null :
            await prisma.finishGoodSize.upsert({
                where: { size: spec.size }, create: { size: spec.size }, update: {},
            });
        await prisma.finishGood.update({ where: { id: fg.id }, data: {
            category_id: category?.id ?? null, size_id: size?.id ?? null,
        } });
        await prisma.finishGoodForecastParam.update({ where: { fg_id: fg.id }, data: {
            forecast_group_id: group.id, forecast_role: spec.role,
        } });
        await prisma.forecast.create({ data: {
            fg_id: fg.id, month: 1, year: 2026, status: "DRAFT",
            base_forecast: 100, final_forecast: 100, need_produce: index + 1,
            forecast_for: new Date("2026-01-01T00:00:00.000Z"),
            generated_in: new Date("2025-12-01T00:00:00.000Z"),
        } });
        rows.push(fg);
    }
    return rows;
}
```

- [x] Added the matrix and pagination checks inside the list suite. Each known product occupies a distinct bucket/size/family partition; mismatched V2 E/P suffixes prove category authority.

```ts
for (const sortBy of ["code", "need_produce"] as const) {
    for (const sortOrder of ["asc", "desc"] as const) {
        for (const status of [undefined, "DRAFT"] as const) {
            test(`member hierarchy ${sortBy}/${sortOrder}/${status ?? "all"}`, async () => {
                const rows = await createMemberOrderFixtures();
                const query = {
                    search: `${FG_PREFIX}MEMBER-`, start_month: 1, start_year: 2026,
                    horizon: 1, take: 25, sortBy, sortOrder, status,
                };
                const expected = rows.map((fg) => fg.code);
                const full = await get(query);
                expect(full.items.map((item) => item.fg_code)).toEqual(expected);
                expect(full.total).toBe(rows.length);
                const pages = [];
                for (let page = 1; page <= Math.ceil(rows.length / 3); page++) {
                    pages.push(await get({ ...query, take: 3, page }));
                }
                const codes = pages.flatMap((page) => page.items.map((item) => item.fg_code));
                expect(codes).toEqual(expected);
                expect(new Set(codes).size).toBe(rows.length);
                expect(full.items.at(-1)?.forecast_group?.role).toBe("MIRROR");
                const filtered = await get({ ...query, search: `${FG_PREFIX}MEMBER-V-V2E` });
                expect(filtered.total).toBe(1);
                expect(filtered.items[0]?.fg_code).toBe(rows[5]?.code);
            });
        }
    }
}
```

- [x] Updated the prior role-order expectation: all-null category/size members sort by code within the group, then beta group, then ungrouped; role metadata is still returned unchanged.
- [x] Updated the group-sales sort matrix expectation. Category-less siblings obey code DESC for `sortBy=code`; equal `need_produce` ties remain code ASC. Group ranking/status assertions stay unchanged.

```ts
const expected = status
    ? [b.code, a.code, ungrouped.code]
    : sortBy === "code" && sortOrder === "desc"
        ? [sibling.code, b.code, a.code, ungrouped.code]
        : [b.code, sibling.code, a.code, ungrouped.code];
expect(result.items.map((item) => item.fg_code)).toEqual(expected);
```
- [x] Added the tie/ungrouped test proving requested row sort remains effective in equal product partitions and category does not reorder ungrouped FGs.

```ts
test("member ordering retains row sort ties and ungrouped sorting", async () => {
    const { b, sibling, a, ungrouped } = await createGroupSalesFixtures();
    const another = await createFg("GROUP-SALES-Z-UNGROUPED");
    const category = await prisma.finishGoodCategory.create({ data: {
        slug: "fc-svc-member-order-ungrouped", name: "PERFUME INTENSE",
    } });
    await prisma.finishGood.update({ where: { id: another.id }, data: { category_id: category.id } });
    for (const sortOrder of ["asc", "desc"] as const) {
        const result = await get({ ...groupSalesQuery, take: 25, sortBy: "code", sortOrder });
        expect(result.items.map((item) => item.fg_code)).toEqual(sortOrder === "asc"
            ? [b.code, sibling.code, a.code, ungrouped.code, another.code]
            : [sibling.code, b.code, a.code, another.code, ungrouped.code]);
    }
});
```

- [x] Ran focused RED before editing the reader: 18 tests, 11 expected order failures and 7 passes. Failures showed previous role/code order, including Display/Tester preceding the main/Vial products.
- [x] Added the shared category/size LEFT JOIN and used it immediately after the group join in all three ID-page query branches:

```ts
const productMetadataJoin = Prisma.sql`
    LEFT JOIN "finish_good_categories" AS "fg_category"
      ON "fg_category"."id" = "fg"."category_id"
    LEFT JOIN "finish_good_sizes" AS "fg_size"
      ON "fg_size"."id" = "fg"."size_id"
`;
```

- [x] Replaced the role CASE in `groupedOrder()` with fixed category/size priorities; kept group sales and requested sort/code/ID terms. CASE guards leave ungrouped row ordering intact. Family classification reads category names, not SKU suffixes.

```ts
        CASE
            WHEN "fg_group"."id" IS NULL THEN 0
            WHEN "fg_category"."name" ~* '(display|tester)' THEN 6
            WHEN "fg_category"."name" ~* 'atomizer' THEN 3
            WHEN "fg_category"."name" ~* '^(ext|parfum|perfume)([[:space:]]|$)'
                 AND "fg_size"."size" = 2 THEN 2
            WHEN "fg_size"."size" = 15 THEN 4
            WHEN "fg_category"."name" ~* '^(ext|parfum|perfume)([[:space:]]|$)'
                 AND ("fg_size"."size" IS NULL OR "fg_size"."size" NOT IN (2, 15)) THEN 1
            ELSE 5
        END ASC,
        CASE WHEN "fg_group"."id" IS NOT NULL
             THEN "fg_size"."size" END DESC NULLS LAST,
        CASE
            WHEN "fg_group"."id" IS NULL THEN 0
            WHEN "fg_category"."name" ~* '(parfum|perfume)' THEN 0
            WHEN "fg_category"."name" ~* '(^|[[:space:]])ext([[:space:]]|$)' THEN 1
            ELSE 2
        END ASC,
```

- [x] Focused GREEN: 18/18; full Forecast service suite: 111/111. API typecheck, convention and architecture checks pass (21 architecture tests). The category/size feature adds no per-row DB calls.
- [x] Read-only `EXPLAIN (ANALYZE, BUFFERS)` ran for the need_produce, status-filtered code and ordinary code page-query shapes with 13 scoped fixture rows, in READ ONLY transactions. All returned 13 rows and sorted before LIMIT; observed execution approximately 1.0–1.2 ms, with the existing ForecastGroup PK index used. PostgreSQL chose sequential scans for the tiny test dimension/product tables; this does not establish production-scale cost, but the category/size joins target existing PKs and FinishGood FK columns already have indexes, so no schema/index expansion is indicated. Fixtures were removed by scoped test cleanup; no database was created.
- [x] Committed reader/service-test/plan evidence as `55f4a95 feat(forecast): order grouped products by category and size`; only the three owned files were staged.

### TASK 3: Confirm authenticated route ordering

**REQUIRED SKILL:** `backend-testing`, `backend-type-safety`, `test-driven-development`

**Verification:** `bun test --serial src/test/forecast/forecast.service.test.ts src/test/forecast/forecast.routes.test.ts` from `apps/api`; both Forecast suites pass, including 401/403 assertions and cross-page ordered response IDs.

**Files:** Modify `apps/api/src/test/forecast/forecast.routes.test.ts`; controller/routes production files are N/A because wire/auth behavior is unchanged.

- [x] Added this test inside `forecast route group sales ordering`, with scoped category cleanup and the existing route-group fixture prefix.

```ts
test("returns main perfume before Atomizer and Display across pages", async () => {
    const group = await prisma.forecastGroup.create({ data: {
        name: "Product order", name_key: "TEST-ROUTE-GROUP-SALES-MEMBER-ORDER",
    } });
    const specs = [
        { suffix: "MEMBER-Z-MAIN", category: "PERFUME INTENSE", size: 120, role: "INDEPENDENT" },
        { suffix: "MEMBER-B-ATOM", category: "Atomizer", size: 10, role: "FULL_ATOM" },
        { suffix: "MEMBER-A-DISPLAY", category: "Display Parfum", size: 120, role: "ANCHOR" },
    ] as const;
    const expected = [];
    for (const [index, spec] of specs.entries()) {
        const fg = await seedFgWithHistory(spec.suffix);
        const category = await prisma.finishGoodCategory.create({ data: {
            slug: `fc-route-member-order-${index}`, name: spec.category,
        } });
        const size = await prisma.finishGoodSize.upsert({
            where: { size: spec.size }, create: { size: spec.size }, update: {},
        });
        await prisma.finishGood.update({ where: { id: fg.id }, data: {
            category_id: category.id, size_id: size.id,
        } });
        await prisma.finishGoodForecastParam.update({ where: { fg_id: fg.id }, data: {
            forecast_group_id: group.id, forecast_role: spec.role,
        } });
        expected.push(fg.code);
    }
    const actual = [];
    for (let page = 1; page <= expected.length; page++) {
        const res = await app.request(
            `/api/app/forecast?search=${FG_PREFIX}MEMBER-&start_month=1&start_year=2026&horizon=1&take=1&page=${page}`,
            { headers: auth(readToken) },
        );
        expect(res.status).toBe(200);
        const raw: unknown = await res.json();
        const payload = ForecastListEnvelopeSchema.parse(raw);
        expect(payload.data.total).toBe(expected.length);
        expect(payload.data.items[0]).not.toHaveProperty("group_rank");
        actual.push(payload.data.items[0]?.fg_code);
    }
    expect(actual).toEqual(expected);
});
```

- [x] Demonstrated route RED by temporarily restoring the old role CASE while keeping metadata joins: route returned Display, Atomizer, main instead of main, Atomizer, Display (1 expected failure); restored Task 2 SQL with `apply_patch`.
- [x] Focused route GREEN passed (1/1). Fresh combined service/routes suite passed 171/171 tests, including the 401/403 matrix; `git diff --check` passed.
- [x] Committed route test and plan evidence as `1d6b8fc test(forecast): cover grouped product ordering over HTTP`.

### TASK 4: Security review checkpoint

**REQUIRED SKILL:** `backend-security-review`, `backend-type-safety`

**Verification:** Security-review checklist and evidence report cover the complete production diff, parameterized SQL, static classification expressions, unchanged auth and response contract; findings are resolved and re-reviewed only after approval.

**Files:** Inspect the complete production/test diff; create the security evidence document using that skill's required evidence format/markers.

- [x] Announced and ran `backend-security-review` at the fixed checkpoint.
- [x] Reviewed parameterization, fixed category/size joins and regexes, validated sort directions, list permission/query validation, search handling, null fallback, unchanged response surface, and absence of production migrations or mutations. No security finding requires a fix.
- [x] Recorded the manual review in `docs/superpowers/reviews/2026-09-29-forecast-member-order-security-evidence.md`.
- [x] Presented the PASS result and paused at the fixed checkpoint. User explicitly said `continue` before entering the backend quality-review gate; no security fix was pending.

### TASK 5: Fresh testing, backend quality and whole-branch review

**REQUIRED SKILL:** `backend-testing`, `backend-code-review`, `requesting-code-review`, `verification-before-completion`, `finishing-a-development-branch`

**Verification:** Each listed local command has a fresh exit/result recorded; scoped code review has no unresolved findings; approved-spec checklist and diff check are complete. Unavailable browser or remote CI is explicitly reported.

**Files:** Entire scoped branch diff and plan/evidence. Preserve unrelated frontend edits in all staging/verification decisions.

- [x] From `apps/api`, `bun run test` → 2,260 passed, 0 failed across 169 files using the existing `.env.test`; the sandbox-only localhost connection failure was rerun with approved local-service access. Migration tests were excluded by the normal script and are N/A (not claimed as passed). `bun run gate` → conventions 0 errors/0 warnings, architecture 21 passed/0 failed, typecheck exit 0.
- [x] Root `bun run check:workflow` → 0 errors; `bun run check:parity --strict` → enum/module parity 0 errors/0 warnings; `bun run test:scripts` → 74 passed/0 failed; `bun run typecheck:scripts` → exit 0; `bun run check:security` → PASS (6 changed files, 1 backend security scope). Fresh `bunx turbo run gate --force` → 4 tasks successful, 0 cached; API build/gate, shared gate (314 tests), and web gate (714 UI-logic tests) passed.
- [x] From `apps/web`, `bun run test:ui` → 649 tests passed across 98 files. From `packages/shared`, its gate passed as part of the forced root gate (314 tests). No migration test suite was run because there is no migration.
- [x] No safe existing local browser session was available in this environment; browser/manual visual verification was unavailable and is not claimed. K6 skipped because not requested.
- [x] Announced and ran the mandatory `backend-code-review` gate after backend security and testing. Read the full SOP catalog and applicable architecture, repository, and Prisma/raw-SQL review references; confirmed the security, RBAC, and service/route-test gates. Result: `## Code Review Summary — ✅ No issues found.` Paused for the user's explicit `continue` before the independent whole-branch review.
- [x] Independent whole-branch reviewer covered merge-base `8ba2d6d6a258891b06aeed474a9c740fa1f5f8dc` through HEAD `53e48d3c8c3b069249765133fbc6b34ae896cadc`, excluding user-owned `apps/web/src/features/inventory/fg/fg.schema.ts`. Result: no Critical, Important, or Minor issues; assessment: ready to merge. Recommendation only: consider centralizing product-category classification if the master-data vocabulary expands.
- [x] Re-read and checked the approved spec against implementation/tests: all six buckets, largest-size and PERFUME/EXT precedence, unknown/null fallback, Display/Tester inside grouped members, ungrouped sorting, sales/filter invariance, three SQL branches, requested directions, pagination/totals, no rank/role/migration/production-FE change. Corrected the stale pre-execution workflow note in the spec.
- [x] `git diff --check 8ba2d6d6a258891b06aeed474a9c740fa1f5f8dc..HEAD` and working-tree `git diff --check` → exit 0. Stage only the plan/spec status evidence; preserve the unrelated user-owned frontend edit and keep hooks enabled.
- [ ] Use the branch-finishing skill for the currently authorized integration choice; no direct push to main. A PR/remote CI claim requires current authorization and actual CI results. External GitHub billing failures are reported separately from local test results.

## Evidence record

Plan review found and repaired missing explicit verification annotations before
implementation. Task 1 evidence is recorded above; later evidence is added as
tasks execute with command, exit/count, tested content, and checkpoint
approval. Unchecked tasks are not completed. Execution mode and executor are
recorded in Execution Context; fixed review checkpoints remain mandatory.
