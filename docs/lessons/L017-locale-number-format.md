# L017 — Format numbers with an explicit id-ID locale

Date: 2026-10-20 · Area: frontend · Source: user · Status: active
Keywords: toLocaleString, Intl.NumberFormat, locale, id-ID, thousands, separator, formatNumber

## Symptom

The FG stock summary showed `1,346` while the rest of the app shows `1.346`. The user asked: "1,346 kan menggunakan ',' ganti saja '.' supaya tidak bingung".

## Cause

Three components called `toLocaleString()` without a locale. The browser default locale (en-US) then picks the separators, so the output differs per machine and from the `id-ID` formatters in `apps/web/src/lib/utils/index.ts`.

## Rule

Never call toLocaleString() or Intl.NumberFormat() without a locale; use formatNumber or formatQuantity from lib/utils.

## Guard

`.agents/skills/frontend-verify/scripts/verify-greps.ts` check 6h flags `toLocaleString()` and `Intl.NumberFormat()` without a locale argument in features, routes, and components (test case in `verify-greps.test.ts`). The rule line sits in `frontend-ui` → Tokens and type.

## Evidence

Commit `ae4ccbfe` (fix(web): format stock quantities with the id-ID locale), PR #152.
