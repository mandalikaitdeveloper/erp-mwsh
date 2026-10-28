# L062 — Keep plan detail out of design docs

Date: 2026-10-28 · Area: process · Source: user · Status: active
Keywords: design, review, loop, rounds, module-docs, plan, detail, error-table

## Symptom

The wo-single-approval DESIGN review ran 32 rounds. Rounds 11–23 each found one to three new
gaps in error tables, test lists, and contract details. Rounds 20–23 found contradictions that the
author's own fixes created. The user asked: "kenapa looping terus terusan?"

## Cause

Three author-side causes:
1. The module docs held plan-level detail: an error table per endpoint, a test list per AC, and
   lock steps. Each added row gave the reviewer new material to check.
2. A fix added a new sentence but left the old sentence that it replaced, so the docs contradicted
   themselves.
3. Every round asked for a full re-review, not the fix-diff verification of L012.
   `gpt-6-luna` reported one or two findings per round. `gpt-6.1-sol` at effort high, with an
   exhaustive prompt, reported 11 at once.

## Rule

Keep per-endpoint error tables and per-AC test lists in the plan; module docs name rules and contracts.

## Guard

- `.agents/skills/feature-design/SKILL.md` → Anti-patterns: "Error tables, test lists, lock steps"
  → put them in the plan. Fold target for the next lessons fold.
- Before each fix commit, grep the changed term across the five module doc files. Remove the
  sentence that the fix replaces (`references/review-lessons.md`, L005).
- Ask for every finding in one reply and verify only the fix diff after it (L012).

## Evidence

`docs/reviews/2026-10-28-wo-single-approval-design-r1.md` through `-r32.md`; r20, r21, r22 are
self-made contradictions; r24 (sol) found 11 findings in one reply.
