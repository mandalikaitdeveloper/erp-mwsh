# Plan: RM search toolbar and signature history

Date: 2026-12-28 · Branch: `feature/responsive-rm-recommendations` · Tier: Fast · Job: feature
Module: [Forecast RM](../modules/forecast/recommendation-responsive/ui.md)

## Brief

- Keep rows below the sticky search toolbar when the page scrolls on desktop and mobile.
- Restore access to signature history for legacy RM groups. Keep existing signing permissions and actions.
- Check the failed signature image in the supplied screenshot. Preserve the signer and timestamp when an image fails.
- Keep the existing API, data, other screens and the new approval workflow unchanged.

## Design

- The application scroll container has responsive padding. Align the toolbar with its visible edge as in `object-page.tsx`.
- Test both scroll containers and the selected state. Record a reusable check in the frontend lessons.
- `recommendation-unit-panel.tsx:242` returns early for legacy units before rendering the disclosures in E15.
- Reuse the existing expandable Riwayat and its paginated history read below the legacy signature panel on responsive RM only.
- `recommendation.history.shared.ts:115` includes signature and cancellation events. Do not generate events from the current status.
- Verify the existing one-retry fallback for an unavailable image when the refreshed URL stays unchanged.

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Verification | Depends |
|---|---|---|---|---|---|---|---|
| T1 | fe | FE | ui | `apps/web/src/features/forecast/rm/components/index.tsx`, RM index test, `docs/lessons/` | frontend-design, frontend-ui, frontend-testing, lessons-learned | DS-L05, DS-L07. Reproduce the gap. Check toolbar and selection placement in Chrome after scrolling on desktop and phone. | – |
| T2 | fe | FE | ui | `apps/web/src/features/forecast/recommendation/components/recommendation-unit-{panel,tabs}.tsx`, signature panel, affected tests | frontend-ui, frontend-testing | FS01, FU04. Check history on demand, group and month scope, finished units, unchanged actions and unavailable images. | T1 |
| T3 | fe | FE | self-review | This plan, FE security evidence | frontend-security-review, frontend-verify | Check the changed paths and affected tests only. Defer full gates until push. Hand off locally. | T2 |

## Execution Context

- Plan approved: user, 2026-12-28. Local browser checks and affected tests only.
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
