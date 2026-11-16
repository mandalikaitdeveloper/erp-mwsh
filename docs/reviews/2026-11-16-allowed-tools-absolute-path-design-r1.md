# DESIGN review r1 (workflow docs) — allowed tools absolute path

- Reviewed commit: `855462bb21330f1308630ce76d47159276071e0b` (`docs/allowed-tools-absolute-path`), diff `5ac20974f..855462bb2`, plus the plan mini
- Reviewer: AGY CLI 1.5.8, model `gemini-3.8-flash-high`, effort `high`, `--mode plan --sandbox`, read-only
- Author: Claude Code (`claude:sonnet` executor; `claude-opus-5-5` plan mini and ledger)

## Reviewer reply

```text
Verdict: APPROVED
Summary: **[Certain]** The documentation update correctly resolves the single-slash absolute path issue in Claude Code allowlist rules and documents lesson L172. The guard in `transports.md` and probe row in the smoke table directly support the rule, and no remaining single-slash path rules exist in `.agents` or `.claude`. Two low-severity findings note a minor sentence length limit in the plan mini and an external branch plan reference.

Findings:
- id: F1
  severity: low
  rule: ASD-STE100 (descriptive sentence length <= 25 words)
  path: docs/plans/2026-11-16-allowed-tools-absolute-path.md:9
  evidence: "Expected result: `transports.md` gives the `//` form for an absolute path, its smoke table records the probe, and lesson L172 holds the incident with that line as its guard." contains 28 words, exceeding the 25-word limit for descriptive sentences.
  fix: Split into two sentences: "Expected result: `transports.md` gives the `//` form for an absolute path. Its smoke table records the probe, and lesson L172 holds the incident with that line as its guard."

- id: F2
  severity: low
  rule: -
  path: docs/lessons/L172-allowed-tools-absolute-path.md:24
  evidence: Citation "Ledger row \"T1–T3 run 1\" of `docs/plans/2026-11-16-retention-follow-ups.md`" references a file that does not exist in branch `docs/allowed-tools-absolute-path` (base 5ac20974f).
  fix: Retain as external branch reference if `retention-follow-ups` is an unmerged parallel branch, or note its branch provenance.

Coverage:
- `.agents/skills/orchestrator/references/transports.md` (lines 100-170, 280-319: allowlist rules, lines 155-156 fix, and smoke test row line 308)
- `docs/lessons/L172-allowed-tools-absolute-path.md` (full file, lines 1-24: Symptom, Cause, Rule, Guard, Evidence)
- `docs/lessons/README.md` (lines 1-202: all index rows checked against twinning)
- `docs/plans/2026-11-16-allowed-tools-absolute-path.md` (full file, lines 1-49: Brief, Design, Tasks, Execution Context, Ledger)
- `/tmp/allowed-tools-absolute-path/review-855462bb2.diff` (full diff, lines 1-116)
- `.agents/skills/lessons-learned/SKILL.md` (lines 1-150) and `references/template.md` (lines 1-76)
- `.agents/skills/lessons-learned/scripts/lessons.ts` (lines 1-410)
- `.claude/settings.json` (lines 1-103)
- `.agents/skills/orchestrator/SKILL.md` (lines 1-150), `references/worker-spec.md` (lines 1-100), `references/review-loop.md` (lines 1-100)
- `.agents/prompt-review.md` (lines 1-160)
- `AGENTS.md` (lines 1-60) and `docs/conventions/writing-standard.md` (lines 1-101)
- Probe artifacts: `/tmp/retention-follow-ups/p1.txt` and `/tmp/retention-follow-ups/p2.txt`

Limitations:
- Could not read `/Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/auth-hardening/docs/plans/2026-11-16-retention-follow-ups.md` (the file does not exist in this workspace/branch, as it originates from a parallel unmerged branch).
- Only file-view tools with 150-line limits were executed; no shell commands (`git`, `grep`, `bun`) were run.
exit=0
```

## Dispositions

- F1 (low): accepted as a risk, not fixed. The sentence is in the `## Brief` of the approved plan mini, a planning record.
- F2 (low): accepted as a risk, not fixed. The cited plan exists on `docs/retention-follow-ups` (PR #343). Merge order: PR #343 first, then this branch; the citation then resolves on `main`.

A low finding starts no round (`review-loop.md` step 6). Verdict: APPROVED.

Candidate lessons: none.
