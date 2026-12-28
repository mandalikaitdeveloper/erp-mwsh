# Plan: Consistent RM recommendation cards

Date: 2026-12-28 · Branch: `feature/responsive-rm-recommendations` · Tier: Fast · Job: feature
Module: [Forecast RM](../modules/forecast/recommendation-responsive/ui.md)

## Brief

- Apply the responsive Kertas Tester card layout to FFO, FP Import and FP Local.
- Keep the message inside the card and separate it from the primary action at every width.
- Preserve actual workflow states, permission checks, signatures, dialogs and history. No data changes or backend changes.

## Design

- The local December 2026 copy marks the three other groups as legacy. Group membership can change by period.
- `recommendation-unit-panel.tsx:242` returns a separate panel for legacy units. Share one responsive shell across both flows.
- Preserve group and month, actual stage, server messages, WO totals, compact signatures and permitted actions.
- Keep signing and revocation in the legacy flow. A new-flow submission for a legacy unit would return 409.
- Both flows support Draft PO per WO, Riwayat and permission-gated Total Pembelian (`recommendation.service.ts:168–191`).
- The full-width Alert overflows with outer margins. Use inner padding. The absolute button overlaps the message.
- Reserve space for actions in normal layout. Use a full-width action on small screens. Keep long text inside the card.
- Preserve all non-responsive hosts, finished-unit restrictions, lazy reads and selection-independent unit scope.

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Verification | Depends |
|---|---|---|---|---|---|---|---|
| T1 | fe | FE | ui | Forecast recommendation unit panel, tabs, RM sign-off, signature components and their tests | frontend-design, frontend-ui, frontend-testing | DS-L05, DS-L07, FS01. Fail a layout and legacy parity test first. Test groups, finished states, grants, signing and old hosts. | – |
| T2 | fe | FE | verification | Affected test files and browser evidence | frontend-testing | Check desktop and phone layout, long text, alert edges, action gaps and lazy sections without writes. | T1 |
| T3 | fe | FE | self-review | This plan, frontend security evidence and UI notes | frontend-security-review, frontend-verify | Check the scoped diff, controls and data access. Only affected tests until push. Hand off locally. | T2 |

## Execution Context

- Plan approved: user, 2026-12-28. Local Chrome and affected tests only.
- Execution mode: 1 (after the Plan stop)
- Transport: inline
- Main executor: codex:gpt-6
- GitHub tracking: no
- Code reviewer: none
- Review cap: 2
- Finish: stop before push
- Team mode: team
- Positions: SA=n/a; ARC=Kujangga; BE=n/a; FE=Kujangga; QA=n/a

## Ledger

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| task | T1 | codex:gpt-6 | ecb50df4c4 → 921d6c6455 | Focused Vitest UI suites | 0 | Seven red cases first. 247 panel and sign-off tests plus 83 RM index tests passed. TypeScript reported no errors in all seven changed source and test files. |
| browser | T2 | codex:gpt-6 | 921d6c6455 | Local Chrome, synthetic unit responses, seeded API, no business writes | 0 | Verified all four groups. Tested widths from 320 to 1536 px, long labels, draft and submitted states. Checked each disclosure. Desktop gap changed from −4 to 12 px. Card overflow fell from 16 to 0 px. |
| self-review FE | T3 | codex:gpt-6 | 921d6c6455 | [Security evidence](../reviews/2026-12-28-rm-unit-card-fe-security.md), DS-L07 and L677 | 0 | Both flows retain server messages and their own actions. Scoped verification only. Stop before push. |
