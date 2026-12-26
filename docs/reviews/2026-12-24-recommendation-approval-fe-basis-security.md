# Frontend security review: Recommendation approval, fe-basis track (T21)

Plan: `docs/plans/2026-12-24-recommendation-approval.md`, task T21 (self-review FE). Branch
`feature/recommendation-approval-v3-fe-basis`. Scan range: the fe-basis commits `2ecf8d84b6^..HEAD`
(T18, T19, the T19 extension, T20, and the T20 extension). The reviewer is the builder (self-review, FE holder):
a self-review never closes the CODE gate; T22 runs the cross-family CODE review.

Scope: apps/web/src/features/forecast/recommendation, apps/web/src/features/purchase/po/recommendation-approval, apps/web/src/hooks/use-command-outcome.ts, apps/web/src/features/rbac/permission/permission-scopes.ts, apps/web/src/features/prodev/detail-search.schema.ts, and the invalidation lines of T19 and T20 in apps/web/src/features/{forecast/discontinue,forecast/rm,item,master/exchange-rate,prodev,purchase/po,qc/incoming,suppliers}
Skill: frontend-security-review

## Entry points reviewed: 30 production files

The track adds services, queries, and hooks only. It adds no route file, no component, no `<Can>`, and no sidebar entry
(`git diff --name-only 2ecf8d84b6^..HEAD -- apps/web/src/app apps/web/src/components '**/components/**'` is empty).
The backend routes are planned (api.md:71-83) and come from the be-basis track: the route-side items are "verify after
merge" (T23 and the whole-branch CODE review).

| Hook | Service | Planned backend route and permission (api.md) |
| --- | --- | --- |
| `useRecommendationUnit` | `recommendation.service.unit` | `GET /forecast/recommendation/unit`, `requireAnyPerm(forecast:rm:read, prodev:read, forecast:rm:submit, forecast:rm:approve)`, service scope check |
| `useRecommendationDraftPos` | `draftPos` | `GET /forecast/recommendation/unit/draft-pos`, same |
| `useRecommendationHistory` | `history` | `GET /forecast/recommendation/unit/history`, same |
| `useRecommendationUnits` | `units` | `GET /forecast/recommendation/units`, `forecast:rm:approve` |
| `useActionRecommendationPriority` | `setWorkOrderPriority` | `PATCH /forecast/recommendation/work-orders/priority`, `forecast:rm:submit` (no key, api.md:77) |
| `useActionRecommendationSubmit` | `submit` | `POST /forecast/recommendation/submit`, `forecast:rm:submit` + `forbidActAs` |
| `useActionRecommendationRevise` | `revise` | `POST /forecast/recommendation/revise`, `forecast:rm:submit` (act-as allowed) |
| `useActionRecommendationReject` | `reject` | `POST /forecast/recommendation/reject`, `forecast:rm:approve` + `forbidActAs` |
| `useActionRecommendationConfirmEmpty` | `confirmEmpty` | `POST /forecast/recommendation/confirm-empty`, `forecast:rm:approve` + `forbidActAs` |
| `useRecommendationApprovalPreview` | `recommendation-approval.service.preview` | `POST /purchase/po/recommendation-approval/preview`, `forecast:rm:approve` |
| `useActionRecommendationApprove` | `approve` | `POST /purchase/po/recommendation-approval/approve`, `forecast:rm:approve` + `forbidActAs` |
| T19 and T20 writers (item, supplier, import, sign-off, finalize, rate refresh, Prodev, discontinue, PO, PO command, Kandidat WO, reject follow-up, QC receipt, count, decision) | unchanged services | unchanged routes; only the `onSuccess` / `onCommit` invalidation changed |

## Checklist

1. Authorization (FS01): no screen in this track, so the three UI layers do not apply here; the fe-ui tracks add them.
   Both new keys come from the registry (`packages/shared/src/rbac/permissions.ts:92-93`, `forecastRm.submit`,
   `forecastRm.approve`) and get one RBAC editor scope with `exact` keys only (`permission-scopes.ts:49`). No raw key
   string guards a request; no new super-admin logic.
2. Tokens and session (FS02, FA07): no token, user, or sign-off data goes to Web Storage, a URL, a log, or a query key.
   No added line in the range matches `localStorage`, `sessionStorage`, `console.`, `import.meta.env`, or `fetch(`.
3. Transport (FS07, FS08, FD03, FA02): every call goes through a service and `apiFetch`. The five signed actions pass
   `isCurrent` and `throwOnUnknownOutcome: true`, and parse the answer with the shared Response schema, so an
   unreadable 2xx stays uncertain. No new `fetch`, no per-component refresh, no change to the 401, 403, or 429 handling.
4. Env and bundle (FS05): no new `VITE_*` value.
5. Rendering (FS03): no `dangerouslySetInnerHTML`, no print builder, no `href` or `src` from user data, no `eval`.
6. Redirects (FS04): no redirect target from a search param. The Prodev detail search gains `priority`, parsed per field
   with the shared schema; an invalid value falls back to nothing (`detail-search.schema.ts:31-46`).
7. Errors (FS06): `recommendation.errors.ts` reads `details` only through the shared detail schemas (`safeParse`) and
   returns typed data or null; it renders nothing and never exposes a stack.
