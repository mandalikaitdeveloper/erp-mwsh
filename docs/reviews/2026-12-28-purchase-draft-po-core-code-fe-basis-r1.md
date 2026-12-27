# CODE review — purchase-draft-po-core track fe-basis — round 1

- Reviewed commit: `235226e713` (diff `bf7ec251bb..235226e713`)
- Reviewer: Codex CLI `codex exec -s read-only`, model gpt-6-luna, effort high (detached review worktree, slices in parallel)
- Author: claude:sonnet (Orca dispatches ctx_3aa2b434027c and follow-ups)

## Reply — pu1-febasis-c1-s1

Verdict: REVISE  
Summary: One medium finding remains: the bulk submit outcome hook reports refresh success without waiting for the affected reads. The reviewed code and tests otherwise match the fe-basis scope; I did not run tests or gates.

Findings:
- id: pu1-febasis-c1-s1-F1
  severity: medium
  rule: FS12, DS-M07
  path: apps/web/src/features/purchase/po/use.po-bulk-submit.ts:38
  evidence: `refreshQueryKeys: []` makes `useCommandOutcome` treat its refresh as successful for an empty target list. `onCommit` starts `invalidatePurchaseAndForecast(queryClient)` with `void`, so its result cannot set the outcome to `refresh-failed`. Scenario: the bulk submit commits, then an active PO list refetch fails; the hook can still report success without exposing the required saved-but-stale state.
  fix: Make the post-commit refresh observable by `useCommandOutcome`: provide the affected refresh targets and avoid duplicate refetches between `onCommit` and those targets.

Coverage:
- Idempotency: found — bulk submit uses `useCommandOutcome`; tests cover lost answer and resend with the same key and payload. Scenario checked: two identical requests race; API idempotency behavior is outside this FE diff and is specified for later backend verification.
- Race conditions: not found in FE changes — checked command attempt slot and mutation flow. API-level held-lock and parallel-request tests belong to the later backend track.
- N+1: not found — checked recommendation and PO service calls; service tests assert exact calls, and query functions make one request per page.
- A01 Access control / API1 / API5 / API7: not found in changed FE entry points — no screen or route added. API permission checks are specified in `api.md`; API1, API5, and API7 are backend route concerns not changed here. Tenant isolation: n/a (S09).
- A02 Misconfiguration / API8: n/a — no server configuration, headers, CORS, or route inventory changed.
- A03 Supply chain: n/a — no dependencies changed.
- A04 Cryptography: n/a — no secrets, token storage, or cryptographic code changed.
- A05 Injection: not found — checked rendering in `BlockerStrip` and blocker wrappers; values render as React text. No SQL, redirect, or print builder changed.
- A06 Insecure design / API6: not found in the reviewed FE behavior — checked that the bulk request sends slugs, versions, policy revision, and idempotency key; the server-side business-flow controls are outside this diff.
- A07 Authentication / API2: n/a — no login, refresh, credential, or authentication-route change.
- A08 Data integrity: found — the post-commit refresh reporting gap is F1. No activity-log or persistence code changed in this FE slice.
- A09 Logging and alerting: n/a — no logging or alerting code changed.
- A10 Exceptional conditions: found — F1 covers a failed active refetch after a confirmed bulk commit.
- API3 Object properties: not found in the client request — checked the bulk body and draft service types; no owner, status, or computed total is sent as authority. Backend validation is outside this diff.
- API4 Resource consumption: not found in FE — checked page sizes and request loops; history and totals use 20 rows per page, with no per-row API call.
- API9 Inventory: n/a — no routes or Postman collection changed.
- API10 Third-party APIs: n/a — no third-party response handling changed.

Limitations: I did not run tests or gates, per instruction. The plan contains no fe-basis ledger rows at this reviewed head; the security evidence file reports verification results, but I did not independently reproduce them. Backend route authorization and bulk race behavior remain for their planned backend review.

## Reply — pu1-febasis-c1-s2

Verdict: REVISE

Summary: [Certain] One medium finding remains: the bulk submit hook cannot report a failed refresh after a confirmed submission, and its outcome-layer tests miss required resend and refresh cases.

Findings:
- id: pu1-febasis-c1-s2-F1
  severity: medium
  rule: FS12, FQ08
  path: apps/web/src/features/purchase/po/use.po-bulk-submit.ts:37
  evidence: `refreshQueryKeys: []` gives the outcome layer no reads to refresh or monitor. `onCommit` starts `invalidatePurchaseAndForecast` with `void`, so a failed refresh cannot set `refresh-failed` or expose the saved-but-stale state. The tests at `apps/web/src/test/purchase/po/use.po-bulk-submit.test.tsx:148` cover a lost answer followed by a successful resend, but omit a rejected resend, identity change before resend including an offline send, and refresh failure or pause.
  fix: Let the outcome layer track the required refresh targets and surface its saved-but-stale state. Add the missing FQ08 cases; add the dialog hand-off test when the consumer lands.

Coverage:

