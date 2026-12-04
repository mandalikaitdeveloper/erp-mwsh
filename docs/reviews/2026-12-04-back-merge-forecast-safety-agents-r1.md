Reviewed SHA: 46b329a9c · Reviewer: codex:gpt-6-luna (effort medium, codex exec -s read-only) · Stage: DESIGN (workflow docs on back-merge) · Round 1

Verdict: REVISE
Summary: [Certain] The condensed rule drops the explicit viewport-size requirement and uses a 23-word instruction sentence, exceeding the 20-word limit. [Certain] The L421 README row appears after the table’s closing notes, so it does not follow the neighboring lesson-row format.

Findings:
- id: F1
  severity: medium
  rule: -
  path: AGENTS.md:326
  evidence: “same … viewport” replaces “viewport size,” dropping the explicit requirement to use the same viewport size.
  fix: Restore “viewport size.”
- id: F2
  severity: medium
  rule: ASD-STE100 §6
  path: AGENTS.md:327
  evidence: The instruction sentence has 23 words: “Add one pair … as images.”
  fix: Split it into separate instructions of no more than 20 words each.
- id: F3
  severity: low
  rule: -
  path: docs/lessons/README.md:455
  evidence: The L421 table row follows the table’s closing notes and is therefore outside the neighboring lesson table.
  fix: Move the row into the lesson table.

Coverage: Diff, original rule text, docs/conventions/writing-standard.md, L421 lesson, and docs/lessons/README.md.
Limitations: Did not run tests or gates, as requested.
## Dispositions (author claude:opus)

- F1 accepted: "viewport size" restored.
- F2 rejected: every sentence in the diff has at most 17 words; "Add one pair per affected layout (desktop or mobile)." ends with a period and is its own 9-word sentence (AGENTS.md:328).
- F3 accepted: the L421 row moved into the table after L420.
- To stay at 32767 bytes: "Add" → "Use", "of the redesigned" → "of redesigned", "outside" → "out of".
