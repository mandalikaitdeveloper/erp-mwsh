# L513 — Give a server-searched picker serverSearch

Date: 2026-12-09 · Area: frontend · Source: review · Status: active
Keywords: SelectFilter, serverSearch, combobox, search, filter, label, picker, server

## Symptom

CODE fe r1 F7: the version picker of "Keputusan Kualitas" searched on the server, then filtered the server results again by label. A version that matched on the server could disappear from the list.

## Cause

The combobox primitive filtered its options by label whenever search was on. It had no mode for results that the server already filtered.

## Rule

Give a server-searched SelectFilter the serverSearch prop; without it the picker filters server results by label.

## Guard

The `serverSearch` prop of `apps/web/src/components/ui/form/select.tsx:216` skips the local filter (line 261). The FE-fix-r2 caller tests cover it. No lint checks that a server-searched caller sets it.

## Evidence

Review `docs/reviews/2026-12-09-qc-sampling-standard-simplify-code-fe-r1.md` finding F7; fix commit `dde53b51c`.
