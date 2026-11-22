# Frontend CODE round 6 dispositions

Reviewed `087ecf9cd283a83b3f21d291a4c923322d3fd161` against `b294297a5`. Four slices returned REVISE. Components returned APPROVED. The epoch fix for repeated denial and independent retry are resolved.

| Finding | Disposition |
| --- | --- |
| High: The PO access marker can expire while its data remains cached. | Accept. Keep the marker for the live tracking scope and remove it on scope cleanup. Prevent fallback after ambiguous shipment 404 until fresh PO authorization succeeds. |
| High: A denied PO can remain in cached worklist pages. | Accept. Invalidate affected same-scope pages and prevent old list responses from repopulating them. Keep list and detail decisions consistent. |
| High: Browser bootstrap can join another session's refresh. | Accept. Bind every browser refresh caller, including bootstrap, to the initiating session. Check session validity before exposing or applying tokens. |
| Medium: Different session generations can refresh in parallel. | Accept. Serialize browser refresh requests across generations. Recheck caller validity before the next request. Preserve same-session deduplication and server request isolation. |
| Medium: Tests can pass if a stale refresh clears the active session, or if a route reports the wrong error. | Accept. Assert exact token lifecycle, request headers, response errors, and both access outcomes. Check 401 and 403 separately. Cover the pending retry in both directions and retained section rows. |
| Medium: Security evidence gives inconsistent 404 rules or overstates refresh coverage. | Accept. Align the summaries with implementation and API. Report exact scan base, head, exit, and output. |

Keep the approved API and frontend behavior. Apply the cache decisions and browser refresh decisions as two focused changes. Test the real entry points. Outputs are in `/tmp/purchase-tracking/fe-code-r6/`.

Verdict: REVISE
