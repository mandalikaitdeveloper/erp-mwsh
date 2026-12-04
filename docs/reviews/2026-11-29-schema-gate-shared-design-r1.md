# Review r1 — schema gate shared (DESIGN, workflow-docs + scripts)

Reviewed commit: `5e98d0aa9` · Reviewer: Codex CLI, model `gpt-6-luna`, effort `medium` (Orca workers; user choice for #536)
Author: Claude Code (`claude-sonnet-5-5` built T1–T3, `claude-opus-5-5` coordinated)

Run notes: two full-diff attempts (dispatches `ctx_d6f53b33ec2d`, `ctx_d9e87f78504f`) ended without a review (BLOCKED,
treated as unread). The review then ran as three slices of at most 5 files (`prompt-review.md` rule 8):
A `ctx_8aefe85035f6` (R005 shared and BE), B `ctx_793f8c9ed536` (enum parity), C `ctx_7d8b98b0be78` (docs).

## Slice A — REVISE

Summary: R005 catches the scoped direct patterns, and its baseline path suffix makes matching independent of cwd. One open
false negative lets a derivative escape after adding an otherwise harmless schema method.

- id: A1 · severity: medium · path: `packages/shared/scripts/conventions/r005-schema-dto.ts:34`
  evidence: `Base.partial().strict()` → `mechanicalChain` returns null at `strict`, so an exported derived schema passes despite
  the only shape change being `.partial()`; similarly a semantic-preserving call appended to a chain hides the derivative.
  fix: inspect the entire chain, or allowlist known shape-changing methods.
  **Disposition: accepted in part.** `.strict()` stays a shape difference: it rejects unknown keys, and the user approved that
  reading at the Plan stop (plan Design 1; the integration `.pick().strict()` subsets). Accepted: `.describe()` and `.meta()`
  change neither shape nor validation, so they must not hide a derivative. Fix: both R005 files skip these two calls when they
  read the chain, with tests.

Coverage: the five slice files and `/tmp/milestone-46/r1-sliceA.diff`.

## Slice B — REVISE

Summary: the alias pairing and count-based stale baseline behave as intended for normal inputs. Inline detection has lexical
parsing gaps that let copied enum literals evade the gate or misclassify valid literals.

- id: B1 · severity: medium · path: `scripts/parity/enum-parity.ts:80`
  evidence: `literalValues` strips `//` inside quoted strings and `STRING_LITERAL` accepts quoted text inside comments; e.g.
  `z.enum(["A//B", "C"])` is parsed as `A`, while `// z.enum(["DRAFT", "RELEASED", "DONE"])` can still be detected because
  `isCommentLine` checks the text before `.enum`, not the `z`.
  fix: use a TS AST parser so comments and quoted content cannot be mistaken for code.
  **Disposition: accepted.** It also covers the author's known low (`isCommentLine` skips a line with `//` before `z.enum`).
  Fix: find `z.enum([...])` calls with the TypeScript compiler API (`typescript` is a root devDependency), take only string
  literal elements, and skip an array with any non-literal element. Tests for each scenario.
- id: B2 · severity: low · path: `scripts/parity/enum-parity.ts:108`
  evidence: two Prisma enums that normalize to the same key overwrite each other in `prismaByNorm`.
  fix: detect duplicate normalized names and report the ambiguity.
  **Disposition: accepted.** Today no two Prisma enums collide (checked 2026-11-29). Fix: an `ambiguous` error per collision, with a test.

Coverage: the five slice files and `/tmp/milestone-46/r1-sliceB.diff`.

## Slice C — APPROVED

Summary: the five docs agree on the R005 shared/BE and enum-inline coverage. File and rule references match the code.
Findings: none.

## Author additions in the fix batch

- `r005-baseline.ts` and `INLINE_ENUM_BASELINE` reasons point to the follow-up issue #550.

## Candidate lessons

- A full 1,262-line diff in one Codex `medium` session ended twice without a review; slices of at most 5 files finished.
  Existing rule: `prompt-review.md` rule 8 (slices of at most 10 files). Candidate: no new lesson; the rule already exists and was skipped.
- B1: a regex scan of TypeScript sources misreads comments and strings. Candidate lesson after the fix.
