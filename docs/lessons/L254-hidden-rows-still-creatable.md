# L254 — A reader of rows another screen hides

Date: 2026-11-23 · Area: process · Source: user · Status: active
Keywords: hidden, status, filter, precondition, recipe, discontinue, blind-spot, cross-module

## Symptom

PPIC reported that PRINCESS Parfum Intense FG are DISCONTINUE but missing on Forecast Discontinue. The Recipes tab "missing" did not list them either. In the development database 102 of 165 live DISCONTINUE FG had no recipe and showed on no screen.

## Cause

Commit `c2f50e0c3` hid DISCONTINUE FG from Recipes. Five weeks later Forecast Discontinue BR1 required a recipe line on a DISCONTINUE FG. Its plan assumed those recipes exist and did not check how a user creates one.

## Rule

Before a feature reads rows another screen hides or locks, check that users can still create those rows.

## Guard

The `feature-discovery` step 2 line "rows another screen hides" (L254).

## Evidence

`docs/modules/forecast/recipe-discontinue/README.md` (Codebase findings, Data); user words 2026-11-23: "Tapi di BOM ... tidak ada juga datanya", "harusnya jangan di hide dari Recipes".
