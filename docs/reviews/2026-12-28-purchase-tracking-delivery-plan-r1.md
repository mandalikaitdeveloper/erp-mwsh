# PLAN review r1 — purchase-tracking-delivery

- Reviewed commit: e883dbf7ae
- Plan: docs/plans/2026-12-28-purchase-tracking-delivery.md
- Reviewer: Codex CLI 0.179.0, model gpt-6-luna, effort high
- Transport: cli, `codex exec -s read-only` in a detached checkout, CODEX_HOME=~/.codex
- Date: 2026-12-28

## Slice pu4-p1-s1 (plan vs README, ui)

```text
Verdict: APPROVED  
Summary: [Certain] The plan maps BR1–BR24 and AC1–AC35 to implementation tasks and verification. Its contract-first ordering, track ownership, migration checks, and QA coverage align with the reviewed requirements and screens.

Findings:
- None.

Coverage: Read AGENTS.md; ai-development-flow.md §§5–7; feature-plan task rules; backend and frontend rule catalogs; the full plan; and the full README.md and ui.md. Checked task ownership, dependencies, contract sequencing, BR/AC mapping, security cases, migration approach, and planned verification.

Limitations: Did not inspect implementation source files or run tests or gates, as requested for this plan review.
```

## Slice pu4-p1-s2 (plan vs api, data, flow)

```text
Verdict: REVISE  
Summary: [Certain] The plan covers the API, data, and flow requirements with explicit owners and verification. One migration test gap remains: the backfill’s four eligible PO statuses are not each named in test coverage.

Findings:
- id: S2-F1
  severity: medium
  rule: D13
  path: docs/plans/2026-12-28-purchase-tracking-delivery.md:68
  evidence: T11 lists backfill cases for an amended PO, a PO with null ETA, and a draft PO, but does not name cases for `ORDERED`, `PARTIALLY_RECEIVED`, `RECEIVED`, and `CANCELLED`. The migration explicitly includes all four statuses in `data.md` → Migration shape, step 2. A status predicate error could therefore pass the listed cases.
  fix: Add migration test cases covering each eligible status and verify each qualifying PO gets exactly one preserved ETA row.

Coverage: Read AGENTS.md, `docs/ai-development-flow.md` §§5–7, `feature-plan/SKILL.md`, both backend and frontend rule catalogs, the complete plan, and the complete `api.md`, `data.md`, and `flow.md`. Checked task coverage, ownership, dependency and merge order, migration shape, contract behavior, and stated security and test coverage.  
Limitations: I did not run tests or gates. I did not independently inspect every source file cited by the plan.
```

Disposition S2-F1: Accepted. data.md:115 (Migration shape step 2) backfills POs in `ORDERED`, `PARTIALLY_RECEIVED`, `RECEIVED`, and `CANCELLED`. Plan T11 (plan line 84) names only an amended PO, a null-ETA PO, and a draft PO. Add one backfill case per eligible status, each with exactly one preserved row.

## Result

REVISE: one medium finding (S2-F1). The doc author fixes it. Round 2 reviews the delta.
