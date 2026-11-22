# Frontend CODE round 3 dispositions

The independent Codex reviewer examined `1315e939e861fc372fcb1ffefdb0415ddb4dfa9d` against `9d95c072e`. Claude Sonnet built the track. All six static slices returned REVISE.

| Finding | Disposition |
| --- | --- |
| HIGH: PO-level denial in shipments or journal leaves cached detail and actions visible. | Accept. Apply the common PO access decision to the detail body and actions. Keep the distinction between a missing child and a denied PO. |
| HIGH: A later temporary error can make previously denied data eligible for display again. | Accept. Invalidate cached data affected by terminal read errors. Require a fresh authorized read before display resumes. Cover loaders and mounted observers. |
| MEDIUM: An identity change can occur inside the transport retry and refresh flow. | Accept. Stop stale tracking reads from retrying or affecting the current auth session. Preserve the standard retry within the same identity. Keep any shared transport change opt-in and narrowly scoped. |
| MEDIUM: Temporary read errors can leave cached data or a draft visible without a retry notice. | Accept. Show the notice in affected views. Keep drafts during temporary errors. Retry the affected read without resetting the form. |
| MEDIUM: Static shipment creation route lacks an exact loader assertion. | Accept. Assert the detail request and absence of a shipment lookup. Keep leaf route assertions for all four routes. |
| MEDIUM: Background-error list tests combine different pages. | Accept. Align URL and fixture. Check the count before failure and its suppression after failure. |
| MEDIUM: The route re-entry test uses separate routers and identical results. | Accept. Re-enter list and detail with the same router. Assert the new response replaces the cached data. |
| MEDIUM: Blocked navigation test does not verify preservation of dirty input. | Accept. Edit the draft and assert the edited value survives after staying. |
| MEDIUM: Act-as tests omit visible cached data and the active query key. | Accept. Cover departure from a populated scope while a refetch is pending. Check that old rows disappear and the new query key owns visible data. Cover both transitions. |
| MEDIUM: Shipment tests do not prove key rotation when a payload changes after a timeout. | Accept. Test unchanged and changed commands after a timeout for create and update. Assert exact call lists. |
| MEDIUM: Security evidence omits the observed strict parity result and overstates retry coverage. | Accept. Record strict parity exit 1 at `9d95c072e`. Record the later non-strict run separately. Mark integrated strict parity pending. Tie retry claims to actual behavior. |
| LOW: Read-only shipment shows a stale edit warning. | Accept. Show the stale edit warning only in writable mode. |
| LOW: System menu test recreates the system bypass. | Accept. Use the real permission hook result. |
| LOW: Actual date picker test stops at the mocked mutation hook. | Accept. Also assert the serialized null ETA in the service boundary test. |
| LOW: Security findings lack numbered locations and rule IDs. | Accept. Add traceable entries for the relevant findings. |
| LOW: A direct URL can normalize numeric-looking search text before Tracking reads it. | Defer as an accepted risk. Canonical search and ordinary PO numbers work. A fix at router parsing affects unrelated routes. Keep that behavior change outside this feature. |

Both Save controls now use the required permission wrapper. The router no longer retains DTO copies. Other closed items are recorded in the slice outputs at `/tmp/purchase-tracking/fe-code-r3/`.

The worker reported a passing web gate with 3,076 logic tests, 171 focused UI tests, and clean tsc. That evidence is for the reviewed head. Integrated parity, security, and QA remain pending.

Verdict: REVISE
