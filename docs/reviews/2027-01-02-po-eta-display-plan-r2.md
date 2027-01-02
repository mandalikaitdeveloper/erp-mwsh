# DESIGN+PLAN review r2 — po-eta-display

- Reviewer: codex gpt-6-luna high, through an Orca worker (dispatch ctx_5dd78b831cbf) in the detached review worktree; `git status` empty after the review.
- Reviewed commit: d37c8d3e8 (delta 9aa9df7b9..d37c8d3e8)
- Prompt: /tmp/po-eta-display/review/plan-r2-orca.spec

Verdict: REVISE
Summary: [Certain] F2 is fixed by the added SOP decisions table, and the plan updates AC1 coverage in T6, T7, and T13. F1 remains open because AC1’s parenthetical includes an empty Produksi segment without excluding BR7’s ATA exception.

Findings:
- id: F1
  severity: medium
  rule: -
  path: docs/modules/purchase/po-eta-lead-time/README.md:155
  evidence: AC1 says “a chain that is not complete (Produksi or Pengiriman empty)” and expects the global estimate. BR7 explicitly treats an item with ATA as complete even when D3/Produksi is empty, so an item with ATA can satisfy the stated empty-Produksi condition while requiring the detailed estimate under BR11.
  fix: Define AC1’s incomplete state using BR7 and exclude the ATA exception, or specify an empty D4/ATA condition.

Coverage: Checked AGENTS.md, CLAUDE.md, docs/product-context.md, the r1 findings and dispositions, the r2 diff, affected README lines, and the full plan. F1 remains unresolved; F2 is fixed by `## SOP decisions` at README:119–127, with FA10, FU10/DS-N02, and DS-C08 decisions. Confirmed AC1 is added to the plan’s module-doc delta, T6/T7 verification, T13 black-box scope, and QA report note. Rechecked integrity classes: idempotency — n/a, display-only change; races — n/a, no write or state transition; N+1 — n/a, no request or query change. OWASP: A01 Access control / API1 / API5 / API7 — not found in the delta; no permission, URL, or scope change. A02 Misconfiguration / API8 — n/a, no configuration change. A03 Supply chain — n/a, no dependency change. A04 Cryptography — n/a, no crypto or credential change. A05 Injection — n/a, no input or query change. A06 Insecure design / API6 — not found in the delta; display-only behavior. A07 Authentication / API2 — n/a, no authentication change. A08 Data integrity — n/a, no writes. A09 Logging and alerting — n/a, no mutation or logging change. A10 Exceptional conditions — not found in the delta; the existing incomplete and ATA states are documented, with the AC1 ambiguity reported above. API3 Object properties — not found; no response contract change. API4 Resource consumption — n/a, no request or query change. API9 Inventory — n/a, no route change. API10 Third-party APIs — n/a, no external call change. No tests or gates were run.
Limitations: This is a documentation and plan review. Implementation behavior, test evidence, and visual output remain unchecked for later gates.

## Dispositions

- F1 (medium, r1 F1 still open): accepted. AC1 now says "not complete by BR7 (Produksi or Pengiriman empty and no ATA)".
