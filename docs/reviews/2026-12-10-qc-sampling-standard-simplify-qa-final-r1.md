# QA final review r1 — qc sampling standard simplify

- Reviewed commit: 7366d6abbf82f892d8930887e83a69508477b892
- Reviewer: Codex CLI 0.172.0, model gpt-6-luna, effort medium, `codex exec -s read-only`
- Author: Claude Code (claude-opus-5-5), for the QA position

## Dispositions

- F1 (medium, docs/qa/README.md): **accepted**. WB21 and WB22 now name the test files and titles and the `path:line` locations; every migration reference names the migration path.

```text
Verdict: REVISE
Summary: The report covers AC1–AC33 and BR1–BR20, and the new AC23 test asserts the plan name without the standard-read permission. The white-box table still has entries without the required test titles or precise `path:line` locations.

Findings:
- id: F1
  severity: medium
  rule: docs/qa/README.md
  path: docs/qa/2026-12-10-qc-sampling-standard-simplify.md:86
  evidence: WB21 gives aggregate web test counts and review status, not a test file and title. WB22 names `incoming.direct-sampling.test.ts` and “2 tests,” but gives no titles. Both rows also omit precise `path:line` code locations; WB16 and WB17 cite migration line numbers without naming the migration path.
  fix: Add exact test file/title evidence and `path:line` locations for these rows and the migration references.

Coverage: Checked all BB1–BB33 and WB1–WB20 rows against the module’s AC1–AC33 and BR1–BR20 lists; checked the additional WB21–WB22 rows, plan ledger and addendum, branch CODE review records r1/r2, referenced security records, the AC23 test, and code locations across backend, migration, and frontend. Spot-checked more than eight white-box locations.
Limitations: Did not run tests or gates, as instructed. `bun run team:whoami` could not verify team mode because `origin/main` was unreachable.```
