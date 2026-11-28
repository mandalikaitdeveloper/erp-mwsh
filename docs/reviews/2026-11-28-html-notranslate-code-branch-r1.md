# CODE review r1 — html notranslate

Reviewed commit: 3acf06877 (diff 0a758556e..3acf06877)
Reviewer: Codex CLI 0.172.0, model gpt-6-luna, effort medium, `codex exec -s read-only`
Stage: CODE, round 1 of 2 (hotfix cap)

Verdict: REVISE
Summary: The shell fix matches the recorded root cause. The regression test checks only the attribute and the meta tag; it does not reproduce the crash when React updates a DOM that a translator changed.

Findings:
- id: F1
  severity: medium
  rule: FQ01
  path: apps/web/src/test/layout/root-notranslate.test.ts:10
  evidence: The three tests check the `<html>` source text and the meta object. No translation simulation, DOM change, or React update triggers `removeChild`. The plan Record does not link the RED failure to the runtime symptom.
  fix: Add a test that asserts the guard on the root document, or state that the test checks markup only and use the runtime repro as the symptom evidence.
  disposition: accepted (second option). A jsdom crash test cannot prove this fix: no translator in jsdom honors `translate="no"`, so a simulated translation crashes with or without the fix. The test file now states it is a markup guard and points to the Playwright repro. The plan Record `Test:` line names the repro and the live check as the symptom evidence. Commit: see r2.

Coverage (reviewer): AGENTS.md, CLAUDE.md, product-context, plan mini with Record, security evidence, `__root.tsx`, the test, frontend rules, testing policy, frontend review checklists, every OWASP row (no finding; idempotency, races, N+1 n/a). Checked lang-dependent formatting, hydration, a11y: no finding.
Limitations (reviewer): no tests, git, or browser run; real Google Translate not available.

Candidate lessons: none. The finding is a test-scope wording gap, not a repeated habit.
