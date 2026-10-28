# Design review r17 — wo-single-approval

Reviewed commit: ab258b73 · Reviewer: codex-cli 0.163.0 · Model: gpt-6-luna · Effort: high · Mode: read-only

Verdict: REVISE  
Summary: [Certain] Bulk approval UI lacks acceptance coverage in both required screens. BR11 also lists service enforcement while data.md specifies a database trigger.

Findings:
- id: F1
  severity: medium
  rule: FQ02
  path: docs/modules/purchase/wo-single-approval/README.md:102-120; docs/modules/purchase/wo-single-approval/ui.md:5-26
  evidence: AC1 covers service and route only; AC24 covers the 100-row cap. UI defines bulk selection in Recommendation and Purchase Draft, but no acceptance criterion tests selection, permission gating, partial failures, or action in both screens.
  fix: Add UI acceptance criteria and component tests for bulk approval in both screens, including permission gating and failed-row feedback.
- id: F2
  severity: low
  rule: D13
  path: docs/modules/purchase/wo-single-approval/README.md:88; docs/modules/purchase/wo-single-approval/data.md:13,29-30
  evidence: BR11 lists enforcement as `service`; data.md also requires a deferred database trigger under D13. SOP decisions table omits D13.
  fix: List service and database trigger under BR11 enforcement, and add D13 to SOP decisions.

Coverage: AGENTS.md, CLAUDE.md, product context; five target docs; purchase approval hierarchy README; legacy business-flow §§2, 4, 5, 6; backend and frontend rules; reviews r1–r16 and dispositions; cited Prisma, Work Order, candidate, approval, PO, amend, shared schema, permission, and error code paths. Rejected r6 finding remains rejected; no new evidence reopens it.  
Limitations: No tests or gates run, as instructed. Implementation and deployment topology not verified.

## Dispositions

- F1 accepted (FQ02): AC25 covers bulk selection, permission gating, category lock, and failed-row feedback in both screens.
- F2 partly accepted: BR11 enforcement now names the deferred DB trigger. The SOP D13 row already exists (`README.md:151`, added in r5); no change there.
