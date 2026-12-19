# Item S12b — QA final review r2

Reviewed SHA: a7271dc32 · codex gpt-6-luna high · Verdict: REVISE (administrative; all accepted and fixed in the next commit)

Verdict: REVISE  
Summary: **[Certain]** F1, F2, F4, and F7 from r1 appear addressed in the reviewed documents. F3 and parts of F5–F6 remain: the QA report still has stale head and pending sign-off fields, and the white-box/ledger records do not fully match the completed work.

Findings:
- id: F1
  severity: medium
  rule: L384
  path: docs/qa/2026-12-18-item-s12b.md:5
  evidence: The report names head `f69909387` and code head `a253ca504`, while the reviewed commit is `a7271dc32`; its black-box run also still names `f69909387` at line 31. The report says `Result: PENDING` and `Sign-off: pending` at line 6 despite team mode; the QA README reserves PENDING for solo mode.
  fix: Update the report’s head and run commit to the verified commit, then record the QA result and named, dated sign-off after this review is approved.
- id: F2
  severity: medium
  rule: L508
  path: docs/qa/2026-12-18-item-s12b.md:67
  evidence: WB13 lists `packages/shared/src/rbac/permissions.ts` without a line number. WB10 still describes the positive control as “the inventory folder” without a precise path, and its note refers to a wider scan result without citing the report or evidence path with a line.
  fix: Add exact `path:line` locations and precise evidence paths to the affected white-box entries.
- id: F3
  severity: medium
  rule: T31, L531
  path: docs/plans/2026-12-18-item-s12b-removal.md:190
  evidence: The ledger ends with the whole-branch CODE review. It has no `self-review QA` row or `qa` stage row recording the QA report and result, though T31 requires the self-review row and the flow requires the QA stage.
  fix: Add the QA self-review and QA stage ledger rows when recording the final review and sign-off.
- id: F4
  severity: low
  rule: L508
  path: docs/qa/2026-12-18-item-s12b.md:59
  evidence: WB1 cites `:11`, `:35`, `:76`, and `:138` in a test path, but does not give the full `path:line` for each location. This leaves the code locations ambiguous under the QA README’s evidence format.
  fix: Write the full test file path for each cited line.
- id: F5
  severity: low
  rule: -
  path: docs/qa/2026-12-18-item-s12b.md:48
  evidence: Screenshot references still use abbreviated filename ranges such as `BB13a–e.png` and `BB14a–c.png`; they do not identify each screenshot by its full filename.
  fix: List each screenshot filename in full and format each as a complete code span.

Coverage: Read the r1 QA review and dispositions, the whole-branch CODE review, QA report and README, plan Execution Context and ledger, and item release BR14, AB4, and Rollout notes. F1 from r1 is addressed by the CODE review record; F2 is accepted in part and reflected in BR14 and N8; F4’s evidence paths now point to `.design-board/qa/item-s12b/`; F7’s route list and AB4 status are updated. The QA report also adds WB11–WB13 for the route move, LEGACY transfer refusal, and shared permission registry.
Limitations: I did not run git, tests, or runtime checks. I could not independently confirm the reviewed checkout’s commit identity or inspect ignored QA evidence and screenshots.