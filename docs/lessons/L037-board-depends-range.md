# L037 — Board graph broke on a Depends range

Date: 2026-10-24 · Area: tooling · Source: user · Status: active
Keywords: mermaid, board, depends, range, lexical, design-board

## Symptom

The plan board showed `Lexical error on line 11. Unrecognized text. ...T6 --> T7T1–T7 --> T8` (Mermaid 12.2.0) for `docs/plans/2026-10-24-open-issues-batch.md`. The user reported it as a repeat: three earlier plans had the same `T1–T5` style range.

## Cause

`assets/board.html` split `Depends` on commas and kept any token that starts with `T<digit>`, so the range `T1–T7` became the node id `T1–T7`. Mermaid rejects the en dash. No lesson or rule recorded the earlier occurrences, and `feature-plan` did not define the `Depends` syntax.

## Rule

Write Depends as comma-separated task ids; the board parser expands ranges and warns on other tokens.

## Guard

`.agents/skills/design-board/scripts/plan-graph.ts` parses the table at render time: it expands `T1–T7`, `T1-T7`, and `T1..T7`, and turns any other token into a warning on the board and on stderr. Test: `plan-graph.test.ts` (`bun run test:scripts`). Rule line: `feature-plan` task rules, `Depends` column.

## Evidence

Branch `docs/board-depends-range`; `plan-graph.test.ts`; headless check of the open-issues plan with `T1–T7`: one SVG, no syntax error, no console error.
