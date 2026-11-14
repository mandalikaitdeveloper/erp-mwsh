# L166 — Read a flag's readers before you state its effect

Date: 2026-11-14 · Area: process · Source: user · Status: active
Keywords: flag, claim, is_others, others, forecast, setter, reader, domain

## Symptom

During the item master design (2026-11-15), the agent told the user that an RM with `is_others` leaves the forecast, citing `setForecastEligibility`. The user answered: "sok tau kamu padahal is_others ini nantinya masuk ke forecast".

## Cause

The agent inferred the effect from the setter name and did not read the readers. The readers show an "Others" forecast group that is still forecast (`apps/web/src/app/(application)/forecast/others.tsx`, `forecast/forecast.service.ts:256-265`). Only the recipe, the discontinue counts, and the BOM safety exclude it.

## Rule

Before you tell the user what a flag does, read every reader of it; a setter name is no evidence.

## Guard

`docs/conventions/discovery.md` §1 now holds the rule, next to the codebase discovery steps that every design reads.

## Evidence

The correction in the item master design conversation on branch `feature/item-master`; the module docs held no such claim, so no doc fix was needed.
