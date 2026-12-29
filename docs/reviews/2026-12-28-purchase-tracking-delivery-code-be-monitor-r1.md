# CODE review r1 — purchase-tracking-delivery be-monitor

- Reviewed commit: `1ea81a5a6f` (diff `d293fa81dc..1ea81a5a6f`)
- Reviewer: Codex CLI `codex exec -s read-only`, model gpt-6-luna, effort high (detached review worktree, slices in parallel)
- Author: claude:sonnet (Orca worker)

## Reply — pu4-bemon-c1-s1

Verdict: REVISE  
Summary: The monitor and detail QC aggregations include lots from cancelled incomings, although the data rules require excluding them. Those lots can keep a PO out of `COMPLETED` and inflate its QC quantities.

Findings:
- id: pu4-bemon-c1-s1-F1
  severity: medium
  rule: BR3, BR15
  path: apps/api/src/modules/application/purchase/tracking/tracking-monitor.shared.ts:113
  evidence: `qc_facts` aggregates `qc_lots` by PO item without joining `qc_incomings` or excluding cancelled incomings. The detail helper at `tracking-monitor.shared.ts:278-281` has the same omission. The data rules specify QC quantities from lots “of incomings that are not cancelled” (`docs/modules/purchase/tracking-simplify/data.md`, Read calculations). A cancelled incoming with a lot whose `hold_qty > 0` can therefore prevent `COMPLETED`; its quantities can also appear in the detail.
  fix: Join lots through their incoming and exclude cancelled incomings in both QC aggregations. Add list and detail cases proving cancelled incoming lots do not affect status or QC quantities.

Coverage: Read AGENTS.md, CLAUDE.md, product context, all tracking-simplify module docs, the full plan, the listed source and test files, the saved diff, and the be-monitor security evidence. Applied the backend rules index, backend code-review, backend security-review, backend-auth, and testing-policy guidance. Checked idempotency, race conditions, and N+1 for the read-only track; checked route authorization and scope evidence in the service and security report. OWASP coverage reviewed from the security report: idempotency—n/a, read-only; race conditions—not found, snapshot; N+1—not found, bounded batched reads; A01/API1/API5—not found, scoped reads and auth tests; A03—n/a, no dependency change; A05—not found, tagged SQL and bound values; API3—not found, read-only optional response fields; API4—not found, bounded page window; other lines—n/a per the report, no config, auth flow, upload, or third-party call changed.

Limitations: No tests or gates were run, as instructed. The supplied security evidence records the worker’s verification.

## Reply — pu4-bemon-c1-s2

Verdict: APPROVED  
Summary: No high or medium findings remain. The monitoring reads preserve category scope, derive their response fields server-side, and use bounded, batched reads.

Findings:
- None.

Coverage:
- Idempotency: n/a — this track changes reads only; no stock, money, or document POST.
- Race conditions: not found — reviewed the list and detail read paths and snapshot tests; no state transition is added.
- N+1: not found — reviewed the monitor statement, grouped QC and in-transit reads, and `tracking.quantity-flag.test.ts` query-count coverage.
- A01 Access control / API1 / API5 / API7: not found — reviewed scoped list/detail paths, route tests, and security evidence; no user-supplied URL is fetched.
- A02 Misconfiguration / API8: n/a — no body limits, CORS, security headers, or route inventory changes.
- A03 Supply chain: n/a — no dependency changes.
- A04 Cryptography: n/a — no secrets, credentials, or authentication implementation changes.
- A05 Injection: not found — reviewed the monitor SQL; values are bound and raw SQL uses tagged templates.
- A06 Insecure design / API6: not found — reviewed server-derived statuses and indicators, read-only QC quantities, and abuse-case evidence; no sensitive business flow is added.
- A07 Authentication / API2: n/a — no authentication flow changes.
- A08 Data integrity: not found — reviewed read paths and tests; no mutation or history-write path is added.
- A09 Logging and alerting: n/a — no mutation or logging changes.
- A10 Exceptional conditions: not found — reviewed the scoped 404 paths and monitor mapping; no client-facing internal error text was identified.
- API3 Object properties: not found — reviewed the response mapping and detail/list tests; new values are derived from scoped records.
- API4 Resource consumption: not found — reviewed paging, the single-statement cards and rows, and batched page hydration.
- API9 Inventory: n/a — no route or deployed-surface changes.
- API10 Third-party APIs: n/a — no third-party calls.

Limitations: Did not run tests or gates, as instructed.

## Dispositions

- pu4-bemon-c1-s1-F1 (medium): accepted. Fix dispatched to ctx_f3544ae3d553 (join lots through incomings, exclude cancelled, list and detail cases). Delta round r2 follows the fix.
- Slice 2 first run refused (no verdict); rerun APPROVED with 0 findings.
