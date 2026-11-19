# Frontend security evidence — purchase flow simplify (FE track, T12–T15)

Skill: frontend-security-review
Scope: apps/web/src/features/purchase/po, apps/web/src/app/(application)/purchase/po, apps/web/src/app/(application)/system-settings.tsx, apps/web/src/components/layout, apps/web/src/features/rbac/permission/permission-scopes.ts, apps/web/src/features/integration-client/integration-docs.content.ts
Findings: none
Remediation: not needed
Re-review: track-only evidence plus integrated evidence. Track: correction rounds after the O6 and O7 FE reviews (see the "Correction round" sections below). Track scans by the FE worker: `security-quality: PASS (113 changed files, 1 security scope(s))` at 823e42856, and `security-quality: PASS (116 changed files, 1 security scope(s))` at bf21a05d3. Integrated: the coordinator observed `security-quality: PASS (150 changed files, 2 security scope(s))` at integrated code commit 81e675d8a08a862253bd2448783ebb429384e130, base a744a8d4430ada3a0085878f226d98684b9d4d1f (this replaces the earlier 144-file observation at ed5ce43c8663 and 142-file observation at 9f66bdbdf401). The FE worker did not run the integration scan. T26 only constrains the wizard footer to its form width; it changes no route, permission, data, request, or rendering of untrusted content. Final integrated scan: `security-quality: PASS (158 changed files, 2 security scope(s))` at `6fd85366e`, base `a744a8d4430ada3a0085878f226d98684b9d4d1f`. T27 changes only the footer sticky inset. T28 adds static Indonesian copy for two integration endpoints and updates tests; no route, permission, request, token, or untrusted rendering changed. Scan after T27 and T28: `security-quality: PASS (165 changed files, 2 security scope(s))` at `a1850465f`, base `79c87c4f7a5ab94bc7c07edc5250e8b72e052215`. T30 (`018555870`, `2c8f2e678`, `c9c9901bc`) changes display, form validation, and the submit dialog hold on a failed policy query; the server still decides the revision and permissions, and no untrusted text is rendered as HTML. The shared combobox only adds `aria-invalid` and an error border. Scan after T30: `security-quality: PASS (176 changed files, 2 security scope(s))` at `c9c9901bc`.
Status: PASS

## Checklist

- Authorization (FS01): `/system-settings` has `requirePermission(system:settings:manage)` and the sidebar item has the same `perm`. The page has one write control. `/purchase/po/new` checks the category draft capability in `beforeLoad`. `/purchase/po/$slug/edit` needs a PO read in `beforeLoad` and checks the draft capability of the real category on the page. Keys come from `PERMISSIONS`. Backend routes `requirePerm` for policy read and write: verify after merge (BE track, T7).
- Tokens (FS02): no change to token or session code. No Web Storage added.
- Transport (FS07, FS08): all calls go through `apiFetch` in services. No new `fetch`.
- Env (FS05): no `VITE_*` value added.
- Rendering (FS03): no `dangerouslySetInnerHTML`, `eval`, or print builder added. The wizard summary renders form values as text.
- Redirects (FS04): no `next` value or user-built redirect. Navigation targets are fixed routes with slugs from API responses.
- Errors (FS06): errors show `ApiClientError.message` or a generic Indonesian message.
- Client trust (FS09–FS11): the approval mode is not authority. The client sends the observed `expected_revision` or `expected_policy_revision`; the server decides. Submit keeps one `idempotency_key` per payload and revision, and a new key after a policy conflict. The policy write has no key in the contract; its revision is the guard. Search params hold ids, filters, and paging only.
- Double submit: Terapkan waits while the policy refetches; the wizard saves only from the summary.
- Dependencies: none added.

## Open points for later gates

- Policy and ready-WO routes are checked against the planned API only. Verify against the real routes after the BE merge (O7).

## Re-review output

Recorded at the checkpoint report.

## Correction round (after O6 FE review r1)

Re-checked against the same checklist after the fixes:

- Authorization (FS01): the manual draft route guard now lives in `po-capability-guard.tsx` (`requireManualDraftCategory`) and keeps the same behavior: draft capability of the category, redirect to the first draftable category, 403 when none. The test for the edit route now asserts the exact 403. The system-settings guard has a test for an unloaded user.
- Client trust (FS09, FS10): the WO allocation keeps one `idempotency_key` per payload. An allocation conflict refreshes the WO row and the supplier quotes, blocks the old confirmation while they reload, and needs a new explicit click. The submit dialog still sends only the revision the buyer saw. The mode notice no longer asks for a confirmation a buyer without publish access cannot give.
- Errors (FS06): a server validation path without a control (for example the revision) shows in the form message. No stack or object dump is rendered.
- Arrival hand-off: `IncomingCreateDialog` has one new optional `onCreated` callback. The notice shows the arrival number and, for a reader of QC Incoming, a link. No QC rule, route, or permission changed.
- Rendering, tokens, redirects, env, dependencies: unchanged. No new package, no `VITE_*`, no Web Storage, no `dangerouslySetInnerHTML`.

