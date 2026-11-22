# Frontend CODE round 1 dispositions

Reviewed head `6c40d44abc58238cb17eecbddb59d2c936287204` from fork `317b3a7e0`. Builder Claude Code Sonnet. Reviewer Codex CLI `gpt-6.2-sol` with high effort. All five slices return REVISE. The evidence retry completed after the first attempt hit the CLI usage limit. Findings are numbered by their position in each review slice.

| Finding | Disposition |
| --- | --- |
| Access 1, Read UI M7, Write UI 6 | Accept. Preserve validated list search. Send Kembali ke daftar to the list and Batal to the originating detail. Replace the shipment form after save. Confirm before discarding dirty input. |
| Access 2 | Accept. Use the current Query loader API per FD05. Handle load errors with the route boundary and a working retry. |
| Access 3, Read UI M4 | Accept. Move URL state to useTrackingTableState. Reuse the debounced URL input hook and reset paging on filter changes. |
| Access 4 | Reject the proposed contract edit. The only shipment creation path generates `trk-` plus a UUID in backend tracking.service.ts. The static `new` route cannot collide with a stored shipment. |
| Access 5 | Accept. Remove the test-only write helper. Test the permission and capability on actual controls. |
| Contract 1, Read UI HIGH | Accept. Scope each cache key by current effective identity and authorization session. Derive the same scope in loaders and hooks. Keep credentials out of keys and logs. Verify account change, act-as change and late results from a prior scope. |
| Contract 2 | Accept the stale read finding. AC39 requires the worklist to update on reload. Make tracked PO list and detail revalidate on re-entry after receipt or payment changes. Keep that fix inside tracking ownership. Prove a cached query fetches updated data on re-entry. |
| Contract 3, Read UI M5 | Accept. Remove placeholder reuse across PO, session, filters and page display. Keep loading states local to each section and suppress stale result counts. |
| Contract 4, Write UI 1, Write UI 2, Evidence 6 | Accept. Keep the draft and expected revision fixed when background data changes. Reload exact editor data, propagate failure, and reset only after successful explicit reload. Keep the draft and retry action when reload fails. |
| Contract 5 | Accept. Reset idempotency state only for the successful command that still owns the key. Protect submit handlers from overlapping input. Test an older command resolving after a newer one starts. |
| Contract 6, Contract 7, Write UI 4, Write UI 10 | Accept. Reuse the shared request constraints after converting form values. Reject blank and duplicate slugs, empty allocations, over 100 populated allocations, and ambiguous numeric formats. Accept explicit decimal quantities with up to two fractional digits. |
| Contract 8 | Accept. Map response validation failures to the repository's generic Indonesian API error. Keep diagnostic details out of the UI. |
| Contract 9 | Accept. Normalize numeric router search values before schema validation. Preserve canonical validated search on navigation. |
| Contract 10 | Accept. Reuse one shipment query factory in loaders and hooks. |
| Contract 11 | Accept. Allocate the UUID lazily. Rotate it when the submitted command changes or the matching command succeeds. |
| Contract 12 | Accept. Check complete mock call lists. Cover shipment retry and key rotation for create and update. |
| Read UI M1, Write UI 9 | Accept. Use formatQuantity for all item, shipment and total quantities, including Sisa Kirim. Preserve unavailable values. |
| Read UI M2, Read UI M3, Evidence 4, Evidence 5 | Accept. Show changes by item and separate quantities by unit. Format calendar fields as dates and preserve original free-text values. Use item labels from available detail data with a stable slug fallback. |
| Read UI M6 | Accept. Recover from an out-of-range page. Offer a direct action to page 1 after a settled result. |
| Read UI M8 | Accept. Use tracking_available for the history message and shipment_data_available for shipment quantities and messages. |
| Read UI M9, Read UI L1, Write UI 8, Evidence 1, Evidence 3 | Accept. Require tracking write grant and server capability on visible controls and save handlers. Corrections require stored production progress. Guard an already-open dialog when capability changes. |
| Read UI L2 | Accept. Use the shared DataTable for list, item, shipment and journal tables. Preserve server paging and stable row IDs. Align quantities and headers consistently. |
| Read UI L3, Read UI L4, Read UI L5, Read UI L6 | Accept. Add a list route skeleton, shared time and count formatting, icon tooltips or visible labels, and named props types. |
| Write UI 3 | Accept. Bind allocation inputs to the saved item's slug. Reinitialize on editor identity change. Test a reordered detail response. |
| Write UI 5 | Accept. Map API error indexes through the submitted item slugs. Show unmatched errors at form level. |
| Write UI 7 | Accept. Disable edits and dismiss actions while save is pending. |
| Write UI 11, Write UI 12, Write UI 13, Evidence 7 | Accept. Use clearable date picker fields, one dialog column, focus restoration, standard required and read-only rendering, and the success Save variant. |
| Evidence 2 | Accept. Use the actual route tree and memory history to test all four URLs. Verify staff denial, scoped read access and system access. Distinguish shell authentication from tracking authorization. |
| Evidence 8 | Accept. Cover every category in actual menu filtering. Include a system caller and the existing denied cases. |

## Evidence

- Access review. `tracking/index.tsx`, `$poSlug/index.tsx` and both shipment loader routes.
- Contract review. `tracking.queries.ts` keys and placeholder policy, `use.tracking.ts` refresh and key state, `tracking-form.schema.ts` quantity parsing and wire constraints.
- Read UI review. `tracking-list.tsx` URL and paging, `tracking-detail.tsx` availability and gating, `tracking-change.ts` audit values, and the tracking tables.
- Write UI review. `tracking-production-dialog.tsx`, `tracking-shipment-form.tsx`, `tracking-shipment-items.tsx` and their UI tests.
- Evidence review. `tracking-access.test.ts`, `tracking-menu.test.ts`, `tracking-change.test.ts` and the FE security evidence.
- The two high-priority issues are cache reuse between effective accounts and missing required write UI gates. Backend enforcement was outside this review.
- Builder evidence records 2,966 logic tests and 77 focused UI tests. The reviewer did a static review. Integrated API and browser coverage are pending.

Verdict: REVISE
