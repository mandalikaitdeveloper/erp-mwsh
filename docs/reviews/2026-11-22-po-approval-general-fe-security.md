# Frontend security evidence — po-approval-general (fe track)

Skill: frontend-security-review
Scope: `git diff d4486040a..HEAD -- apps/web`: apps/web/src/features/purchase/po/components/actions/submit-dialog.tsx (one text change), apps/web/src/test/purchase/po/components/submit-dialog.test.tsx, apps/web/src/test/purchase/tracking/tracking-arrival-dialog.test.tsx. The checkpoint reads the tracking-arrival-dialog.tsx error path (no change).
Findings: none.
Remediation: not needed.
Re-review: not needed (no finding). The `check:security` scan runs in the orchestrator step O7; the worker did not record its output here.
Status: PASS

## Checked, no issue

- Authorization: no route, `<Can>`, sidebar, or permission key changed. The change is one DialogDescription string. No role stays in the text, so the UI makes no promise about who decides (FS01). The approver check stays in the backend (BR11).
- Tokens and transport: no change to `accessTokenAtom`, `apiFetch`, refresh, or Web Storage use.
- Rendering: no `dangerouslySetInnerHTML`. The 422 `ARRIVAL_ROOM_EXCEEDED` message renders as plain React text in a `<p role="alert">` (FS03). The dialog builds no text from the error code or the slug.
- Errors: `applyTrackingApiError` shows `ApiClientError.message` (backend text) at form level. No stack or object dump (FS06).
- Client trust: the arrival request body keeps `expected_revision` and form values. The browser sends no authority field. No `idempotency_key` change (FS09, FS10).
- Env and dependencies: no `VITE_*` change, no new package.
- Residual note: the message names an RM name from the backend. The RM name is master data that the user can already read in the same dialog list. It adds no new personal data.

## T18 request correction idempotency key

Skill: frontend-security-review
Scope: `git diff 54d561ed4..8513b97be -- apps/web`: `request-correction-dialog.tsx`, `po-corrections.ts`, the dialog test, and `po.service.test.ts`. `po.service.ts` and `use.po.ts` keep their code: the service already passes the body, and the dialog owns the key like the approve and submit dialogs.
Findings: none.
Remediation: not needed.
Re-review: not needed (no finding). The `check:security` scan runs in the orchestrator step O7; the worker did not record its output here.
Status: PASS

### Checked, no issue

- Idempotency key lifecycle (FS10): `useDecisionIdempotencyKey(open)` gives one key per dialog open. The same payload reuses it on a retry. A changed reason, a changed suggestion, or a success renews it. A 409 `IDEMPOTENCY_CONFLICT` releases it. Four dialog tests prove each case.
- Key source: `crypto.randomUUID()`. The key is not a secret and not an authority. The backend scopes it to the actor and the action and stays the authority for replay (S11, T17).
- Placement: the key goes in the JSON body only, never in the URL, a header, or Web Storage (FS05). The `crypto.randomUUID()` used in `buildCorrectionRequest` only validates the shape and never leaves the function.
- Client trust: the body keeps `expected_version`, `reason`, and `corrections`. The browser adds no owner, status, or total (FS09). The payload id is `JSON.stringify([slug, body])`, so a changed body cannot reuse an old key.
- Errors: the 409 conflict path shows `ApiClientError.message` or the stale notice, as before. No stack or code is rendered (FS06).
- Authorization, tokens, env, dependencies: no change.
