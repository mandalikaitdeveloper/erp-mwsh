# CODE review r2 — back-merge of main #857 and #881 into staging

- Reviewed commit: c77dbac9f
- Reviewer: Codex CLI 0.172.0, model gpt-6-luna, effort medium, `codex exec -s read-only`
- Builder: Claude Code (claude-opus-5-5)

Disposition: F1 (medium) accepted; fixed in 7bb7a6730 (same-title sibling test, fails on a title-only key).

```text
Verdict: REVISE  
Summary: The test matches staging’s “Rekomendasi” and “Rekomendasi Sementara” titles and would catch a duplicate-key warning if one occurred. However, those distinct titles mean it no longer catches a regression to title-only keys in `sidebar-nav.tsx`.

Findings:
- id: F1
  severity: medium
  rule: -
  path: apps/web/src/test/layout/sidebar-nav.test.tsx:48
  evidence: The test renders siblings with different titles, so reverting the key to `item.title` would not produce a duplicate key or fail this test.
  fix: Keep the staging title assertions and add a case that renders same-title siblings, then assert no duplicate-key warning.

Coverage: Read the delta, the changed test, `sidebar-nav.tsx`, and the relevant `sidebar.config.ts` logic. Confirmed the test matches the staging titles and that keys currently include the sibling index.  
Limitations: Did not run tests or gates, as requested. `team:whoami` could not check team mode because `origin/staging` was unreachable.```
