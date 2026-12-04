# L387 — Raise a shared URL field cap in every reader

Date: 2026-12-04 · Area: frontend · Source: execution · Status: active
Keywords: URL, search, take, shared, section, cap, validateSearch, forecast, settings, regression

## Symptom

After PR #719, Forecast Settings → Anchor Group accepted 250 or 500 rows per page; switching to Groups then answered 422 `VALIDATION_ERROR`, because Groups still capped `take` at 100.

## Cause

The settings sections share one URL `take` (`use.settings.ts:78`) and a section switch keeps it. #719 widened the anchor, buffer, and history schemas but not the group schema, and the audit listed only screens with a broken select, not every reader of the shared URL field.

## Rule

When sections share a URL search field, raise its cap in every section schema that reads it.

## Guard

Tests: `use.settings.test.tsx` (a take of 250 left by Anchor gives a group query that `QueryForecastGroupSchema` accepts) and `group-list.test.tsx` (options 10–500). No lint yet.

## Evidence

Hotfix `hotfix/forecast-group-page-size` (b5e8a1bd6, 32fe7960e); `docs/reviews/2026-12-04-forecast-group-page-size-code-r1.md`.
