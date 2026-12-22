# DESIGN review r1 — balance the backend-integration shards by test time

Reviewed commit: `16d6600cfd` (diff `e9bac3b904..16d6600cfd`)
Reviewer: Codex CLI through Orca workers, model gpt-6-luna, effort high, 2 parallel slices (user, Plan stop 2026-12-23)
Result: REVISE (T1, T2); all findings accepted and fixed in `6f1e7ee155`

| Slice | Files | Verdict |
|---|---|---|
| T1 | `sop-gate.yml`, `apps/api/package.json`, `apps/api/test-timings.json` | REVISE |
| T2 | `docs/testing/ci.md`, the plan | REVISE |

### Slice T1 (ctx_8649c2b4d325), round 1

Verdict: REVISE
Summary: The shard flag reaches Bun and all 829 timings keys align with the discovered test files after removing the apps/api prefix. Refresh guidance does not require a clean run, and added procedural prose exceeds the sentence limit.

Findings:
- id: T1-F1
  severity: medium
  rule: L091
  path: docs/testing/ci.md:24
  evidence: The refresh instruction runs test:timings but does not require zero failures; the plan records that this command produced two failures and then manually replaced one duration.
  fix: State that refreshes require a clean full-suite run; document how to handle timeouts without using their timings.
- id: T1-F2
  severity: low
  rule: writing standard §1.7
  path: docs/testing/ci.md:24
  evidence: The added procedural sentence exceeds 20 words.
  fix: Split the instruction into short sentences and clarify the referent of "the file".

Coverage: plan Brief, Design, Tasks, Ledger; workflow backend-integration job; package scripts; timings JSON format and keys; bunfig.toml; test-environment guards; docs/testing/ci.md; writing standard. Compared all 829 timing keys against all 829 tracked non-migration test files.
Limitations: Did not run tests or gates; did not validate actual Bun shard assignment.

### Slice T2 (ctx_e69561f106fa), round 1

Verdict: REVISE
Summary: [Certain] The shard command and timings-file path agree across CI, the package script, and the docs. The refresh guidance permits timing updates after failed or timed-out runs, and added prose exceeds the repository sentence limits.

Findings:
- id: T2-F1
  severity: medium
  path: docs/testing/ci.md:24
  evidence: The refresh instruction does not require a successful full run; `--update-timings` can write distorted durations after a failing or timed-out run.
  fix: State that refreshes require a completed full-suite run with zero failures and timeouts on the isolated `_test` database.
- id: T2-F2
  severity: low
  rule: STE 6-7
  path: docs/testing/ci.md:15,24; plan lines 8, 19
  evidence: Sentences exceed the 20/25-word limits.
  fix: Split the long sentences.

Coverage: full docs/testing/ci.md and the plan, the test command, the workflow shard step, writing standard.
Limitations: Did not run tests or gates.

Dispositions (fix 6f1e7ee155): T1-F1 and T2-F1 accepted — ci.md Rules keep a new timings file only after a 0-fail run; a file that fails only in the full run is measured alone and only its entry is replaced, recorded in the plan. T1-F2 and T2-F2 accepted — sentences split. No lesson: the rule now lives in docs/testing/ci.md.
