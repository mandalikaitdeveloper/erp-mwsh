# PLAN review r1 — purchase-payment

- Reviewed commit: 36be24134a
- Plan: docs/plans/2026-12-28-purchase-payment.md
- Reviewer: Codex CLI 0.179.0, model gpt-6-luna, effort high
- Transport: cli, `codex exec -s read-only` in a detached checkout, CODEX_HOME=~/.codex
- Date: 2026-12-28

## Slice pu5-p1-s1 (plan vs README, ui)

```text
Verdict: REVISE  
Summary: The plan maps the listed BRs and ACs to tasks and includes migration, permission, replay, and endpoint-test coverage. **[Certain]** It does not assign or verify the PU4 `Completed` status change that its own dependency note says must be included in payable PO statuses.

Findings:
- id: S1-F1
  severity: high
  rule: BR1; N4
  path: docs/plans/2026-12-28-purchase-payment.md:494–504
  evidence: The dependency note says PU4 adds `Completed` and that it “must join the payable statuses of BR1 and `MUTABLE_ORDERED_PO_STATUSES`.” But BR1 allows only `ORDERED`, `PARTIALLY_RECEIVED`, or `RECEIVED` (README.md:204), and the be-reads track owns no change to the shared payable-status logic; T10’s file list omits `purchase-order.shared.ts` (plan:106), and T10’s verification does not test `Completed`. The dependency is also described as work needed in another slice, leaving this plan’s behavior unowned.
  fix: Assign an owner and task for the PU4 integration or add `Completed` handling to an owned task. Define the merge dependency and verify that `Completed` POs appear in the payment reads and follow the existing payment eligibility rules.

Coverage: Read AGENTS.md, `docs/ai-development-flow.md` (including required lifecycle rules), the feature-plan skill, backend and frontend rule catalogs, the entire Purchase Payment plan, and the Purchase Payment README and ui.md. Checked task fields, BR/AC/AB mapping, ownership, dependencies, migration plan, security and test coverage against the plan and module requirements.

Limitations: Did not run tests or gates, as requested. Source-code behavior beyond the cited plan and module documentation was not independently verified.
```

Disposition S1-F1: Accepted as a stale dependency note, severity medium, no new task. The note is in the payment README (lines 502 and 532), not in the plan. PU4 adds no PO status: PU4 BR3 (tracking-simplify/README.md:252) derives the tracking status `Selesai` on read and keeps the PO status `RECEIVED`. The payable statuses of BR1 stay unchanged. Fix: rewrite both README notes to say so.

## Slice pu5-p1-s2 (plan vs api, data, flow)

```text
Verdict: REVISE  
Summary: The plan covers the API, data, and flow requirements with explicit tasks, ownership, and migration sequencing. One test-verification gap remains for the changed upload endpoint’s authorization checks.

Findings:
- id: S2-F1
  severity: medium
  rule: S01, backend endpoint test requirements
  path: docs/plans/2026-12-28-purchase-payment.md:79
  evidence: T15 verifies upload validation, replay logging, and response shape, but does not name 401 or 403 cases. The upload route retains permission checks, and the backend rules require endpoint tests for 401 and 403 when permissions apply.
  fix: Add explicit T15 verification cases for unauthenticated access (401) and missing category document permission (403), including the applicable permission scope.

Coverage: AGENTS.md; ai-development-flow.md §§5–7; feature-plan skill; backend and frontend rule catalogs; the complete PU5 plan; payment api.md, data.md, and flow.md. Compared contract lock, migrations and CHECK widening, authorization, activity logging, idempotency and races, reminder job behavior, API/FE contract sequence, coverage mapping, ownership, merge order, and task verification against those documents.

Limitations: I did not run tests or gates, inspect source files, or verify repository state, as instructed.
```

Disposition S2-F1: Accepted. T15 (plan line 111) names no 401 or 403 case for the changed upload route.

## Slice pu5-p1-s3 (plan vs notification deltas)

```text
Verdict: REVISE  
Summary: [Certain] T24 covers reminder list and unread-count filtering, but does not verify the required mark-read scope. The notification API delta requires the same filter for mark-read and a 404 when the caller lacks `purchase:payment:read`.

Findings:
- id: S3-F1
  severity: medium
  rule: S05, S09
  path: docs/plans/2026-12-28-purchase-payment.md:119
  evidence: T24 verifies that a token without `purchase:payment:read` “neither lists nor counts reminder rows,” but omits mark-read. The notification API delta says list, count, and mark-read use the same filter, and an out-of-scope reminder mark-read returns 404. The coverage matrix maps AB4 only to T24.
  fix: Add a test that attempts to mark an out-of-scope reminder read and asserts 404, with `read_at` unchanged. Include the test path in T24 Files and Verification.

Coverage: Read AGENTS.md; `docs/ai-development-flow.md` §§5–7; the full feature-plan skill and backend/frontend rule catalogs; the full PU5 plan; all five notification module documents; and the existing notification service, shared schema, bell, and notification-list sources. Checked plan ownership, dependencies, file lists, task fields, notification deltas, and mapped AC/AB/BR coverage.

Limitations: Did not run tests or gates, as instructed.
```

Disposition S3-F1: Accepted. T24 (plan line 120) tests list and count scope only. The notification API delta applies the same filter to mark-read, with 404 out of scope.

## Slice pu5-p1-s4 (plan vs termin-tracking deltas)

```text
Verdict: APPROVED  
Summary: [Certain] The plan covers the PU5 termin-tracking deltas in this slice with tasks and verifications. I found no open high or medium findings.

Findings:
- None.

Coverage: AGENTS.md; `docs/ai-development-flow.md` §§5–7; feature-plan skill and backend/frontend rule catalogs; the full PU5 plan, including tasks T14–T17 and T34–T38, ownership, notes, coverage matrix, and Execution Context; all four listed termin-tracking docs and their PU5 amendments.

Limitations: No tests or gates were run, as requested.
```

No findings.

## Orchestrator note (cross-slice, not a reviewer finding)

PU1 plan uses migration timestamps 20261230000200 and 20261230000300. PU4 proposes 20261231040000. Move the PU5 migrations to 20261231050000, 20261231050100, and 20261231050200 so the three branches do not interleave.

## Result

REVISE: three accepted findings (S1-F1, S2-F1, S3-F1). The doc author fixes them. Round 2 reviews the delta.
