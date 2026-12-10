# CODE review r3 — back-merge of main #857 and #881 into staging

- Reviewed commit: 7bb7a6730
- Reviewer: Codex CLI 0.172.0, model gpt-6-luna, effort medium, `codex exec -s read-only`
- Builder: Claude Code (claude-opus-5-5)

```text
Verdict: APPROVED
Summary: [Certain] F1 is fixed: sibling keys include each item’s index, so same-title leaves and branches receive distinct keys. The added test checks both cases and detects React’s duplicate-key warning.

Findings:
- None.

Coverage: Read `/tmp/qcss-merge/review/bm3-delta.diff`, the added `apps/web/src/test/layout/sidebar-nav.keys.test.tsx`, and `apps/web/src/components/layout/sidebar-nav.tsx`.
Limitations: Did not run tests or gates, as requested.```
