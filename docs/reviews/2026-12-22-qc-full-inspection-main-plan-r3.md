# QC full inspection on main: PLAN review, round 3

- Reviewed commit: 77cca05d4 (delta from 25e3712b6)
- Reviewer: codex:gpt-6.3-astra, effort high (Orca worker, detached review worktree, read-only)
- Author: claude:claude-opus-5-6
- Verdict: APPROVED (1 low)

| ID | Disposition |
|---|---|
| F1 | Accepted and fixed: all of 0b3b4fa9c belongs to T10 |

## Reply of the reviewer

```text
Verdict: APPROVED
Summary: [Certain] The revision addresses all eight round 2 findings. Both tracks now fork at T5, and BE takes the reset before T8. One low-severity source reference remains inaccurate.

Findings:
- id: F1
  severity: low
  rule: M1
  path: docs/plans/2026-12-22-qc-full-inspection-main.md:114
  evidence: T11 lists “the move part of d6ff2735f and 0b3b4fa9c”. Commit 0b3b4fa9c changes only incoming.full-inspection-count.test.ts at lines 163, 326 and 665. Its three changes cover a missing weight, mixed count validation and the correction hash. None exercises a move.
  fix: Assign all of 0b3b4fa9c to T10. Remove its T11 reference. Keep the moved-order and race cases of 43bff5fc5 in T11.

Coverage: PLAN round 3 at 77cca05d4, delta 25e3712b6..77cca05d4 in docs/plans and docs/reviews. Checked round 2 F1–F8 against the round 1 dispositions and approved design b03a44701. Checked T5–T11 and T15–T20 dependencies, file ownership, skills, verification and hand-off fields. Compared the BR1–20, AC1–48 and AB1–12 map with the README, including BR18, AC35 and AB11. Checked Codebase findings, SOP decisions, api.md, data.md I1–I7, flow.md locks and ui.md permissions and draft states. Used N1–N20 from the replaced plan. Checked source manifests from 92821e287 to dbb21a286, 131d1fa4d, 7807ca501 and 4cab4d055, including the four unfinished web changes. Inspected relevant Prisma, shared schema, API, web, fixture and test changes against main. Checked AGENTS.md, CLAUDE.md, product context, team and O5 rules, feature-plan, both layer catalogs, review, security and auth checklists, DESIGN, testing policy, package scripts and Vitest filters.

### Coverage (owasp.md)
- Idempotency: not found. Checked actor scope, replay, changed hashes, parallel sends and N12 retries with the same key and payload.
- Race conditions: not found. Checked locked writes, I5, T11 move versus correction in both orders and T19 draft reads across lot changes.
- N+1: not found. Checked one-line versus three-line statement counts, batched Purchasing reads and exact apiFetch assertions.
- A01 Access control / API1 / API5 / API7: not found. Checked release and category keys, 401/403/404, the five-role matrix and absence of user-supplied URLs. Tenant isolation n/a under S09.
- A02 Misconfiguration / API8: not found. Checked incomingBodyLimit and the 413 case. No middleware configuration change.
- A03 Supply chain: n/a. No dependency changes.
- A04 Cryptography: n/a. No cryptographic changes.
- A05 Injection: not found. Checked control-character cases for cancellation and correction, tagged SQL and print escaping requirements.
- A06 Insecure design / API6: not found. Checked both order origins, correction with and without replacement, and abuse-case assignments.
- A07 Authentication / API2: not found. Checked malformed tokens, revoked permissions on replay and account changes before resend.
- A08 Data integrity: not found. Checked additive fields, reset ancestry, I7, main stock fixtures, FG validation, audit detail and exclusion of staging unit conversions.
- A09 Logging and alerting: not found. Checked one sanitized activity record, stored reasons and no second log on replay. No alerting change.
- A10 Exceptional conditions: not found. Checked stale corrections, moved HOLD, missing forms, failed reads and recovery of an uncertain save.
- API3 Object properties: not found. Checked strict move input and server control of actor, quantities and BA number.
- API4 Resource consumption: not found. Checked 500/501 KG boxes, missing weights, reason length and request size.
- API9 Inventory: not found. Checked the application route and T23 Postman validation.
- API10 Third-party APIs: n/a. No new external API calls.

Limitations: Read-only static PLAN delta review. No tests, gates, browser or database runs. team:whoami could not reach origin/main, so I used the local origin/main team record. Design approval stands. A10 and pending execution fields remain for the start bundle or execution.
```
