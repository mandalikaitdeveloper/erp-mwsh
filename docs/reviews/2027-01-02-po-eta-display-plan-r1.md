# DESIGN+PLAN review r1 — po-eta-display

- Reviewer: codex gpt-6-luna high, through an Orca worker (dispatch ctx_0d596e1897c6) in the detached review worktree `../ERP-FLAMBOYAN-po-eta-display-review`; `git status` empty after the review.
- Reviewed commit: 9aa9df7b9 (diff aff8dd79f..9aa9df7b9)
- Prompt: /tmp/po-eta-display/review/plan-r1-orca.spec

Verdict: REVISE
Summary: Reviewed the full target docs, revision diff, plan, existing response fields, frontend rules, and module documentation requirements. The revised display is feasible with existing response fields and the date examples calculate correctly, but AC1 is underspecified against BR11.

Findings:
- id: F1
  severity: medium
  rule: -
  path: docs/modules/purchase/po-eta-lead-time/README.md:145
  evidence: AC1 only gives PO date and master lead time, then requires the global date in the detail. BR11 at line 137 now requires the detailed date when the segment chain is complete; AC1 does not say the chain is incomplete, so its expected date depends on unspecified segment data and can conflict with BR11.
  fix: Specify an incomplete chain in AC1 if it is intended to retain the global date, or revise its expected result and add the updated AC to the revision plan and tests.
- id: F2
  severity: low
  rule: module-documentation §5
  path: docs/modules/purchase/po-eta-lead-time/README.md:110
  evidence: The README proceeds from Actors and permissions to Business rules without a required SOP decisions table. The revision makes choices including client-side selection of existing values and adopting shared table and tooltip primitives; their rule rationale is only distributed across ui.md and plan notes.
  fix: Add the short SOP decisions table with applicable rule IDs and decisions, or explicitly record that no module SOP choice applies.

Coverage: Read AGENTS.md, CLAUDE.md, docs/product-context.md, the full purchase/po-eta-lead-time README and ui.md, the full plan, and the saved diff aff8dd79f..9aa9df7b9. Cross-checked README revision/session answers against BR1, BR7, BR9, BR11–BR13; confirmed AC20–AC27 numbering and computed date examples (Jan 5 + 45 = Feb 19; Jan 5 + 49 = Feb 23; Feb 6 + 21 = Feb 27); mapped delta AC and Elements rows to T6–T9/T13; checked existing response fields at po.schema.ts:569–573 and the detail service at po.service.ts:470–471; checked N1 against FA10 and N3/N4 against DS-N02 and the existing components. Integrity: Idempotency — n/a, display-only work has no mutation; Race conditions — n/a, no write or state transition; N+1 — n/a for this frontend-only revision, service/query contract is unchanged. OWASP: A01 Access control / API1 / API5 / API7 — not found in the design; existing PO read permission is retained and no URL or scope behavior changes. A02 Misconfiguration / API8 — n/a, no configuration changes. A03 Supply chain — n/a, no dependencies. A04 Cryptography — n/a, no crypto or credentials. A05 Injection — n/a, no input or query changes. A06 Insecure design / API6 — not found; read-only detail and print behavior only. A07 Authentication / API2 — n/a, no auth changes. A08 Data integrity — n/a, no writes. A09 Logging and alerting — n/a, no mutations or logs. A10 Exceptional conditions — not found in the documented display states; no error-handling change. API3 Object properties — not found; the helper selects existing response fields without a new contract. API4 Resource consumption — n/a, no request or query change. API9 Inventory — n/a, no route changes. API10 Third-party APIs — n/a, no external calls. No tests or gates were run.
Limitations: This is a documentation and plan review; implementation behavior, test evidence, and visual output remain for the author’s later gates.

## Dispositions

- F1 (medium): accepted. AC1 now names an incomplete chain and the new basis text `LT global · 45 hari`; AC1 joins the revision QA scope and the T6, T7, T13 verifications.
- F2 (low): accepted. README `## SOP decisions` added (FA10, FU10 with DS-N02, DS-C08).