```markdown
### Coverage (owasp.md)
- Idempotency: found: the bulk hook uses the outcome layer and retains the same key and payload for resend; FS12 refresh failure handling and required FQ08 paths are incomplete (F1).
- Race conditions: not found: frontend attempt slot permits one command at a time; server locking and parallel-submit behavior are outside this FE track.
- N+1: not found: the changed services issue one request per query; service tests assert exact API calls.
- A01 Access control / API1 / API5 / API7: not found: no screen or route guard changed; documented permission boundaries and slug encoding checked. Tenant isolation is n/a (S09).
- A02 Misconfiguration / API8: n/a: no server configuration, headers, or deployment settings changed.
- A03 Supply chain: n/a: no dependencies changed.
- A04 Cryptography: n/a: no secrets, tokens, or cryptographic code changed.
- A05 Injection: not found: no HTML insertion, URL redirect, SQL, or user-derived header was added; blocker labels render as React text.
- A06 Insecure design / API6: not found: bulk request contains slugs, versions, policy revision, and idempotency key; no client-supplied owner, status, or totals are used as authority.
- A07 Authentication / API2: n/a: authentication and session plumbing were not changed.
- A08 Data integrity: found: confirmed success refresh failure is not represented by the bulk outcome hook (F1).
- A09 Logging and alerting: n/a: no logging or alerting behavior changed.
- A10 Exceptional conditions: found: bulk resend and refresh exception paths lack the required FQ08 coverage (F1).
- API3 Object properties: not found: request and response shapes use `@erp/shared`; bulk request authority fields are not added.
- API4 Resource consumption: not found: the bulk contract caps submissions at 100; pagination uses the documented page sizes. Backend enforcement was not reviewed in this FE slice.
- API9 Inventory: n/a: no public or integration routes changed.
- API10 Third-party APIs: n/a: no third-party API consumption changed.
```

Limitations: I did not run tests or gates, as requested. I checked route permissions against the module API specification; backend route implementation and the later bulk-dialog hand-off are outside this track.

## Reply — pu1-febasis-c1-s3

Verdict: REVISE
Summary: Two required frontend rules remain open. The new shared and badge components use inline prop types, and the bulk outcome hook lacks required failure-path and concurrency tests.

Findings:
- id: pu1-febasis-c1-s3-F1
  severity: high
  rule: FT06
  path: apps/web/src/components/ui/blocker-strip.tsx:20
  evidence: `BlockerStrip` declares props inline as `{ items: readonly BlockerStripItem[] }`. The new `PoPriorityBadge` and `PoSourceBadge` do the same at `po-priority-badge.tsx:6` and `po-source-badge.tsx:6`. FT06 requires a named `Props` type or interface.
  fix: Add a named `Props` type or interface in each component file and use it in the component signature.

- id: pu1-febasis-c1-s3-F2
  severity: medium
  rule: FQ08; FS12; D12–D14
  path: apps/web/src/test/purchase/po/use.po-bulk-submit.test.tsx:139
  evidence: The outcome-hook tests cover success, lost-answer replay, refusal, identity change, and invalidation through line 193. They do not cover a rejected resend, refresh failure, or parallel `submit()` calls proving one request. FQ08 requires the first two paths; the integrity checklist requires a race scenario.
  fix: Add outcome-hook tests for rejected resend, failed refresh after commit, and parallel submits. Add the dialog-to-page hand-off test when the dialog consumer lands.

Coverage:
### Coverage (owasp.md)
- Idempotency: not found: `bulkSubmit` sends the idempotency key, opts into unknown-outcome handling, and the outcome hook resends the same payload with the same key.
- Race conditions: found: `useActionPoBulkSubmit` has no parallel-submit test proving one in-flight request; see F2.
- N+1: not found: the new services make one request per page or command; service tests assert exact calls for history, purchase totals, and bulk submit.
- A01 Access control / API1 / API5 / API7: n/a: this track adds no route or screen; API permission checks are outside the reviewed diff.
- A02 Misconfiguration / API8: n/a: no transport, server, or deployment configuration changes.
- A03 Supply chain: n/a: no dependencies changed.
- A04 Cryptography: n/a: no secrets, credentials, or cryptographic operations changed.
- A05 Injection: not found: rendered blocker values are React text; PO slugs are URL encoded; no HTML, SQL, or user-controlled redirects were added.
- A06 Insecure design / API6: not found: the client sends slugs, versions, policy revision, and idempotency key; it does not send business totals or approval authority.
- A07 Authentication / API2: n/a: authentication and token handling were not changed.
- A08 Data integrity: not found: the client uses the documented bulk command contract and does not locally persist or mutate PO state.
- A09 Logging and alerting: not found: the changed files add no logging. Alerting is n/a because no alerting configuration changed.
- A10 Exceptional conditions: found: the bulk outcome test omits required rejected-resend and refresh-failure cases; see F2.
- API3 Object properties: not found: no owner, role, approval status, or computed total is sent as authority.
- API4 Resource consumption: not found: the new infinite reads use fixed page sizes; bulk submission is bounded by the documented server contract. Server enforcement is outside this diff.
- API9 Inventory: n/a: no public or integration routes changed.
- API10 Third-party APIs: n/a: no third-party API consumption changed.

Limitations: I did not run tests or gates, as requested. Backend route authorization and dialog hand-off behavior are outside this fe-basis diff.

## Dispositions

- s1-F1 and s2-F1 (same defect, medium): ACCEPTED. `refreshQueryKeys: []` plus a `void` invalidation hides a failed refresh. Fix dispatch ctx_6d3133db8985: real refresh targets, no duplicate invalidation.
- s3-F1 (high, FT06): ACCEPTED. `.agents/skills/frontend-dev-flow/references/rules.md:66` requires a named `Props` type. Fix in the same dispatch, every component file of the diff.
- s3-F2 and the test part of s2-F1 (medium, FQ08): ACCEPTED. Add rejected resend, failed refresh, identity change before resend, parallel submit. The dialog hand-off test waits for fe-list T36 (its consumer).
Candidate lessons: an outcome-layer hook with `refreshQueryKeys: []` and a fire-and-forget invalidation cannot report refresh-failed (check at review of every useCommandOutcome caller).
