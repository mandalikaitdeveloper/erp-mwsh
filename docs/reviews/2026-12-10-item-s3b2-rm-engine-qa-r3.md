# QA final review r3: item S3b-2 RM engine on items

Reviewed commit: `ab920af10` (delta `04a348e18..ab920af10`: Q3 code fix, Q1 `ui.md`, review records, ledger, QA report rerun)
Stage: CODE (QA final review, team mode), round 3, delta round
Reviewer CLI: Codex CLI 0.172.0, `codex exec -s read-only` · Model: gpt-6-luna · Effort: medium
Previous rounds: `docs/reviews/2026-12-10-item-s3b2-rm-engine-qa-r1.md`, `-qa-r2.md`
Prompt: `/tmp/item-s3b2-rm-engine/qa/qa-r3.prompt`. Delta: `/tmp/item-s3b2-rm-engine/qa/qa-r3.delta.diff` (333 lines). Raw reply: `/tmp/item-s3b2-rm-engine/qa/qa-r3.out`.

## Reply

Verdict: REVISE
Summary: [Certain] Q1 is documented and matches the component’s accessible name. Q3’s cause counts, mixed cases, unreadable SKU handling, and targeted refusal are covered; the QA report still names `218aafe93` as its head instead of the reviewed commit `ab920af10`.

Findings:
- id: F1
  severity: medium
  rule: -
  path: docs/qa/2026-12-10-item-s3b2-rm-engine.md:5
  evidence: The report’s Head commit, rerun section, and sign-off identify `218aafe93`, while this review targets `ab920af10`. The report therefore does not identify the reviewed report revision as its head.
  fix: Update the report’s head and rerun references to identify `ab920af10` as the reviewed commit, while keeping the rerun’s actual code commit distinct.
Coverage: Reviewed the Q3 resolver and added tests, the run-dialog component, the `ui.md` Q1 change, QA rerun API and screen evidence, QA report findings and sign-off, `docs/qa/README.md`, and the plan ledger changes.
Limitations: Did not run tests or gates, per instruction.
## Dispositions (QA)

- F1 (medium, report Head commit `218aafe93` instead of the report commit `ab920af10`): rejected. `docs/qa/template.md:8` says
  "Head commit: the last code commit that QA tested. The report commit is always a later commit (L384)", and
  `docs/lessons/README.md:414` (L384) says "Name the last code commit a QA report tested; the report commit is always a later
  commit." `218aafe93` is the last code commit, and the rerun ran on it (`git rev-parse --short HEAD` = `218aafe93` when the
  processes started). `ab920af10` changes only `docs/qa/` and cannot be the head that QA tested. The S3b-1 report follows the
  same rule (`docs/qa/2026-12-09-item-s3b1-rm-recommendation.md:5`, head `7a35b1b5d`, report commits later). No change.
- The reviewer confirmed Q3 (causes, mixed cases, unreadable SKUs, targeted refusal) and Q1 (accessible name) with no finding.

Candidate lessons: none. The reviewer missed the template rule; the r4 prompt quotes it.
