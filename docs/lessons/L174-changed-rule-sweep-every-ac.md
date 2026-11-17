# L174 — A changed rule sweeps every AC of the module

Date: 2026-11-17 · Area: docs · Source: review finding · Status: active
Keywords: business rule, acceptance criteria, discovery, delta, contradiction, Standard

## Symptom

The design delta of `bugfix/forecast-run-horizon-display` changed BR18 (a URL horizon now sets the
table for its viewer). AC15 still said "every reader gets 6" after a shared horizon change. The
Codex DESIGN+PLAN review found the contradiction (finding F6, round 1).

## Cause

Discovery rewrote only the rule and the AC with the same ID. It did not search the other rows of
the module README for the old behavior.

## Rule

When a delta changes a rule, grep the module README for its key term and fix every AC that states the old behavior.

## Guard

`feature-discovery` step 6.4 says "Replace text that the answer makes wrong." It names no grep; a skill line for the sweep is a follow-up.

## Evidence

`docs/reviews/2026-11-17-forecast-run-horizon-display-design-plan-r1.md` → F6; fix in the same commit.