8. Client trust and integrity (FF05, FS09, FS10, FS11, FS12):
   - The request bodies carry ids that the client read (unit, fingerprint, `lifecycle_id`, sign-off ids) as
     preconditions, never as an authority: the server checks stage, id, and content under the unit locks (flow.md:105-118).
   - One `idempotency_key` per dialog open (`useRecommendationDialogKey`, ui.md:35, PI3). The optional caller key of
     `useCommandOutcome` keeps that key for every send of the open, also after `RECOMMENDATION_GROUPING_REQUIRED`
     changes the payload. This is safe because a 4xx or 5xx rolls back with no key row (flow.md:123-124), so the resend
     with the chosen grouping runs as a first request and cannot meet `IDEMPOTENCY_CONFLICT`.
   - While an outcome is uncertain, `submit` is blocked (`use-command-outcome.ts:177`), and a resend uses the slot
     attempt with its key and payload (`callerKey: false` on the replay path). Only the listed post-replay codes unlock
     the dialog. A caller without a key keeps the payload key layer (existing tests green).
   - The send check reads the actor and act-as identity (`authScopeFromStore`) and the unit with its lifecycle id at
     each send, so a resend never goes out as another account or for another unit.
   - The Priority write has no key by contract (api.md:77); the row versions guard it.
   - Query keys and search params hold the unit (kind, key, month, year), filters, cursors, and paging only (FS11).
9. Uploads and downloads: none.
10. Dependencies: no `package.json` or `bun.lock` change in the range, so `check:audit` does not apply.

The T19 and T20 changes only add `invalidateRecommendationQueries` (or the Recommendation roots) to existing success
paths. Every changed writer has a refusal test that proves no Recommendation read is fetched again on a failure.

### Coverage (owasp.md)
- Idempotency: checked; one key per dialog open (FS10, PI3), the uncertain state keeps the key and payload (FS12), a resend uses the slot attempt; the server stores the key only with a success (flow.md:121-124). A disabled button is not the guard.
- Race conditions: n/a in the browser; the server guards with the unit locks and the key row (flow.md:105-124). The slot is claimed before the send is queued, so two mounted hooks cannot send one command with two keys.
- N+1: not found; no API call per row or in a loop (FD06). The Sheet uses one infinite query, 50 units a page; the service tests assert the exact call lists (FQ07).
- A01 Access control / API1 / API5 / API7: the backend `requirePerm` is the boundary; route-side "verify after merge" (the be-basis routes). No UI gating in this track. No URL built from user input beyond encoded search params.
- A02 Misconfiguration / API8: n/a; no config, env, or header change.
- A03 Supply chain: no dependency change.
- A04 Cryptography: n/a; `crypto.randomUUID()` makes the key; no secret in the bundle.
- A05 Injection: not found; no HTML rendering, no `eval`; `months` is built from numbers.
- A06 Insecure design / API6: checked; the client sends read ids as preconditions only; the server classifies and refuses.
- A07 Authentication / API2: no change to tokens, refresh, or session.
- A08 Data integrity: checked; answers parsed with the shared Response schemas; error details parsed with the shared detail schemas.
- A09 Logging and alerting: n/a for the web; no `console` call added.
- A10 Exceptional conditions: checked; an unreadable answer or a lost answer stays uncertain (FS12); a refresh failure after a commit shows the saved-but-stale notice, never a failed save.
- API3 Object properties: checked; strict shared request DTOs, no extra fields.
- API4 Resource consumption: checked; the Sheet pages by cursor, 50 a page; the preview and approve bodies hold up to 200 units by contract (413 server-side).
- API9 Inventory: the 7 new client calls match api.md:73-83.
- API10 Third-party APIs: n/a.

## Verification

- `bun run --cwd apps/web test:logic` on the 30 logic test files that fe-basis changed: `Test Files 30 passed (30)`,
  `Tests 682 passed (682)`, exit 0.
- `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/web typecheck`: exit 0.

Findings: none
Remediation: none needed
Re-review: no finding to fix. Scan of the committed range, `bun run check:security -- --base 2ecf8d84b6^ --head HEAD` (exit 0): `security-quality: PASS (71 changed files, 1 security scope(s))`
Status: PASS

## T22 r2 note

The r2 fixes add an optional `beforeSend` check to the identity guard of `apiFetch` (`apps/web/src/lib/api.ts`, ARC scope extension).
It only adds a refusal: the resend after a 401 token refresh stops when the unit or lifecycle of the command changed. The token,
refresh, and redirect flows stay unchanged, and a call without `beforeSend` behaves as before (tests in `src/test/lib/api.outcome.test.ts`).

The r3 fixes keep that check inside the refresh-succeeded branch, so a refused refresh still calls `onAuthFail()`. The sent state
of a command attempt moves into the page slot (`use-command-attempt-slot.ts`, optional `left` field).

The r4 fixes make the owner guard (`beforeSend`) and the slot `left` state opt-in (`ownerGuard`, only the Recommendation signed
commands). Every other caller of `useCommandOutcome` and `apiFetch` keeps the plain guard and the same number of guard calls.
Scan after r4: `security-quality: PASS (71 changed files, 1 security scope(s))` (the count did not change).

Re-review (integration, 2026-12-26, orchestrator ARC): branch head `4774048336`, after the merge phase fixes (combined CODE review r1–r3), the T85 fixes (CODE branch review r1–r7, APPROVED), fix4, fix5, and fix6. `bun run check:security -- --base 09618ab147 --head HEAD`: exit 0, `security-quality: PASS (611 changed files, 2 security scope(s))`. From the T73 merge `5df6da3e8d` to `4774048336` no route file, permission key, or migration changed; each CODE round rated security findings, and none stays open.
