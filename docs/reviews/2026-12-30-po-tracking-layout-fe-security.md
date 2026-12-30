# Frontend security review — PO Tracking list

Scope: apps/web/src/features/purchase/tracking/components, apps/web/src/test/purchase/tracking
Skill: frontend-security-review
Findings: none
Remediation: none needed
Re-review: Checked the table and card paths at 292c0ab49c, including cached data after permission loss and retry after a failed read. security-quality: PASS (33 changed files, 1 security scope(s))
Status: PASS

The sidebar and route use the tracking read key and a PO category read grant.
The route checks the selected category. The API checks tracking read access at `tracking.route.ts:67,78`.
Both layouts use the same query, fixed destinations and action permission checks.
The tests use synthetic users. Chromium used a local read fixture.

### Coverage (owasp.md)

- Idempotency: n/a. The list performs no writes.
- Race conditions: not found. Only the visible layout observes the next page. Resize tests cover both directions.
- N+1: not found. Each row reads the page response. No per-row request.
- A01 Access control / API1 / API5 / API7: not found. A 403 hides cached rows, counts and actions. Tenant isolation is outside this scope.
- A02 Misconfiguration / API8: n/a. No changes to transport or environment variables.
- A03 Supply chain: n/a. Dependencies did not change.
- A04 Cryptography: n/a. No changes to credentials or token handling.
- A05 Injection: not found. React escapes names and remarks. Links use fixed paths with slug parameters.
- A06 Insecure design / API6: not found. The server supplies the next action. Links only navigate.
- A07 Authentication / API2: n/a. The existing session and refresh flow remains in place.
- A08 Data integrity: not found. The server supplies counts and quantities by unit. Column visibility stays local.
- A09 Logging and alerting: not found. No added logs or user identifiers in URLs.
- A10 Exceptional conditions: not found. Terminal errors hide stale data. Temporary failures allow retry without internal error details.
- API3 Object properties: not found. Cards display fields from the existing list.
- API4 Resource consumption: not found. Both layouts keep the page size and search debounce.
- API9 Inventory: n/a. No new endpoint.
- API10 Third-party APIs: n/a. No external service added.

## Follow-up for Production, History and Tracking detail

Scope: apps/web/src/features/purchase/tracking/components, apps/web/src/features/purchase/po/components/po-detail-navigation.tsx, apps/web/src/test/purchase/tracking
Skill: frontend-security-review
Findings: none
Remediation: none needed
Re-review: Checked c2a30ab44 and 3832e846a against tracking-access.ts, tracking.service.ts and tracking.route.ts. All 639 tracking UI tests passed.
Status: PASS

- Access control. The sidebar and route still require tracking read access and an allowed PO category.
  The server checks tracking read access for the lists, the detail and the journal.
  The production table and cards check tracking write access and the item capability before showing the action.
  Existing detail controls check writable mode, batch state and grants. The server checks the write permissions and request schemas.
- Data integrity and replay. The existing dialogs retain their validation, versions, retry behavior and command identity.
  The responsive layout mounts one result body at a time. Resizing preserves the open production dialog.
  No save or approval command ran during browser checks.
- Injection and exposure. React renders supplier names, notes, item labels and status text as text.
  Links retain validated search values and fixed destinations. Section navigation only targets known anchors.
  No new storage, secrets, redirects, logging, uploads, dependencies or integrations.
- Resource use and error handling. One active list uses one page observer. Opening a progress dialog reads one PO.
  Denied feeds hide cached results and totals. Temporary list failures retain retry and cached rows.
  The other coverage entries above still apply.

Re-review: d58e0112f adds a focus target to the results heading. It changes no data, permission or command path.

## T7a — tracking summary pin

Scope: apps/web/src/features/purchase/po/components/po-detail-navigation.tsx, apps/web/src/features/purchase/tracking/components/tracking-detail.tsx, apps/web/src/test/purchase/tracking
Skill: frontend-security-review
Findings: none
Remediation: none needed
Re-review: Checked 30066fc6b. The pin uses component state and the same permitted detail quantities. No new storage, service, log or mutation.
Status: PASS

The route still validates the PO and category. Section targets come from the existing list of anchors.
The prior coverage applies. The controls only change display, scroll position and focus within the app.
