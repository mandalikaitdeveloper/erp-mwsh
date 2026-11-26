# CODE branch review r1: rounding guard widening

Reviewed commit: `234caca7d` · Stage: CODE (Standard: branch review) · Round 1 of cap 2
Reviewer: Codex (Orca worker), model `gpt-6-luna`, effort `medium`, dispatch `ctx_d50dd2ede8ad`, detached worktree `rounding-widen-review`
Builder: Claude Code (claude-haiku workers for T6–T10; claude-opus-5-5 orchestrator for docs, records, and the security review)
Diff: `git diff 597a5fa22..234caca7d` (31 files)
Date: 2026-11-26

## Reply (verbatim)

Verdict: APPROVED
Summary: [Certain] Diff 234caca7d has no open high or medium findings; the AC9/AC10 correction follows the per-line BOM floor and makes T9 a characterization refactor.

Findings:
- none

Coverage: Read AGENTS.md, CLAUDE.md, product-context.md, ADRs 0016/0017, the complete plan, all 31 changed files including tests and records, R013 exclusions/exemptions/setup probe, D07/S12/G01/H01/A08/L075, testing policy, backend review/security checklists, and security evidence. Verified the five chunk callers retain the 1,000-item chunking shape and zero/one/999/1000/1001/2500 behavior; issuance period index and loops preserve prior index math and order, including ordinary negative year-crossing shifts; web period-month callers have unchanged exports. Verified stock opname writes Decimal to 2 places for the schema’s 2-decimal bound and materials stock_gap stays equivalent because requirementSum is the same Decimal sum and each BOM line floors. R013 path-relative startsWith exclusions, stale/empty reason checks, all 12 non-money exemptions, Decimal probe placement/removal/finally, and unresolved-client any handling are coherent; broad source scan found no unhandled in-scope rounding references. Integrity / OWASP report: Idempotency n/a (no document-post path changed); races n/a (no write invariant changed; count remains one guarded transaction statement); N+1 not found (reviewed five chunk callers, issuance report loops, and materials reads). A01/API1/API5/API7 n/a (no routes, authorization, or outbound URL); A02/API8 n/a (no config); A03 n/a (no dependencies); A04 n/a (no credentials); A05 not found (tagged SQL remains parameterized); A06/API6 n/a (no new business flow); A07/API2 n/a (no auth); A08 not found (count is one SQL update in transaction, no history mutation); A09 n/a (no logging changes); A10 not found (chunk validates size; R013 fails closed on missing Decimal); API3 n/a (no wire DTO changes); API4 not found (batch size remains 1000, no new unbounded query); API9 n/a (no API inventory changes); API10 n/a (no third-party API). Author evidence O7 and security PASS were read, not rerun.

Limitations: Tests and gates were not run per instruction; review relied on the supplied O7 evidence. The OWASP report block is included here because this worker was explicitly prohibited from writing repository files.

## Dispositions

None needed.
