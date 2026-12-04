# CODE review r1 — hotfix CI test fixes

Reviewed commit: 9e3fd5c88 (delta a01645218..HEAD plus the three staging cherry-picks)
Reviewer: Codex CLI 0.172.0, gpt-6-luna, effort medium, `codex exec -s read-only` (second account)

Verdict: APPROVED
Summary: [Certain] Filter `search` matches the test RM’s barcode through `buildRMWhere`, and `resolveRMExportRows` uses that filter for CSV export. `total === 1` confirms the scoped export contains exactly one row; the test still checks a valid RM round-trip.

Findings:
- None.

Coverage: Read the delta, RM query and export code, round-trip test and fixture, benchmark test reset, QC incoming S3 fake, forecast-group AC21 references, and L389 against the lessons skill. The barcode is set by `createTestRM`; the assertion still requires zero invalid rows. Scoping could hide a production round-trip bug involving other RMs, but that risk is low: this test checks one RM’s round-trip, while its previous unscoped export mixed in unrelated database rows.
Limitations: Did not run Git or tests as requested. The supplied delta contains only the RM test and L389 changes, so I could inspect the three earlier cherry-picked files but could not compare their patches against staging for fidelity.

## Dispositions

No findings. Cherry-pick fidelity: `git cherry-pick -x` applied each staging commit without conflict.
