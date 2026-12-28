# CODE review — purchase-tracking-delivery track fe-list — round 1

- Reviewed commit: `f1d92f2dd3` (diff `4e5fca2f52..f1d92f2dd3`)
- Reviewer: Codex CLI `codex exec -s read-only`, model gpt-6-luna, effort high (detached review worktree, slices in parallel)
- Author: claude:sonnet (Orca dispatch ctx_7afc6077b6de and follow-ups)

## Reply — pu4-felist-c1-s1

Verdict: APPROVED  
Summary: [Certain] The reviewed FE list changes match the documented read-only scope and preserve URL-driven filters, feed states, and list loading behavior. The known permission-check gap is a low-severity UX issue; destination routes remain responsible for authorization.

Findings:
- id: pu4-felist-c1-s1-F1
  severity: low
  rule: FS01
  path: apps/web/src/features/purchase/tracking/components/tracking-next-action.tsx:17
  evidence: The action button renders for every `next_action`; lines 24–27 link to PO Delivery or PO screens without checking the viewer’s permission for that destination. A user without that key sees an action that leads to an authorization denial.
  fix: Use `usePermissions()` to hide each action when the viewer lacks its destination key. Keep destination route and backend checks authoritative.

Coverage:  
### Coverage (owasp.md)
- Idempotency: n/a: the reviewed list changes add no mutation.
- Race conditions: n/a: the reviewed list changes add no mutation.
- N+1: not found: checked list components and feed hooks; no API call per row or loop.
- A01 Access control / API1 / API5 / API7: found: action buttons do not check destination permission; no object mutation or user-supplied URL was added. Route/backend authorization remains outside this FE track.
- A02 Misconfiguration / API8: n/a: no server configuration or route inventory changes.
- A03 Supply chain: n/a: no dependency changes.
- A04 Cryptography: n/a: no credential, token, or cryptographic changes.
- A05 Injection: not found: checked focused TSX for raw HTML, eval, dynamic URLs, and user text; no unsafe rendering found.
- A06 Insecure design / API6: not found: checked cards and URL filters; no new sensitive business flow or client authority.
- A07 Authentication / API2: n/a: no authentication or session changes.
- A08 Data integrity: n/a: no writes or mutation controls added.
- A09 Logging and alerting: n/a: no logging or alerting changes.
- A10 Exceptional conditions: not found: checked list loading, error, empty, and terminal authorization states; no stack trace or internal error text exposed.
- API3 Object properties: n/a: no request body or response contract changes.
- API4 Resource consumption: not found: checked feed hooks and list components; no per-row calls or unbounded client loop found.
- API9 Inventory: n/a: no public routes or integrations changed.
- API10 Third-party APIs: n/a: no third-party API consumption added.

Limitations: Did not run tests or gates, as instructed.

## Reply — pu4-felist-c1-s2

Verdict: APPROVED  
Summary: No high or medium findings are open. The next-action links lack target-permission-aware visibility, which is a low-impact UX issue; the target pages remain the authorization boundary.

Findings:
- id: pu4-felist-c1-s2-F1
  severity: low
  rule: FS01
  path: apps/web/src/features/purchase/tracking/components/tracking-next-action.tsx:175
  evidence: `TrackingNextAction` renders the server-provided action as a link without checking the target permission. A reader without the delivery or PO order key can see an action and reach a target page that denies access. The UI spec says the target page checks its own key.
  fix: Hide each action when the user lacks the target permission, if this UX improvement is in scope.

Coverage: Read the requested repository instructions, product context, tracking-simplify docs, full plan including fe-list ownership and ledger rows, diff, changed files, test policy, review skills, design rules, and security evidence. Compared the tests’ Given/Then behavior for the covered ACs against the README and UI spec.

### Coverage (owasp.md)
- Idempotency: n/a: no mutation or idempotency flow changed.
- Race conditions: n/a: no state-changing operation changed.
- N+1: not found: checked the list rendering and feed usage; no API call occurs per row or in a loop.
- A01 Access control / API1 / API5 / API7: found: the next-action link visibility does not check its target permission (low UX finding); no route or backend authorization change is in this track. User-provided URLs and redirects are not added.
- A02 Misconfiguration / API8: n/a: no configuration, headers, or route exposure changed.
- A03 Supply chain: n/a: no dependency changed.
- A04 Cryptography: n/a: no secret, token, or cryptographic handling changed.
- A05 Injection: not found: checked the changed rendering paths; no raw HTML, eval, user-built URL, or HTML builder was added.
- A06 Insecure design / API6: n/a: no business mutation or sensitive business flow changed.
- A07 Authentication / API2: n/a: no authentication flow changed.
- A08 Data integrity: n/a: no mutation or persisted history changed.
- A09 Logging and alerting: n/a: no logging or alerting path changed.
- A10 Exceptional conditions: not found: checked loading, retry, and terminal 401/403/404 UI behavior; terminal errors hide cached rows and counts.
- API3 Object properties: n/a: no request body or response contract changed.
- API4 Resource consumption: n/a: no endpoint or request limits changed.
- API9 Inventory: n/a: no public or integration route changed.
- API10 Third-party APIs: n/a: no third-party API consumption changed.

Limitations: Tests and gates were not run, as instructed. Backend route permission enforcement was outside T18/T19 and remains unverified by this slice.

## Dispositions

- s1-F1 and s2-F1 (same defect, low, FS01): ACCEPTED as a low. The next-action link ignores the destination permission; fix dispatch ctx_a811502433ca hides it without the destination read key. No new round (low only; the whole-branch CODE review covers the fix).
Candidate lessons: none.
