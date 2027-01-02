# CODE branch review r1 — po-eta-display

- Reviewer: codex gpt-6-luna high, through an Orca worker (dispatch ctx_eabc4f8f12cb) in the detached review worktree; `git status` empty after the review.
- Reviewed commit: 56d135ac0 (diff aff8dd79f..56d135ac0)
- Prompt: /tmp/po-eta-display/review/code-r1-orca.spec

Verdict: APPROVED
Summary: [Certain] The reviewer checked the frontend change T6–T9 against BR1, BR7, BR9, BR11–BR13, AC1, AC9, AC16, AC18–AC27, `ui.md`, plan notes N1–N4, and the frontend rules. It found no defect and no open high or medium finding. The N4 `Tooltip` deviation is n/a: `po-item-view-table.tsx` has no `title`. The list items dialog stays unchanged by the scope decision.

Findings:
- None

Coverage: Files checked: `po-arrival-estimate.ts`, `po-arrival-segment-text.ts`, `components/po-arrival-segments.tsx`, `po-detail-items.tsx`, `po-item-view-table.tsx`, `po-lines-table.tsx`, `po-print.ts`; tests `po-arrival-estimate.test.ts`, `po-arrival-segment-text.test.ts`, `components/po-arrival-segments.test.tsx`, `components/po-detail.test.tsx`, `components/po-item-view-table.test.tsx`, `po-print-preview.test.ts`; the frontend rule catalog, `docs/DESIGN.md`, the module README and `ui.md`, the plan, and the FE security evidence. Integrity: idempotency — n/a, no mutation; races — n/a, the open state is local to each table; N+1 — not found, the strip reads the detail response and the toggle sends no request. OWASP Top 10:2025 / API Top 10:2023: A01 / API1, API5, API7 — not found; A02 / API8 — n/a; A03 — n/a; A04 — n/a; A05 — not found, print item details pass through `escapeHtml` (`po-print.ts:203`); A06 / API6 — not found, print omits segment internals and the comparison (BR9); A07 / API2 — n/a; A08 — n/a, the helper only selects backend values; A09 — n/a; A10 — not found, null dates and missing segments render the documented states; API3 — n/a; API4 — not found; API9 — n/a; API10 — n/a.
Limitations: No tests or gates run, as instructed. Visual evidence at desktop and 390 px waits for QA T13.
