# Frontend CODE round 2 dispositions

Reviewed head `9d95c072e75aed3165e302d3dc45b6e089fc1533` against previous review head `6c40d44abc58238cb17eecbddb59d2c936287204`. Builder Claude Code Sonnet. Reviewer Codex CLI `gpt-6.2-sol` with high effort. All seven immutable slices returned REVISE. Findings below are accepted unless marked otherwise. No finding was rejected.

## Access and cached data

| Finding | Disposition |
| --- | --- |
| Components 1, HIGH: detail, journal, and list continue displaying cached data and controls after API `401`, `403`, or `404` (`tracking-detail.tsx`, `tracking-changes-section.tsx`, `tracking-list.tsx`). | Accept. Handle terminal auth and record errors before cached data. Hide data and actions after denial or deletion. Preserve drafts only for temporary network errors, with retry. |
| Components 2, MEDIUM: shipment form and shipment list can retain cached content and old write capability after `403` or `404` (`tracking-shipment-form.tsx`, `tracking-shipments-section.tsx`). | Accept. Apply terminal-error handling to shipment data and write controls. Keep cached content only during temporary failures. |
| Logic, MEDIUM: act-as can rotate credentials before old-scope observers refetch, so request credentials can differ from query key (`tracking.queries.ts`, `use.act-as-session.ts`). | Accept. Abort or reject requests when effective identity or grants change. Validate scope before dispatch and result acceptance. Keep retry guard. |
| Routing, MEDIUM: router `loaderData` retains PO and shipment DTO copies after query cache cleanup (`src/app/(application)/purchase/tracking/*`). | Accept. Await loader queries and return `void`. Keep parallel requests in edit loader. |
| Evidence, HIGH: two write controls lack required `<Can perm={TRACKING_WRITE}>` wrappers (`tracking-production-dialog.tsx`, `tracking-shipment-form.tsx`). | Accept. Wrap both Save controls. Keep server capability checks and handler guards. Correct security evidence after verification. |

## Form lifecycle and navigation

| Finding | Disposition |
| --- | --- |
| Components 1, MEDIUM: production dialog can submit first progress after PO changes to completed (`tracking-production-dialog.tsx`). | Accept. Recheck current item eligibility before showing or submitting correction. Keep original revision for conflict detection. |
| Components 1, MEDIUM: `Tutup` bypasses pending-save close guard (`tracking-production-dialog.tsx`). | Accept. Route user close actions through `requestOpenChange`. Disable close while save is pending. |
| Components 2, MEDIUM: dirty shipment form can be lost through browser Back or sidebar navigation (`tracking-shipment-form.tsx`). | Accept. Block dirty navigation and confirm discard. Permit exit after successful save or confirmation. |
| Components 2, MEDIUM: shipment allocation validation combines current PO totals with baseline shipment allocation (`tracking-shipment-form.tsx`). | Accept. Surface stale-revision conflict and preserve draft. Require explicit reload before recalculating. |
| Components 2, MEDIUM: form edits during reload can be discarded by `form.reset` (`tracking-shipment-form.tsx`). | Accept. Lock fields while reloading. Restore editing if reload fails. |
| Routing, MEDIUM: route revalidation failure can replace an active form and discard its draft. | Accept. Preserve form for temporary errors when complete active-scope data exists. Keep missing, denied, and deleted records on the route error boundary. |
| Logic, MEDIUM: search debounce can overwrite a newer category filter (`use.tracking.ts`). | Accept. Update router search from its latest state and retain page reset behavior. |
| Routing, MEDIUM: URL state remains in route modules instead of `useTrackingTableState`. | Accept. Move `useSearch` and `useNavigate` state handling into that hook. |
| Components 1, LOW: page 99 with zero results has no direct recovery action (`tracking-list.tsx`). | Accept. Offer page 1 recovery after settled results when requested page exceeds last page. |

## Shipment presentation and focus

