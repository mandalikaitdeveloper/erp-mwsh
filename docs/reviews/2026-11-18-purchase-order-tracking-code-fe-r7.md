# Frontend CODE round 7 dispositions

Reviewed `3f65659b06309948ef95b9c65dc9bf4e57489776` against `087ecf9cd`. All three static slices returned REVISE. The fix batch has two boundaries.

## Tracking access

- High. Apply every PO denial to cached lists and in-flight list reads. Advance the list version even when the PO was already denied.
- High. Hold list rows for a PO with uncertain access until a fresh authorized read confirms access. Retain existing PO error handling.
- Medium. Register cache defaults once per query prefix. Clear the outgoing tracking scope when session identity changes. Preserve the incoming scope.
- Tests must use real loaders or observers. Check denial, ambiguous shipment absence, stale list responses, and preservation of the incoming scope.

## Browser session

- High. Advance the session generation when a new login starts a session. Check caller identity before handling both success and failure.
- High. Guard the final token application, effective bootstrap token selection, retry, and logout side effects. A stale request must never retry as another account.
- High. Serialize cookie-changing browser auth requests within the tab. Include login, logout, and refresh. Preserve the existing wire contract and server request isolation.
- Keep any cross-tab or server-side logout change outside this feature. Report any condition that still needs such a change.
- Tests must show a valid new session survives a stale success or failure. Cover active act-as bootstrap, stale writes, and ordered cookie-changing requests.

Align the security evidence with the actual behavior and observed checks. Keep the approved API and role boundaries. The reviewer outputs are in `/tmp/purchase-tracking/fe-code-r7/`.

Verdict: REVISE
