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

- [ ] Add this fixture helper before the test suites. It uses unique category slugs and existing size rows rather than deleting shared master data. Add `finishGoodCategory.deleteMany({ where: { slug: { startsWith: "fc-svc-member-order-" } } })` after scoped FG deletion in `cleanup()`. Size upserts are reference data and remain until the suite's normal global reset.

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

- [ ] Add the following matrix and pagination checks inside the list suite. Because each known product occupies a distinct bucket/size/family partition, expected hierarchy stays constant even with DESC row sorting. The mismatched V2 E/P codes prove category authority.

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

- [ ] Update the existing `keeps groups contiguous by role...` test to `keeps groups contiguous without role display priority...`: its all-null category/size members now sort by code, not role. Expected first-group sequence becomes A-MIRROR, B-ATOM, C-INDEPENDENT, D-NULL, Z-ANCHOR, then E-BETA, then ungrouped. Change the first member metadata assertion's role to MIRROR. Leave role/calculation fixtures untouched elsewhere.
- [ ] In the existing `keeps group sales descending...` matrix, replace only its expected sequence with the expression below. Category-less siblings now obey code DESC rather than ANCHOR-before-MIRROR; their equal `need_produce` values still break ties by code ASC. Group ranking and status expectations stay unchanged.

```ts
const expected = status
    ? [b.code, a.code, ungrouped.code]
    : sortBy === "code" && sortOrder === "desc"
        ? [sibling.code, b.code, a.code, ungrouped.code]
        : [b.code, sibling.code, a.code, ungrouped.code];
expect(result.items.map((item) => item.fg_code)).toEqual(expected);
```
- [ ] Add this tie/ungrouped test to prove requested row sort remains effective inside identical partitions and ungrouped categories do not override it.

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

- [ ] Run `bun test --serial src/test/forecast/forecast.service.test.ts` from `apps/api` and record failing hierarchy expectations before any reader changes. Expected RED is role/code order disagreement, not SQL connectivity failure.
- [ ] In the reader add this shared LEFT JOIN fragment, and insert `${productMetadataJoin}` immediately after the group join in each of the three ID-page SQL branches:

```ts
const productMetadataJoin = Prisma.sql`
    LEFT JOIN "finish_good_categories" AS "fg_category"
      ON "fg_category"."id" = "fg"."category_id"
    LEFT JOIN "finish_good_sizes" AS "fg_size"
      ON "fg_size"."id" = "fg"."size_id"
`;
```

- [ ] Replace the role CASE in `groupedOrder()` with the following fixed category/size expressions. Keep the preceding group terms and following requested sort/code/ID terms exactly as they are. CASE wrappers disable all new member keys for ungrouped products. Family matching uses category words, not SKU prefixes.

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

- [ ] Run the service suite fresh → GREEN, existing group-sales/eligibility/query-count/calculation tests included. Run `bun run typecheck` and `bun run check` from `apps/api`.
- [ ] Inspect a bounded `EXPLAIN (ANALYZE, BUFFERS)` for each generated ID-page branch against the existing test environment, using the query captured during fixture execution and parameterized values. Use an existing transaction and rollback scoped fixtures; do not create a database. Record one-to-one PK joins, row cardinality, sort-before-limit, and no N+1. Obtain approval before any schema/index expansion.
- [ ] Commit only reader/service-test/plan evidence: `git commit -m "feat(forecast): order grouped products by category and size"` after fresh diff/quality checks. No feature-complete claim yet.

### TASK 3: Confirm authenticated route ordering

**REQUIRED SKILL:** `backend-testing`, `backend-type-safety`, `test-driven-development`

**Verification:** `bun test --serial src/test/forecast/forecast.service.test.ts src/test/forecast/forecast.routes.test.ts` from `apps/api`; both Forecast suites pass, including 401/403 assertions and cross-page ordered response IDs.

**Files:** Modify `apps/api/src/test/forecast/forecast.routes.test.ts`; controller/routes production files are N/A because wire/auth behavior is unchanged.

- [ ] Add this test inside `forecast route group sales ordering`. Add scoped category cleanup after route FG deletion with slug prefix `fc-route-member-order-`. The group name_key uses the existing route-group cleanup prefix.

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

