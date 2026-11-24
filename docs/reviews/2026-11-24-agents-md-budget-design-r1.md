# Review — agents-md-budget, DESIGN r1

Reviewed commit: 5b20ae295 · Reviewer: Codex CLI 0.172.0 · Model: gpt-6-luna · Effort: high · Stage: DESIGN (workflow docs)

Verdict: APPROVED
Summary: [Certain] AGENTS.md’s table edits preserve all cell content and row order; every table has matching column counts. The byte guard and boundary test are correct. One low writing-standard issue remains in the lesson rule.

Findings:
- id: F1
  severity: low
  rule: Writing standard §Sentences, rule 8
  path: docs/lessons/L266-agents-md-codex-byte-budget.md:16
  evidence: The sentence gives two separate instructions joined by a semicolon: keep the file within the byte limit and remove table padding.
  fix: Split it into two sentences: “Keep AGENTS.md at 32768 bytes or less. Write tables without alignment padding.”

Coverage: Read the full diff; AGENTS.md tables and all surrounding sections; scripts/check-workflow.ts; scripts/__tests__/check-workflow.test.ts; L266; the L265 neighbor; the L266 index row; and docs/conventions/writing-standard.md. Checked AGENTS.md table column counts and confirmed its current size is 30331 bytes. Searched CLAUDE.md, GEMINI.md, docs/ai-development-flow.md, and POLICY.md for competing size rules.

Limitations: Did not run tests, as requested. Could not independently verify the external Codex warning cited in L266.

## Dispositions

- F1: accepted. Split the lesson rule into two sentences in L266 and its README row.

Candidate lessons: none new; the incident is L266.
