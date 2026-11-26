# DESIGN+PLAN review r1 — golden fixtures (#431)

Reviewed commit: `8d6168f79` · Reviewer: Codex CLI via Orca worker, model `gpt-6-luna`, effort
`high` · Author: Claude Code (claude-opus-5.5) · Stage: DESIGN+PLAN (Standard) · Round 1 of cap 2

## Reply

Verdict: REVISE
Summary: The approved calculation examples AC1–AC13 recompute correctly in the documented operation order. Three design gaps remain: shell injection through interpolated labels, unverified stored rounding, and an inconsistency for newly added cases.

Findings:
- id: F1
  severity: high
  rule: -
  path: docs/plans/2026-11-26-golden-fixtures-forecast-safety-stock.md:79-80
  evidence: N5 specifies passing labels as a single-quoted inline shell argument. A PR label containing an apostrophe and shell syntax can break that quoting if the workflow interpolates the label JSON into the command, enabling code execution in the base-checkout runner.
  fix: Pass the serialized labels through an environment variable and quote the variable expansion, or pass labels through stdin. Add a hostile-label case to the workflow or script invocation verification.
- id: F2
  severity: medium
  rule: BR8 / AC2, AC3, AC5, AC10, AC13
  path: docs/architecture/0019-golden-fixtures.md:45-49
  evidence: The runner explicitly does not compare stored values. T8 verifies the pure calculation cases, while T7 only requires existing run tests to pass unchanged. Thus the stored values such as 20.625 → 20.63 and 293.30999999999995 → 293.31 are documentation only; no planned test asserts the PostgreSQL numeric(18,2) conversion at these boundaries.
  fix: Add an assertion that exercises and verifies the actual storage conversion for representative half-cent and allocation values, or narrow BR8/AC claims so they do not imply verified stored outputs.
- id: F3
  severity: medium
  rule: BR15a / Q6
  path: docs/architecture/0019-golden-fixtures.md:31-35,55-60
  evidence: The fixture schema says a first approval has change_reason null, and the diff-check decision says a new case passes. BR15a and Q6 instead require each added or changed case to have a new change_reason and approved_on. A newly added case therefore passes without the recorded reason required by the rule.
  fix: Clarify whether BR15a applies only to edits of existing cases or also additions; align the schema, checker behavior, ACs, and Q6 wording, then add a verification case for that policy.

Coverage: Reviewed AGENTS.md, CLAUDE.md, product context, ADR 0019, the complete plan, all named formula/allocation/run/prodev test/schema/workflow sources, test-parallel.ts path handling, A09, testing rules, testing policy, and flow §5/§7. Recomputed AC1–AC13 with IEEE 754 operation order and checked the stated stored conversions; the numeric values themselves are correct.
Limitations: Read-only review only; no tests, gates, or CI workflow execution were run. The proposed workflow step does not exist at this commit, so F1 assesses the invocation specified by the plan.

## Dispositions

- F1 accepted. ADR 0019 Decision 7 and plan N5: labels, SHAs, and refs reach the step only through
  `env:`; the script reads labels with `--labels-env`. T10 adds a hostile-label case; T11 checks that
  no `${{` appears inside the new `run:` block.
- F2 accepted. ADR 0019 Decision 4a: a storage test calls the exported `processRunChunk`
  (`forecast.run.shared.ts:304`) on the test database and compares the written rows with each
  case's `stored` values (plan T8, N6).
- F3 accepted. BR15a (user-approved) covers added cases; the ADR was wrong. `change_reason` is a
  non-empty text for every case; a new case with an empty reason fails `check:golden` (T10).

Candidate lessons: F1 → existing practice (GitHub script-injection guidance); recorded in ADR 0019,
no new lesson. F3 → ADR text drifted from an approved BR; fixed, no repeat pattern yet.
