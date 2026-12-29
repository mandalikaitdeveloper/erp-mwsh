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
| task | T1 | codex:gpt-6 | 7d04b9e96d → a20905f273 | `bun run --cwd apps/web test:ui src/test/forecast/rm/components/index.test.tsx` | 0 | The padding test failed with top-0. All 83 passed after the fix. See [L682](../lessons/L682-sticky-toolbar-scroll-padding.md) and DS-L07. |
| task | T2 | codex:gpt-6 | a20905f273 → 84c495d98a | Web test:ui for recommendation-unit-panel, recommendation-unit-tabs, rm-sign-off, signature-panel and sign-off-section | 0 | 110 passed. Both legacy history cases and the unchanged image URL failed before the fix. A later signature can retry the same URL. |
| browser | T1–T2 | codex:gpt-6 | 84c495d98a | Isolated local Chrome with synthetic legacy responses and 24 materials | 0 | Zero gap and page overflow at 390, 768 and 1536 px in both modes. One history GET on expand. Checked fallback, name and timestamp. |
| review | T3 | codex:gpt-6 | 84c495d98a | [Frontend security review](../reviews/2026-12-28-rm-toolbar-history-fe-security.md) | 0 | No new business writes or permissions. Defer full verification to push as requested. |

## Handoff

The original V2 HTML was unavailable locally. Verification used E14–E15, the supplied screenshots and the existing disclosure component.
Correction to the design note above: the history API returns submission and approval events but omits legacy `REVOKED` events.
See [History events](../modules/forecast/recommendation-approval/api.md#history-events). The UI displays the returned events without inventing cancellation records.
