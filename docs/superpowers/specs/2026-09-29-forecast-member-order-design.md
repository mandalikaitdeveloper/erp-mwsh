# Forecast FG Product Ordering Within Groups

Date: 2026-09-29
Branch: `feature/forecast-member-order`
Base: `main` at `8ba2d6d6a258891b06aeed474a9c740fa1f5f8dc`
Status: Written spec approved by the user on 2026-09-29

## Outcome and approved requirements

Make the Forecast FG list easier to read by arranging products inside each
group in this order:

1. Main perfume products (the current PW/PP/PU products).
2. Vial 2ML.
3. Atomizer.
4. Products sized 15ML.
5. Display/Tester at the bottom of that group.

For main products, larger sizes precede smaller sizes. At the same size,
PERFUME precedes EXT. Vial 2ML likewise puts PERFUME before EXT. The user
approved this design with `sudah` on 2026-09-29.

Group ranking remains highest aggregate sales in the last month first,
without a visible Group Rank number. Membership and forecast calculation
roles remain unchanged. This spec supersedes only the role-based member
display ordering in
`2026-09-29-forecast-group-sales-order-design.md`.

## Verified context

- The ID-page queries in
  `apps/api/src/modules/application/forecast/internal/forecast.read.shared.ts`
  order groups by sales, then members by ANCHOR/MIRROR/FULL_ATOM/INDEPENDENT.
  The role priority can place Atomizer ahead of main perfume products.
- The same reader handles ordinary code sorting, status-filtered code sorting,
  and `need_produce` sorting. All three paginate in SQL before hydration.
- Existing master data exposes product category and numeric size through
  `FinishGood.category_id` and `FinishGood.size_id`; no new field is needed.
- Read-only inspection of the local database found PW/PP/PU main products,
  V2 products, A10M Atomizers, 15ML Glass Woman/Glitter/Leather products, and
  Display/Tester products. Some code suffixes disagree with category, so
  suffix E/P is not a reliable perfume-family source of truth.
- Display/Tester can have `is_others = false` and therefore be eligible for
  Forecast FG. This change must not exclude them based on their category.
- The frontend displays the server's row sequence. No frontend wire contract
  or table component change is necessary.

Legacy reference is the Forecast service under the user-provided
`/Users/mandalika/Documents/Mandalika/erp-v0.1.1/api`. It informs product and
size ordering, but its Atomizer-only group score, EXT-before-PERFUME order,
and extra type/size filters are not adopted.

## Chosen approach

Use existing category and size data to derive display priority in the
backend SQL reader. An alternative is a stored per-member display position,
but that adds database and configuration work unnecessary for this request.
Do not derive behavior from organization names or hard-code group names,
product IDs, or a deployment-specific list of SKU codes.

Category classification is case-insensitive. PERFUME INTENSE and the
Parfum/Perfume naming family represent PERFUME; EXT represents EXT.
Display/Tester classification takes precedence over the perfume family
contained in a category name, preventing Display Parfum from becoming a
main product. Atomizer classification also precedes generic size rules.

The ordered buckets are:

| Priority | Classification |
| --- | --- |
| 1 | Non-Display/Tester PERFUME or EXT products, excluding sizes 2 and 15. |
| 2 | Non-Display/Tester PERFUME or EXT products of size 2. |
| 3 | Non-Display/Tester Atomizer products. |
| 4 | Remaining non-Display/Tester products of size 15. |
| 5 | Other/unrecognized products, including missing or unknown category. |
| 6 | Display/Tester products, regardless of size or perfume-family words. |

The fallback bucket preserves unknown products before Display/Tester; it
does not silently remove them. Category names, not code prefixes/suffixes,
determine classification. A recognized main perfume/EXT category with no
size remains in the main product bucket and sorts after sized products;
unknown/missing categories use the fallback bucket. These fallback details
are explicit defaults for written-spec review.

## Ordering and filtering contract

The complete ordering is:

1. Grouped products before ungrouped products.
2. Group sales descending, using the selected Forecast start month minus one.
3. Equal group sales: group `name_key` ascending, then group ID ascending.
4. Within a group: product bucket ascending.
5. Within a bucket: numeric size descending, nulls last.
6. At equal size: PERFUME before EXT, then other families.
7. Existing requested row sort (`code` or `need_produce`, ASC/DESC).
8. Stable FG code ascending and FG ID ascending tie-breakers.

Roles no longer decide display order but continue to control existing
forecast calculations. Explicit row sorts operate inside the product/size/
family partitions; they do not reverse the product hierarchy or group score.
Ungrouped products keep their existing requested row sort and code/ID
tie-breakers at the end, without introducing an artificial shared group.

Display/Tester is last **within each group**, not a separate global section
that breaks group continuity. Ungrouped Display/Tester remains in the
ungrouped section. Products marked `is_others = true`, deleted products, and
statuses outside ACTIVE/FAVOURITE remain excluded as before.

