# CODE review r1 — calc purity arch test (P1, A09)

Reviewed commit: `48acdb977` (diff `26a1bc13f..48acdb977`)
Reviewer: Codex CLI, `gpt-6-luna`, effort `high` (Orca worker `ctx_eef8c98f81a0`, detached review worktree `calc-purity-review`)
Stage: CODE, with workflow-docs DESIGN for the `.agents/` edits
Plan: `docs/plans/2026-11-25-calc-purity-arch-test.md`
Review worktree `git status --short` after the review: clean.

## Reviewer reply

Verdict: REVISE

Summary: I reviewed the changed files, the plan, and all named source files at commit 48acdb977. I found a medium detector gap: Date() and valid imports with semicolon-bearing block comments pass, while code examples in strings or block comments can fail the gate. No production code changed; I did not run tests or gates, as instructed.

Findings:
- id: F1
  severity: medium
  rule: A09 (P1)
  path: apps/api/src/test/arch/calc-purity.arch.test.ts:30-53
  evidence: The comment removal at line 30 only strips line comments, then the import patterns scan raw text at lines 38-47. `import /* ; */ { Hono } from "hono";` is valid and passes: the import regex stops at the semicolon inside the block comment. `const note = 'import { Hono } from "hono";'` is also misread as an import, and `Date()` reads the current clock but passes because only `new Date()` and `Date.now()` are detected. The rule states that pure calculation files read no clock.
  fix: Parse imports and clock access with a TypeScript AST, or tokenize comments and strings before matching; detect `Date()` and add regression cases for these scenarios.

Coverage: AGENTS.md, CLAUDE.md, docs/product-context.md, the full plan mini, backend-code-review checklist, rules.md, rules/architecture.md, testing-policy.md, architecture-tests.md, and all five changed/source areas specified in the task; reviewed P1 selection, source imports and date usage, `purchase-order.shared.ts` exclusion, glob and missing-file guards, ID uniqueness/references, ASD-STE100 additions, and ledger evidence. Integrity classes: idempotency n/a (no stock, money, or document POST changed); race conditions n/a (no state mutation or transaction changed); N+1 n/a (no query or list behavior changed). OWASP: A01/API1/API5/API7 n/a (no route, auth, scope, or URL handling changed); A02/API8 n/a (no runtime security configuration changed); A03 n/a (no dependency change); A04 n/a (no secrets or cryptography changed); A05 n/a (no SQL, input, or rendering changed); A06/API6 n/a (no business flow changed); A07/API2 n/a (no authentication changed); A08 n/a (no mutation, history, callback, or job behavior changed); A09 n/a (no logging behavior changed); A10 n/a (no runtime error handling changed); API3 n/a (no request or response contract changed); API4 n/a (no resource-consuming endpoint changed); API9 n/a (no route inventory changed); API10 n/a (no third-party API consumption changed).

Limitations: I did not run tests, gates, or security scans because the task forbids them; I relied on the plan ledger for execution evidence.

## Dispositions

### F1 — accepted

Reproduced on `48acdb977`: the import regex returns 0 matches for `import /* ; */ { Hono } from "hono";`, and the clock regex returns false for `const d = Date();`.
Fix: replace the regex detector with the TypeScript compiler AST (`typescript` is already a dev dependency of `apps/api`).
The AST skips comments and string literals. It detects `Date()`, `new Date()` with no argument, and `Date.now()`.
Regression cases for the three scenarios come first (RED), then the AST detector (GREEN).

Candidate lesson: a text scan of source for a rule that must not have false negatives misses comment and string syntax; use the AST.
Checked with `lessons-learned` find before the fix commit.

## Process note

The Orca `worker-start --worktree new-child` created the review worktree at `main` (`26a1bc13f`), not at the reviewed commit.
The coordinator ran `git checkout --detach 48acdb977` in it and sent the worker a message before it reported.
The reviewer confirmed the files at `48acdb977` in its Coverage line.
