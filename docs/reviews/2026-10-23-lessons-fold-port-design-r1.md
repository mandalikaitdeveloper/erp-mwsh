# DESIGN review r1 — lessons fold port (workflow docs)

Reviewer: Codex CLI `gpt-6-luna`, effort medium, `codex exec -s read-only`. Author: Claude Code (claude-opus-5.5). Reviewed commit: `db9b31e6` (base `138887aa`). Diff: `/tmp/lessons-fold-port/review-db9b31e6.diff` (16 files).

Verdict: REVISE  
Summary: [Certain] Fold workflow, references, and close-out steps align across changed files. One low-severity script issue: `check` reports physical entry files as lesson count, so count drops after folding.

Findings:
- id: F1
  severity: low
  rule: -
  path: .agents/skills/lessons-learned/scripts/lessons.ts:280
  evidence: After folding, the skill requires deleting each lesson file while retaining its index row. `check` still prints `entryFiles(dir).length`; folding one lesson therefore reduces the reported count although the lesson remains indexed.
  fix: Report index row count, or label this value as remaining entry files.

Coverage: Read required `AGENTS.md`, `CLAUDE.md`, `docs/product-context.md`, diff, all 16 changed files, `docs/conventions/testing-policy.md`, and affected workflow sections. Checked Fold, Close-out, `check`, `audit`, folded status, ID citations, and reworded lessons. Backend/frontend catalogs and OWASP rows are n/a: no API, shared contract, or frontend implementation changed. Tests and gates not run, as instructed.

## Dispositions

- F1 (low) accepted. `checkSummary` counts index rows by status, so a fold keeps the lesson count. Test red first. `5dd46dd4`. Lessons: none — a one-step script slip, fixed with its test.