Existing search and Forecast-status filters retain their semantics and row
counts. Filtering must not reduce group sales to only visible siblings.
The score continues to sum actual last-month issuance quantities across all
channels and eligible group members, without role ratios or size normalization.
Missing sales is zero; January uses the preceding December; no older-month
fallback is introduced.

Apply ordering before LIMIT/OFFSET in every ID-page branch. Pagination stays
row-based; a group may span pages. Hydration preserves the SQL ID sequence.

## Boundaries and safety

Production scope is the existing Forecast internal reader and regression
tests. Reuse a common ordering fragment and bounded category/size joins in
all three queries. Keep typed raw-query rows and parameterized Prisma SQL;
do not interpolate user-controlled identifiers. Joins must remain one row
per FG and must not multiply group sales or change totals.

No migration, new database, data backfill, role reassignment, cache,
permission, endpoint, response property, filter control, frontend sorting,
or visible rank is introduced. Existing category/size primary keys support
the joins; inspect the resulting query plan during implementation before
deciding whether further index work is actually necessary. A material index
change requires scope approval rather than an invented migration.

No new error handling is needed: null master-data relations are tolerated by
LEFT JOIN and the fallback bucket; existing API errors and auth remain intact.

## Acceptance and verification

Apply backend RED/GREEN testing against the real existing isolated services
configured by `apps/api/.env.test`. Do not create another temporary database
or override connection variables inline. Retain prefix-scoped fixture cleanup.

- A mixed group displays main products, Vial 2ML, Atomizer, 15ML, then
  Display/Tester, regardless of forecast role or alphabetical code order.
- A 120ML EXT main product precedes a 110ML PERFUME main product; at 120ML,
  PERFUME precedes EXT. Vial PERFUME precedes Vial EXT.
- Display PERFUME/EXT and Tester products never enter main/Vial/15ML buckets.
- Category/code disagreements use category; case variations are equivalent.
- Unknown or missing master data remains visible in the fallback position.
- All three query branches and both row-sort directions honor the hierarchy.
- Small-page concatenation equals the full ordered result, without duplicates
  or missing products; total and search/status filtering remain correct.
- Existing last-month group ranking, ties, January rollover, channel summing,
  eligibility, ungrouped-last, and calculation tests remain valid.
- The authenticated GET response returns HTTP 200 and the same ordered IDs;
  existing permission-denial tests stay passing and no rank field is added.
- Query count stays bounded; no per-product database calls are introduced.

Run focused Forecast service/routes tests, the full normal backend suite,
API typecheck/conventions/architecture, relevant shared contract checks,
workflow/parity checks, and diff checks. Record security and backend/whole-
branch reviews. Existing UI tests and local quality gates remain required;
an available local browser session can additionally confirm server ordering
across pages. Report unavailable checks rather than equating build success
with observed UI behavior. Migration tests are not required for this no-
migration change. No K6 load test is requested.

## SOP Compliance

| Rule (ID) | Applies? | How the design satisfies it |
| --- | --- | --- |
| Shared schemas only / BE re-export (R005 / CS1) | Yes | Existing `@erp/shared` wire contract is unchanged; no local copies. |
| Four base schema pairs / Iron Law (R005) | Yes | Retain existing pairs without derived create/update exports. |
| Mutation activity log (R002) | N/A | Read-only list ordering; no mutation handler changes. |
| Multiple mutations in transaction (R003) | N/A | No mutations. |
| Single-mutation error mapping (R007) | N/A | No mutations. |
| Response wrapper (R004) | N/A | Existing controller and wrapper remain unchanged. |
| Default route export (R006) | N/A | No route implementation changes. |
| DB isolation (D1) | Yes | SQL remains in the existing service-internal reader. |
| Layer direction/naming/cycles (L1-L3, N1/N2, B1, C1/C2, S1) | Yes | Reuse existing internal structure; no repository/cross-feature service imports. |
| Index design | Yes | No new columns; join existing master-data primary keys and inspect the query plan without assuming a migration. |
| Raw SQL safety | Yes | Typed ID rows, parameterized Prisma SQL, fixed identifiers and validated sort direction. |
| HTTP status codes | N/A | Existing GET remains HTTP 200; no error-contract changes. |
| Type safety (R001 / R008) | Yes | Explicit Prisma SQL/row/DTO types; no any or forced double assertions. |
| Strict schemas, no coercion (R009/F007) | Yes | No schema or boundary changes. |
| Backend service/integration testing | Yes | Real-DB RED/GREEN fixtures and route assertions. |
| Import pipeline | N/A | No import, queue, or worker work. |
| Export CSV | N/A | No export endpoint changes. |

Frontend SOP is outside implementation scope because no frontend files or
contracts change. The existing table remains a consumer of backend order.

## Workflow state

Context inspection, requirement clarification, approach selection, written-spec
approval, implementation planning, and FULL EXECUTION approval are complete.
The user selected inline execution on the current branch and explicitly
requested no worktree. The approved implementation and regression tests are
committed on `feature/forecast-member-order`; final independent review and
branch-integration choice are tracked in the implementation plan.
