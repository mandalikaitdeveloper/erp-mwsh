# CODE review finish (lessons delta) — erp-sso-provider

- Reviewer: Codex CLI 0.169.0, model gpt-6-luna, effort medium, `codex exec -s read-only`
- Scope: docs/lessons L166–L169 added after the approved branch review

## Round 1

Verdict: REVISE
Summary: [Certain] L167–L169 are supported by the cited review records and the current scanner, lock, transport, and test files. L166 incorrectly says the worker spec forbids launching a reviewer; the cited review says that restriction comes from the workflow.

Findings:
- id: F1
  severity: medium
  rule: -
  path: docs/lessons/L166-worker-spec-not-enforced.md:10
  evidence: The cited r2 review says the worker’s own review was outside the flow because only the orchestrator launches reviewers. The current worker spec forbids `git checkout` and piped test commands, but does not forbid launching a reviewer.
  fix: Replace “The spec forbids all three” with the correct source of each restriction. Cite evidence for the `git checkout` and piped gate incidents, or remove those claims if no evidence is available.

Coverage: Checked the saved delta, cited CODE and DESIGN review records, worker spec, revocation scanner and call sites, account lock and race tests, SSRF transport implementation and tests, and lesson index rows.
Limitations: Did not run Git or tests. The `/tmp` worker transcripts were not available as cited review evidence.

Disposition: F1 accepted; L166 names the flow as the source of the reviewer rule and cites evidence for each incident.

## Round 2 (aa70cc346)

Verdict: APPROVED
Summary: [Certain] F1 is fixed: the lesson attributes the reviewer restriction to the flow and review prompt, and says the worker spec does not state it. The delta adds no defect I found.

Findings:
- None.

Coverage: Checked the delta, L166, the cited round-2 review, the plan ledger entries for the reviewer launch and piped gate, the worker spec, and the flow and review prompt rules.
Limitations: Could not independently inspect the referenced Orca run, dispatch, or permission prompt records.

## Result

APPROVED at round 2.
