# PLAN review r1 — purchase-draft-po-core

- Reviewed commit: 39c1eeb20d
- Plan: docs/plans/2026-12-28-purchase-draft-po-core.md
- Reviewer: Codex CLI 0.179.0, model gpt-6-luna, effort high
- Transport: cli, `codex exec -s read-only` in a detached checkout, CODEX_HOME=~/.codex
- Date: 2026-12-28

## Slice pu1-p1-s1 (plan vs README, ui)

```text
Verdict: REVISE  
Summary: [Certain] The plan does not fully cover the agreed bulk-submit retry behavior. T29’s verification checks idempotency outcomes, but does not verify replaying the same request after a lost response returns the stored first result.

Findings:
- id: S1-F1
  severity: medium
  rule: S11
  path: docs/plans/2026-12-28-purchase-draft-po-core.md: T29
  evidence: T29 verifies same-key replay and key conflict outcomes, but omits the UI’s lost-answer flow: retrying the same request with the same key must replay the stored first result (ui.md, “Ajukan dialog (bulk submit)”).
  fix: Add a T29 test case that simulates a lost response, retries with the same idempotency key, and asserts the original stored result is returned without resubmitting drafts.

Coverage: AGENTS.md; ai-development-flow.md; feature-plan skill and plan-checks; backend and frontend rule catalogs; the full plan and the README.md and ui.md requirements relevant to this slice, including BR/AC coverage, screen elements, permissions, and loading decisions.  
Limitations: I did not run tests or gates, as requested.
```

Disposition S1-F1: Rejected with evidence. The lost-answer flow is already verified on both sides. T38 (plan line 137) tests that "Kirim Ulang" sends the same `idempotency_key` (AC15). T28 (plan line 127) tests that the same key and body return the stored result with `replayed: true` and one effect per draft. A route-level copy of that case adds no new behavior.

## Slice pu1-p1-s2 (plan vs api, data, flow)

```text
Verdict: REVISE  
Summary: The plan covers the slice’s API, data, and flow requirements, including contract ordering, migration rehearsal, route permissions, and function-level merge ownership. One concurrent idempotency case remains unverified.

Findings:
- id: S2-F1
  severity: medium
  rule: S11
  path: docs/plans/2026-12-28-purchase-draft-po-core.md:126
  evidence: T28 tests two identical bulk requests in parallel and tests a different body with the same key separately. It does not test concurrent requests with the same key and different bodies. Both can pass the initial “no stored bulk row” read and begin submitting drafts before one bulk-row insert loses the unique-key race. The API contract requires a different body for the same key to return `IDEMPOTENCY_CONFLICT`.
  fix: Add a concurrent same-key, different-body race case to T28. Specify and verify that the losing request returns `IDEMPOTENCY_CONFLICT` without applying effects from its body.

Coverage: Read AGENTS.md; `docs/ai-development-flow.md` §§5–7; `feature-plan/SKILL.md`; backend and frontend rule catalogs; the complete plan and the complete `api.md`, `data.md`, and `flow.md`. Checked plan mappings, task ownership and dependencies, migrations, contract details, verification coverage, permissions, idempotency, and relevant security and integrity rules.

Limitations: No tests, gates, or Git commands were run, as requested.
```

Disposition S2-F1: Accepted as a design gap, not only a test gap. flow.md:92-111 reads the bulk row, runs the draft loop, and inserts the bulk row last. A concurrent request with the same key and another body passes the first read and submits drafts of its own body before its bulk insert meets P2002. The API contract says it must get 409 `IDEMPOTENCY_CONFLICT` without effects. Fix: claim the key with `request_hash` before any draft effect, and compare with `assertSameRequest` (`apps/api/src/lib/idempotency.ts`). Then add the concurrent same-key, different-body case to T28.

## Slice pu1-p1-s3 (plan vs neighbor deltas)

```text
Verdict: REVISE  
Summary: T48 does not verify the documented access path for a Manager SC who has `forecast:rm:approve` but not `forecast:rm:submit`. That leaves a required permission case unproven.

Findings:
- id: S3-F1
  severity: medium
  rule: FS01
  path: docs/plans/2026-12-28-purchase-draft-po-core.md:147
  evidence: T48 verifies that the tab appears with `forecast:rm:submit` and is hidden without `forecast:rm:submit` and `forecast:rm:approve`, but does not verify the approve-only case. The neighbor API doc says the purchase totals endpoint accepts either permission (`docs/modules/forecast/recommendation-approval/api.md`, “GET … purchase-totals” row); its README identifies Manager SC as an approver.
  fix: Add a T48 test proving the tab loads for a user with `forecast:rm:approve` alone, and remains hidden when neither key is present.

Coverage: Read AGENTS.md; `docs/ai-development-flow.md` §§5–7; feature-plan skill task rules; backend and frontend rule catalogs; the full PU1 plan; the five named neighbor files, including their PU1 change sections. Checked plan tasks T19–T21, T28–T29, T32–T33, T47–T48, T63, shared-file ownership and merge notes, and the relevant permission contract.

Limitations: Did not run tests or gates, per instruction.
```

Disposition S3-F1: Accepted. The purchase-totals endpoint accepts `forecast:rm:submit` or `forecast:rm:approve`. T48 (plan line 147) does not test the approve-only user (Manager SC).

## Result

REVISE: two accepted medium findings (S2-F1, S3-F1); S1-F1 rejected with evidence. The doc author fixes them. Round 2 reviews the delta.