- [ ] Demonstrate route RED by temporarily restoring only the reader's previous role CASE and removing its new size/family keys; retain metadata joins. Run the new route test with `--test-name-pattern="returns main perfume"`, observe wrong order, then restore the Task 2 implementation via `apply_patch` (never git checkout/reset user files).
- [ ] Run both full Forecast suites fresh → GREEN, including existing 401/403 matrix. Record RED/GREEN output, counts, and current diff checks.
- [ ] Commit route test/plan evidence: `git commit -m "test(forecast): cover grouped product ordering over HTTP"`.

### TASK 4: Security review checkpoint

**REQUIRED SKILL:** `backend-security-review`, `backend-type-safety`

**Verification:** Security-review checklist and evidence report cover the complete production diff, parameterized SQL, static classification expressions, unchanged auth and response contract; findings are resolved and re-reviewed only after approval.

**Files:** Inspect the complete production/test diff; create the security evidence document using that skill's required evidence format/markers.

- [ ] Announce `Invoking backend-security-review for Security review.` Follow mode-specific pre-review approval behavior.
- [ ] Review parameterization, fixed regex/identifier fragments, validated sort direction, existing permission gates, search handling, null category/size behavior, and unchanged response surface. Confirm no schema migration, data mutation, external I/O, or role calculation change.
- [ ] Record findings and evidence against current content in the security report and plan.
- [ ] Present findings and stop for explicit go-ahead before continuing or applying review fixes, even in FULL mode. Re-review any approved fixes before closing.

### TASK 5: Fresh testing, backend quality and whole-branch review

**REQUIRED SKILL:** `backend-testing`, `backend-code-review`, `requesting-code-review`, `verification-before-completion`, `finishing-a-development-branch`

**Verification:** Each listed local command has a fresh exit/result recorded; scoped code review has no unresolved findings; approved-spec checklist and diff check are complete. Unavailable browser or remote CI is explicitly reported.

**Files:** Entire scoped branch diff and plan/evidence. Preserve unrelated frontend edits in all staging/verification decisions.

- [ ] From `apps/api`: `bun run test` → normal suite passes against `.env.test`; `bun run gate` → conventions/architecture/typecheck pass. Report migration tests as not applicable, not passed.
- [ ] From root: `bun run check:workflow`, `bun run check:parity --strict`, `bun run test:scripts`, `bun run typecheck:scripts`, `bun run check:security`, `bun run gate` → zero errors. Distinguish cache hits from fresh execution; use Turbo `--force` when claiming fresh gate execution.
- [ ] From `apps/web`: `bun run test:ui` → existing UI suite passes. From `packages/shared`: `bun run gate` → unchanged shared contracts pass.
- [ ] If a safe existing local browser session is available, inspect Forecast rows and page transitions without changing production data; capture evidence. Otherwise explicitly report browser verification unavailable. K6 skipped because not requested.
- [ ] Announce `Invoking backend-code-review for Backend quality review.` Run its full checklist/references, present findings, and stop for explicit user go-ahead before proceeding or applying fixes. Follow the extra pre-review pause in STEP-BY-STEP mode.
- [ ] Dispatch the independent whole-branch reviewer as required by `requesting-code-review`, covering merge-base-to-current-HEAD plus any scoped uncommitted changes. Provide approved spec, this plan, exact files, base SHA, mode, test evidence, and exclusion of user edits. Address findings only under approved checkpoint authority and rerun affected checks.
- [ ] Review the approved spec line by line: bucket hierarchy, size/family precedence, unknown/null fallback, Display/Tester inside groups, ungrouped sort, score/filter invariance, three query branches, requested directions, pagination/totals, no rank/role/migration/FE changes.
- [ ] Run `git diff --check`, inspect explicit staged files, and commit evidence/spec status updates with hooks enabled. Record tested content, commands/exits, review outcomes, unavailable checks, and remaining risks.
- [ ] Use the branch-finishing skill for the currently authorized integration choice; no direct push to main. A PR/remote CI claim requires current authorization and actual CI results. External GitHub billing failures are reported separately from local test results.

## Evidence record

Plan review found and repaired missing explicit verification annotations before
implementation. Task 1 evidence is recorded above; later evidence is added as
tasks execute with command, exit/count, tested content, and checkpoint
approval. Unchecked tasks are not completed. Execution mode and executor are
recorded in Execution Context; fixed review checkpoints remain mandatory.