Findings: none. Open after merge: the policy and ready-WO routes against the real BE routes (O7).

## Correction round 2

- Authorization (FS01): `/system-settings` moved from a folder route to the flat file `apps/web/src/app/(application)/system-settings.tsx`. The path, `beforeLoad`, and permission (`system:settings:manage`) are unchanged; the guard test imports the new file.
- Client trust (FS09, FS10): after an allocation conflict, a failed reload of the WO row keeps the confirmation blocked and offers a retry; a failed quote reload shows the quote error state with no rows to confirm. No authority field is sent. Charge `treatment` is read only as a review value; it is never sent as authority.
- Rendering and errors: the review rows render entered values as text. No new `dangerouslySetInnerHTML`, token storage, redirect, env value, or dependency.

Findings: none.

## Correction round 3 (O7 integrated CODE r1)

Production changed, so the checklist was run again on these changes:

- Authorization (FS01): `/purchase/po/new` now renders behind `PurchaseOrderAuthReadyGuard`, and the wizard page wraps a manual draft in `PurchaseOrderCapabilityGuard` with the draft capability of its category, as the edit page already did with the stored category. Protected lookup queries do not mount before authorization. Route guard tests cover an unloaded session, a missing lookup permission, and a draft capability of another category. The backend stays the authority.
- Client trust (FS09, FS10): a stale-revision conflict keeps the rejected revision unconfirmable (submit dialog and settings form) until a different revision loads; a failed or unchanged reload shows a failure with a retry and does not name the cached mode as current. The write action stays off meanwhile. The WO allocation keeps one key per payload; a changed confirmation after a conflict gets a new key (tested).
- Read-only comparison: a reader of a category may open the supplier comparison; adding to a draft needs the draft capability of that category (`canDraft`), checked in the dialog.
- State: the wizard body is keyed by its draft or category, so old values, step, and dirty state do not cross a resource change. No data is stored in the browser.
- Errors (FS06): step routing uses the paths the failing check reports; messages shown are the actual client or server messages.
- Tokens, redirects, env, rendering, dependencies: unchanged.

Findings: none. Not changed after review, with reasons: the strict search schema (a bad `step` is a URL error, not a security issue), and the duplicate policy GET after a successful PUT (low, no risk).

## Correction round 4 (draft data preservation)

Scope is the same Purchase wizard files; no new route, permission, request, storage, or dependency.

- The wizard page keeps the editor mounted with cached data of the same draft when only a background refresh failed. The status guard (only drafts) and the category draft capability guard still run on that cached data; with no data the full-page error stays.
- An explicit conflict reload now reads fresh (`staleTime: 0`), catches a failure, keeps the conflict and the typed edits, and shows a local failure with a retry. No error object or stack is rendered.
- Client trust (FS09, FS10): unchanged. The save stays blocked while the conflict stands; the version sent is the one loaded by a successful reload.

Findings: none.

## Correction round 5 (layout and QA Q1)

Production changed only in presentation and in one submit guard; no route, permission, request, storage, or dependency changed.

- Layout: the PO detail, wizard, and settings pages were re-laid out on the shared header, stepper, and footer patterns. Actions, permissions, and status-specific controls are the same components with the same gates (`PurchaseOrderDetailActions` props unchanged). Section anchors are plain in-page links.
- QA Q1 (client trust, FS09, FS10): in the wizard, "Lanjut" and the save button are now two separate keyed elements, and the form submits only after a click on the save button. A stray submit event cannot save a draft, so a draft is never written by a navigation click. The write still goes through the same service call, version, and idempotency handling.
- Rendering, tokens, redirects, env, errors: unchanged; no `dangerouslySetInnerHTML`.

Findings: none.

## Correction round 6 (T25 layout: sticky inset, anchor clearance, stepper containment)

Scope: `po-detail-header.tsx`, `po-wizard-chrome.tsx`, and one assertion in an existing detail test. The diff is presentation only.

- Authorization (FS01), tokens (FS02), transport (FS07, FS08), env (FS05), redirects (FS04): not touched. No route, permission, request, storage, or `VITE_*` value changed.
- Rendering (FS03): no HTML injection. The only new DOM write is `style.setProperty("--po-detail-header-h", "<number>px")` with a value from `offsetHeight` (a number), on the page root element; no user data reaches it. No `dangerouslySetInnerHTML`, `eval`, or string timers.
- Client trust (FS09, FS10): unchanged; no request body or key logic in this diff.
- Dependencies: none added. `ResizeObserver` is a browser API, guarded for environments without it.

Findings: none.
