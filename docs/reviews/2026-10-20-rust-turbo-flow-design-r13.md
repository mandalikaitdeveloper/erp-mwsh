# Review — rust-turbo-flow, DESIGN (workflow docs), round 13 (extra round, user approved)

- Reviewed commit: 2c5eb248 (base 1594b5d5)
- Reviewer: Codex CLI 0.163.0, model gpt-6-luna, reasoning effort high, `codex exec -s read-only`
- Author: Claude Code (claude-opus-5-5)

## Reviewer reply

```text
Verdict: REVISE  
Summary: **[Certain]** Contract-lock exit criteria require a Prisma migration, while the print-report skill says report work needs no migration. A report feature with no schema change cannot satisfy both instructions.

Findings:
- id: F1
  severity: medium
  rule: -
  path: docs/ai-development-flow.md:132
  evidence: The phase table requires “Prisma migration applied.” But `print-report` says a report reads data only and needs “no migration” (`.agents/skills/print-report/SKILL.md:59–62`); flow §6.2 permits recording an existing model without creating a migration (`docs/ai-development-flow.md:217–220`). For a report using existing tables, the agent has no valid contract-lock exit.
  fix: Make the exit conditional: require an applied migration when the contract changes the Prisma schema; otherwise accept the recorded schema inspection.

Coverage: Read `AGENTS.md`, `CLAUDE.md`, `docs/product-context.md`, `docs/ai-development-flow.md`, `.agents/prompt-review.md`, the full round-13 delta, all five cross-track skills, `docs/conventions/discovery.md`, OWASP coverage, security rules S20–S26, `.claude/settings.json`, and the round-12 review record. Checked the current tier guidance, stub-handler and placeholder-route references, relevant ERP code claims, removed CSV/import/sheet skills, and changed workflow scripts. OWASP coverage: Idempotency — n/a, no feature behavior reviewed; Race conditions — n/a, no feature behavior reviewed; N+1 — n/a, no feature queries reviewed; A01/API1/API5/API7 — reviewed mapping, no workflow-doc finding; A02/API8 — reviewed mapping and settings; A03 — n/a, no dependency workflow finding; A04 — reviewed S25 mapping; A05 — reviewed S26 and export/print guidance; A06/API6 — reviewed mapping; A07/API2 — reviewed S20/S25 mapping; A08 — reviewed S02/S13/S16/S17/J02 mapping; A09 — reviewed logging mapping; A10 — n/a, no error-handling code reviewed; API3 — n/a, no API contract implementation reviewed; API4 — reviewed S22 mapping; API9 — reviewed S24 mapping; API10 — reviewed S23 mapping.

Limitations: Static review only. Tests and gates were not run, as instructed.```

## Author dispositions

- F1 (medium) — accepted, fixed. The contract-lock exit in the flow §3 phase table now needs an applied Prisma migration only when the schema changes; otherwise the inspected model is recorded (§6.2 step 1). The same condition was applied to `feature-plan` rule 2, the plan template (drop T1, T2 depends on `–`), and `orchestrator` O4.
