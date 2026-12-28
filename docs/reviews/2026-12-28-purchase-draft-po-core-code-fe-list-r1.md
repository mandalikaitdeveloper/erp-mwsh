# CODE review r1 — purchase-draft-po-core, track fe-list

- Reviewed commit: `79363364ce` (diff `1cec274f52..79363364ce -- apps packages`, tasks T36-T39)
- Reviewer: Codex CLI `codex exec -s read-only`, model gpt-6-luna, effort high, `CODEX_HOME=~/.codex`; slices: pu1-felist-c1-s1 pu1-felist-c1-s2; each in a detached review worktree; `git status --short` empty after each run
- Author: claude:sonnet (Orca worker)
- Verdict: REVISE (1 medium)

## Reply — pu1-felist-c1-s1

Verdict: APPROVED  
Summary: [Certain] I found no open high or medium findings in the reviewed fe-list change. I did not run tests or gates, as instructed.

Findings:
- None.

Coverage: AGENTS.md; product context; draft PO module README, API, and UI docs; plan track T36–T39 ownership and ledger context; self-review evidence; all listed focus files; reviewed changed-file context and saved diff; frontend rule catalog and review/design/UI checklists; backend rule and review/auth checklists; DESIGN.md; testing policy. Checked the list guard, URL/tab mapping, list queries, status control, documented acceptance criteria, and the stated idempotency, concurrency, and N+1 scenarios.

Limitations: Tests and gates were not run. The review was based on the specified commit and saved diff.

## Reply — pu1-felist-c1-s2

Verdict: REVISE  
Summary: [Certain] Bulk selection and submission are unavailable on mobile-sized screens. The table enables selection only in the desktop layout, while the mobile layout renders cards without selection controls.

Findings:
- id: pu1-felist-c1-s2-F1
  severity: medium
  rule: AC14
  path: apps/web/src/features/purchase/po/components/po-infinite-lists.tsx:85
  evidence: The desktop-only `PurchaseOrderListTable` receives `selectable` at lines 85–97. The mobile card layout at lines 99–104 renders `PurchaseOrderListCard` without selection props or a bulk action. The UI spec requires “checkbox per row and in each card” and associates selection with AC14 (`docs/modules/purchase/draft-po-management/ui.md:112`). Buyers using the mobile layout cannot select drafts or revisions to bulk submit.
  fix: Add selection controls to mobile cards and connect them to the same selection state and bulk action, or provide an equivalent mobile selection workflow.

Coverage: Read AGENTS.md, product context, purchase draft PO module docs, plan task rows T36–T39, the fe-list security evidence, the six focus components, and the supplied focus test files. Checked the UI spec’s PO list and bulk dialog requirements, including AC14, AC15, AC29, and AC30. Inspected the listed rule catalogs and review checklists for applicable UI, authorization, integrity, and test rules. No tests or gates were run.

Limitations: I could not verify the complete saved diff or every listed changed file in full because the available tool output truncated large reads. Backend bulk-submit idempotency, concurrency, and query behavior were not independently inspected in source; this finding concerns the frontend mobile selection path.

## Dispositions

- pu1-felist-c1-s2-F1 (medium): accepted. Fix `522cf82ece` (Orca dispatch ctx_12991f99743c) adds selection to the Draft and Revision cards and a mobile bulk bar. Checked in r2.