| Finding | Disposition |
| --- | --- |
| Components 2, MEDIUM: read-only shipment summary uses baseline DTO and omits remaining quantity (`tracking-shipment-form.tsx`, `tracking-shipment-summary.tsx`). | Accept. Render latest shipment DTO. Resolve remaining quantity from live detail by item slug. |
| Components 1, LOW: focus restoration targets a button removed after capability changes (`tracking-production-dialog.tsx`). | Accept. Check target connectivity and focus stable detail fallback. |
| Logic, LOW: numeric URL search can normalize or round user text (`tracking-search.ts`). | Accept. Preserve raw search text and validate through shared schema. |
| Logic, LOW: duplicate or blank item slug error can stop save without visible message (`tracking-form.schema.ts`, `tracking-shipment-items.tsx`). | Accept. Show slug validation at form level. |

## Test gaps

| Finding | Disposition |
| --- | --- |
| Tests 1, MEDIUM: route test does not prove static `shipments/new` route wins over dynamic shipment route (`tracking-routes.test.ts`). | Accept. Assert matched route identity and loader calls for all four tracking URLs. |
| Tests 1, MEDIUM: permission mocks grant every permission, so wrong permission key can pass (`tracking-detail.test.tsx`, `tracking-production-dialog.test.tsx`). | Accept. Test real permission-store state for reader and writer, with equal API capability. |
| Tests 1, MEDIUM: paging fixture and URL use different pages; stale count behavior is not asserted (`tracking-list.test.tsx`). | Accept. Align page fixtures and assert count suppression after failed refetch. |
| Tests 1, LOW: system menu branch uses `() => true`, bypassing actual system permission predicate (`tracking-menu.test.ts`). | Accept. Use a system account without grants and the real permission predicate. |
| Tests 1, LOW: clear-date test uses a stub instead of actual `DatePickerForm` control (`date-picker.stub.tsx`, `tracking-production-dialog.test.tsx`). | Accept. Add one real clear-date path and assert `null` payload. |
| Tests 2, MEDIUM: refetch test does not rerender with changed mock; revision expectation is not checked before first submit (`tracking-shipment-form.test.tsx`). | Accept. Test failed refetch and baseline `expected_revision` on first submit. |
| Tests 2, MEDIUM: pending guard test submits invalid empty form (`tracking-shipment-form.test.tsx`). | Accept. Use valid data and two submits while first mutation is pending. Assert one request. |
| Tests 2, MEDIUM: idempotency rotation after timeout is not covered for create and update (`use.tracking.test.tsx`). | Accept. Assert complete calls after failure and changed payload for both operations. |
| Tests 2, MEDIUM: active query lacks act-as entry and exit test with delayed prior-scope response (`use.tracking.test.tsx`). | Accept. Exercise begin and end act-as with a pending old response. Assert visible data and active cache scope. |
| Tests 2, MEDIUM: shipment form permission mock returns the same result for every grant (`tracking-shipment-form.test.tsx`). | Accept. Use actual permission store for read and write cases. |
| Tests 2, MEDIUM: re-entry test calls QueryClient directly and does not prove loader revalidation (`use.tracking.test.tsx`). | Accept. Re-enter through real route tree with same QueryClient and fresh query data. |
| Tests 2, LOW: clear ETA test uses stub control (`tracking-shipment-form.test.tsx`). | Accept. Exercise real date picker and assert PATCH sends `null`. |
| Tests 2, LOW: invalid response test only asserts error class (`tracking.service.test.ts`). | Accept. Assert status 500, generic message, and empty body. |

## Evidence accuracy

| Finding | Disposition |
| --- | --- |
| Evidence, MEDIUM: FE security evidence implies strict parity passes after BE integration, but only pre-integration exit 1 exists (`docs/reviews/2026-11-18-purchase-order-tracking-fe-security.md`). | Accept. Record observed failure and leave integrated strict parity pending until output exists. |

## Evidence

- Static review outputs are in `/tmp/purchase-tracking/fe-code-r2/` for `routing`, `components-1`, `components-2`, `logic`, `tests-1`, `tests-2`, and `evidence`.
- Each reviewed diff was generated from immutable commits `6c40d44ab` and `9d95c072e`. Each slice returned REVISE. Reviewers ran no tests or network calls.
- Builder reports web gate exit 0 with 3,050 logic tests, 134 focused UI tests, clean tsc, and passing architecture and convention checks. Strict parity exits 1 before BE integration. Browser behavior and integrated security remain pending.
- Coordinator did not run tests or change product source in this review round.

Verdict: REVISE
