# L159 — Pipe character in a plan table cell

Date: 2026-11-13 · Area: docs · Source: execution · Status: active
Keywords: pipe, table, plan, cell, rg, design-board, render-board, verification

## Symptom

The plan board render printed `T10: Depends "BulkApproveSelectAll" is not a task id or range`. The T10 Verification held `rg -n "A|B|C"`. Three PLAN review rounds did not flag it.

## Cause

A pipe ends a Markdown table cell, also inside backticks. The rest of the rg pattern moved into the Depends column. An escaped `\|` still split the cell in the board parser.

## Rule

Never put a pipe character in a plan task cell; write rg alternatives with -e flags.

## Guard

The `design-board` render warns when a Depends cell holds a token that is not a task id. Run it before the PLAN review, not only before approval. Fold this rule into `feature-plan` Task rules at the next fold.

## Evidence

Fix commit 6e5cb07b on `feature/wo-bulk-approve-selection`; plan `docs/plans/2026-11-13-wo-bulk-approve-selection.md` T10.
