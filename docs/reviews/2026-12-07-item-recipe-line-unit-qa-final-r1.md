# QA final review — item recipe line unit (F1), round 1

Reviewer: Codex `gpt-6-luna`, effort medium, `cli` read-only row (start bundle 2026-12-07). QA holder: Mikael (session claude:opus-5-5).
Target: commit `21fcdffce` — the QA report `docs/qa/2026-12-07-item-recipe-line-unit.md`, the plan ledger, every review file of the branch; code covered by the whole-branch CODE review at `86bb21868`.

Verdict: REVISE. Finding F1 (low, docs/qa/README.md → White box testing): WB rows used short paths and AC labels instead of `path:line` and exact test titles. Disposition: accepted; fixed in `942f18cdc` and `e406e99cc` (full paths, lines, exact titles).
