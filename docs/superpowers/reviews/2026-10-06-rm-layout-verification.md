# RM layout follow-up verification

Approved scope: remove redundant group/visibility filter panel, adapt legacy
Recommendation layout to frontend-ui-design, hide only Master Forecast RM when
FG Forecast is active, preserve FFO/FP Import/FP Local recommendations. User also
authorized GET global-settings permission compatibility for RM-only readers.

## Shared test slot

Controller `/root` owns PostgreSQL `flamboyan_test` and Redis DB 1 exclusively
for settings route RED/GREEN runs via `/private/tmp/rm-review-test.ts`.
Wrapper validates targets, backs up both stores, and restores both on exit.
Owner records: `/private/tmp/rm-review-layout-settings-{red,green}.owner.json`.
No overlapping runner. Both runs exited and restored PostgreSQL/Redis; owner
records show `released:true` and `restored:true`.

## Implementation and reference

Legacy reference:
`/Users/mikaeladityan/Documents/DEVELOPMENT/mandalika/app/src/components/pages/recomendation-v2/index.tsx`.
Relevant layout: category title/actions, compact search/horizons, hidden WO view,
and eligible selection-only bulk actions. Flamboyan keeps shadcn, operational blue
semantic tokens, Poppins, mobile-first full-width layout, and existing formulas.

Removed redundant group tabs and visibility dropdown. Category navigation uses
sidebar; page title identifies category and source. The hidden WO view remains
accessible through a compact action. Bulk actions appear only after selection,
show eligible WO counts, and provide clear-selection; independent engine reset
shares this contextual bar. Removed duplicate panels and excessive card padding.

FG-active mode removes only the ALL sidebar item, redirects ungrouped route to
FFO before loading the master list, and responds to live settings changes.
Grouped routes remain available. Search reset preserves category. Sidebar global
query uses skipToken for actors without RM permission.

GET `/api/app/forecast/settings` now accepts forecast:read OR forecast:rm:read.
PUT and FG group reads keep their previous permission requirements.

## Fresh verification

- Mode/sidebar RED: 2 failed, 37 passed before implementation.
- Category-preserving reset RED: 1 failed, 7 passed before implementation.
- Scoped FE logic GREEN: 64 tests across 4 files.
- Scoped FE UI GREEN: 17 tests across 3 files.
- Settings route RED: 51 passed, 1 failed (RM-only read was 403).
- Settings route GREEN: 52 passed, 0 failed; RM-only GET 200 and PUT/groups 403.
- Web conventions, architecture (9 tests), TypeScript pass.
- Web production build passes.
- Dev HTTP with non-system, RM-only token: global settings 200 with
  fg_forecast_active=true; FG groups 403. No dev data changed; token not stored.
- Browser verification: skipped — not requested. Existing user exclusion retained;
  no rendered/browser proof claimed. TestSprite skipped — not requested.
- Prior full-suite evidence remains in earlier reports; unchanged scopes reused.

- API conventions: 0 errors/warnings; architecture: 21 tests pass.
- API TypeScript and production build pass; runner exited 0.
- Postman collection validation passes; workflow, parity, security quality and
  whitespace checks pass. Final changes remain uncommitted for this follow-up.
