# CODE review r1 — flaky-races-focus

- Reviewer: codex gpt-6-luna high, through an Orca worker (dispatch ctx_4b7ade549518) in the detached review worktree `../ERP-FLAMBOYAN-flaky-review`; `git status` empty after the review. The CLI reviewer could not run: the `~/.codex` login was revoked (401); the user chose Orca.
- Reviewed commit: f13c0a924
- Prompt: /tmp/flaky-races-focus/review/code-r1-orca.spec

Verdict: REVISE
Summary: [Certain] T1 scopes all seven lock reads to the current database, and the LEFT JOIN probes still preserve zero-lock key rows. [Certain] T2 waits for moved focus targets and retains the bare assertion where focus must stay; the new T3 guard has an easy false pass, and the recorded count includes one assertion that must stay.

Findings:
- id: F1
  severity: medium
  rule: T03
  path: apps/api/src/test/conventions/pg-locks-scope.test.ts:14
  evidence: SCOPED accepts any occurrence of `current_database()` in a SQL literal, regardless of SQL comments or whether it scopes the pg_locks relation. For example, `SELECT 1 FROM pg_locks -- current_database()` has an unscoped read but passes the regex; the positive and negative controls do not cover this case.
  fix: Strip SQL comments before classification and verify that the database or pid predicate actually restricts the pg_locks read; add the comment case as an unscoped control.
- id: F2
  severity: low
  rule: T05
  path: docs/plans/2027-01-02-flaky-races-focus.md:17
  evidence: Design 4 includes hold-action-dialog.test.tsx:475 in the nine additional focus assertions, but Ledger says this was a mistaken plan entry and restored because focus must stay. Record says nine more asserts had the same form and T2 waits in ten asserts; the actual changed targets are eight additional bare assertions plus the original AC14 assertion. L711 lines 12 and 16 repeat the nine-more count.
  fix: Correct the plan and Record counts and clarify L711 to count only the assertions whose focus moves after errors.

Coverage: Checked required files AGENTS.md, CLAUDE.md, docs/product-context.md, the complete Bug plan and Record, every changed file in the provided diff, the focus hook and touched assertions, backend/frontend rule catalogs, the testing policy, the relevant review/auth checklists, integrity guidance, and .agents/skills/backend-dev-flow/references/rules/owasp.md. T1: seven pg_locks reads use current_database() via pg_stat_activity; both LEFT JOIN probes retain one grouped unnest row when no matching scoped lock exists. T2: the moved focus assertions wait after validation/refusal; the stale-version focus-stays assertion remains bare. T3: positive controls recognize supported forms and controls reject ordinary unscoped and correlated-pid-only examples, but the SQL-comment false pass remains. N+1: n/a, no application query or service change. Idempotency: n/a, no mutation endpoint or form behavior change.

### Coverage (owasp.md)
- Idempotency: n/a: test-only lock probes and focus assertions; no stock, money, or document posting path.
- Race conditions: not found: checked the seven scoped pg_locks reads and unchanged test assertions; this change changes probes only.
- N+1: n/a: no application query or API service change.
- A01 Access control / API1 / API5 / API7: n/a: no routes, authorization, or outbound calls changed.
- A02 Misconfiguration / API8: n/a: no runtime configuration or deployed surface changed.
- A03 Supply chain: n/a: no dependencies changed.
- A04 Cryptography: n/a: no secrets or credential handling changed.
- A05 Injection: not found: reviewed added SQL; interpolations remain tagged templates, and the scanner issue is test classifier logic.
- A06 Insecure design / API6: n/a: no business flow changed.
- A07 Authentication / API2: n/a: no authentication code changed.
- A08 Data integrity: n/a: no production mutation or history path changed.
- A09 Logging and alerting: n/a: no logging or alert behavior changed.
- A10 Exceptional conditions: n/a: no production error handling changed.
- API3 Object properties: n/a: no API request or response contract changed.
- API4 Resource consumption: n/a: no request or resource limit changed.
- API9 Inventory: n/a: no route or integration surface changed.
- API10 Third-party APIs: n/a: no third-party response handling changed.

Limitations: Tests and gates were not run as instructed. I relied on the plan Ledger for execution evidence and did not inspect its external /tmp logs; the provided diff and current worktree were available, so no git limitation blocks this review.

## Dispositions

- F1 accepted: fix dispatch to the T3 owner (BE).
- F2 accepted: the plan Design 4, the Record, and L711 now count the target of the flake plus eight more asserts; line 475 is named as a focus that must stay.
