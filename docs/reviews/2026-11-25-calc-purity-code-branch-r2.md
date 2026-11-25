# CODE review r2 — calc purity arch test (P1, A09)

Reviewed commit: `0550d255a` (delta `48acdb977..0550d255a`)
Reviewer: Codex CLI, `gpt-6-luna`, effort `high` (new Orca worker `ctx_8b6086b714f0`, review worktree `calc-purity-review` detached at `0550d255a` before the start)
Stage: CODE, round 2 of the cap of 2, delta only
Earlier record: `docs/reviews/2026-11-25-calc-purity-code-branch-r1.md`
Review worktree `git status --short` after the review: clean.

## Reviewer reply

Verdict: APPROVED

Summary: The revised AST detector closes F1: it rejects the block-comment import and Date(), and ignores comment and string text. I found three low-severity issues: type-only import-equals is reported, the L296 title exceeds the lesson template, and the r1 review prose exceeds sentence limits. I did not run tests or gates; the remaining work is optional cleanup of these low-severity issues.

Findings:
- id: F2
  severity: low
  rule: A09 (P1)
  path: apps/api/src/test/arch/calc-purity.arch.test.ts:75-80
  evidence: `import type Foo = require("../config/prisma.js");` enters the ImportEqualsDeclaration branch and unconditionally calls checkSpecifier, so the type-only import is reported as forbidden.
  fix: Skip ImportEqualsDeclaration nodes with isTypeOnly and add a regression case.
- id: F3
  severity: low
  rule: lesson template
  path: docs/lessons/L296-arch-scan-uses-ast.md:1
  evidence: The title "An import or call ban in an arch test parses the AST" has 12 words; the template requires a rule title in five words or fewer.
  fix: Shorten the title to five words or fewer.
- id: F4
  severity: low
  rule: ASD-STE100
  path: docs/reviews/2026-11-25-calc-purity-code-branch-r1.md:13,20,23
  evidence: The summary at line 13, finding evidence at line 20, and coverage at line 23 each contain descriptive sentences longer than 25 words.
  fix: Split or shorten the added review prose while preserving its review evidence.

Coverage: Read AGENTS.md, the lessons index header, and the lesson template. Reviewed the full supplied delta, including the AST detector and cases, architecture test notes, L296 and its index row, the r1 review and disposition, and plan ledger rows. Checked F1 scenarios, import and export forms, type-only handling, clock detection, parser traversal, and writing limits.

Limitations: I did not run tests or gates because the task forbids them; I relied on the plan ledger for execution evidence.

## Dispositions

F1 of round 1: closed by the reviewer in this round.

### F2 — accepted

A type-only `import type Foo = require(...)` is not I/O, so a report is a false positive.
Fix: skip the `ImportEqualsDeclaration` branch when `isTypeOnly`, with one allowed and one rejected regression case.

### F3 — accepted

`.agents/skills/lessons-learned/references/template.md:6` limits the title to five words. New title: "Arch bans parse the AST".

### F4 — rejected

Lines 13, 20, and 23 are inside "Reviewer reply", the verbatim reply of the reviewer.
`.agents/prompt-review.md` → Author response contract says "Save the reviewer's full reply".
`AGENTS.md` → Writing standard says "Do not rewrite ... approved historical records". A rewrite would change the reviewer's evidence.
The author-written parts of the r1 record (Dispositions, Process note) keep the sentence limits.

## Next

F2 and F3 change code and a lesson after the approval of `0550d255a`.
One scope-limited round on the fix diff closes the loop (`.agents/prompt-review.md` rule 5).
