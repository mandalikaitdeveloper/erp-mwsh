# L682 — Match the success signal

Date: 2026-12-28 · Area: docs · Source: execution · Status: active
Keywords: success signal, parallel run, decision, contradiction, ready, problem and impact, go-live, discovery

## Symptom

Five Ready documents (P1, P2, P3, P8, and the rework) measured their success "in the parallel run". The user had decided on 2026-12-23 that the spreadsheet closes at once, because two places double the work.

## Cause

The success signal came from an older roadmap. Nobody compared it with the go-live rule, which stands a few lines below it in the same section.

## Rule

Before Ready, compare each success signal with the user's decisions; it must not need work that a decision forbids.

## Guard

`docs/modules/production/go-live/README.md` BR1 and "Changes to other slices". No line in `feature-discovery` yet; that is a follow-up.

## Evidence

P1 README, "Success signal" and "Go-live rule", on `feature/production-request`. The user answer Q1 of 2026-12-28.
