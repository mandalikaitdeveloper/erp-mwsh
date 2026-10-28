# Design review r9 — wo-single-approval

Reviewed commit: c5f332b8 · Reviewer: codex-cli 0.163.0 · Model: gpt-6-luna · Effort: high · Mode: read-only

Verdict: REVISE  
Summary: Two medium findings remain: draft-create lock order is undefined, and UI idempotency key behavior does not cover payload changes.

Findings:
- id: F1
  severity: medium
  rule: D14
  path: docs/modules/purchase/wo-single-approval/README.md:138
  evidence: D14 requires `PO row → WO rows`, and BR12 includes draft create. Current `createDraft` locks WOs at `po.service.ts:1409`, then inserts PO at `:1464`. Design neither changes that order nor defines a create exception, leaving fixed lock order unclear.
  fix: Define and justify a draft-create exception, or specify that PO row is created before WO locks. Align AC15 with chosen order.
- id: F2
  severity: medium
  rule: FS10
  path: docs/modules/purchase/wo-single-approval/api.md:36-37
  evidence: API says web creates one key per dialog open. If payload changes while dialog stays open, retry reuses key with a different request hash and returns `IDEMPOTENCY_CONFLICT` under BR13. FS10 requires a new key when payload changes and reset after success.
  fix: Specify key regeneration on payload change and after success. Add UI acceptance criteria for key reuse, change, and reset.

Coverage: `AGENTS.md`, `CLAUDE.md`, `docs/product-context.md`; all five target module docs and SOP decisions; purchase approval hierarchy README; legacy business-flow §§2, 4, 5, 6; backend/frontend rule catalogs; review reports r1–r8 and dispositions. Checked Codebase findings against `schema.prisma`, RM Work Order helper, candidate route/service, approval service, PO service, amend route, shared PO schema, permissions, and `errors.ts`. Integrity / OWASP: Idempotency—found F2; races—found F1; N+1—not found, bulk design is set-based; A01/API1/API5/API7—not found, permission and scope contracts checked; A02/API8—not found, flag and settings endpoint specified; A03—not applicable, no dependency change; A04—not applicable, no cryptography change; A05—not found, no user-controlled SQL or HTML design; A06/API6—self-publish risk explicitly accepted by user; A07/API2—not applicable, no authentication change; A08—not found, activity log and change history specified; A09—not found, activity logging specified, alerting unchanged; A10—not found, error contracts specified; API3—not found, shared contract and server checks specified; API4—not found, bulk limit is 100; API9—not found, no public route change; API10—not applicable, no third-party API change.
Limitations: Did not run tests or gates, as instructed. Design review cannot verify planned implementation, race tests, or deployment topology.

## Dispositions

- F1 accepted: SOP D14 and BR12 name the draft-create exception (WO locks before the PO insert, `po.service.ts:1409`, `:1464`) and why it cannot form a cycle; AC15 already lists create as a writer.
- F2 accepted (FS10): api.md and new AC18 define the key per dialog open, a new key on payload change, reset after success, reuse on network retry.
