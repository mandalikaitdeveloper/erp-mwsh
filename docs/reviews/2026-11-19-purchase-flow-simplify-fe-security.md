# Frontend security evidence — purchase flow simplify (FE track, T12–T15)

Skill: frontend-security-review
Scope: apps/web/src/features/purchase/po, apps/web/src/app/(application)/purchase/po, apps/web/src/app/(application)/system-settings.tsx, apps/web/src/components/layout, apps/web/src/features/rbac/permission/permission-scopes.ts
Findings: none
Remediation: not needed
Re-review: track-only evidence plus integrated evidence. Track: correction rounds after the O6 FE review (see the "Correction round" sections below), with the track scan `security-quality: PASS (113 changed files, 1 security scope(s))` at 823e42856. Integrated: the coordinator observed `security-quality: PASS (144 changed files, 2 security scope(s))` at merged O7 commit ed5ce43c8663f201dae2741755faf888f9fe2f6f, base a744a8d4430ada3a0085878f226d98684b9d4d1f (this replaces the earlier 142-file observation at 9f66bdbdf401). The FE worker did not run the integration scan.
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
