# L587 — A review round updates the Handoff Next list

Date: 2026-12-19 · Area: process · Source: review · Status: active
Keywords: handoff, plan, next, state, review, round, successor, delta

## Symptom

Finding F12 (low) of `docs/reviews/2026-12-19-qc-ba-number-photos-code-fe-r3.md`: the plan's Handoff State named CODE fe r3 on the new delta.
Item 2 of the Next list still asked for r2 since `0664f7c9b`, so a successor could repeat an old round.

## Cause

The round 2 update edited the State line only. The Next list held the same fact in a second place.

## Rule

After each review round, update both the Handoff State and the Next list to the last reviewed commit.

## Guard

None yet: the builder updates both parts of the Handoff in the commit of each review record.

## Evidence

The fix commit of CODE fe r3 (plan Handoff).
