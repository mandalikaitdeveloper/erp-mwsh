# L471 — A named case per clause in a plan

Date: 2026-12-04 · Area: process · Source: review · Status: active
Keywords: plan, Verification, case id, clause, constraint, CHECK, Elements, 401, 403, 413, reset, L007, L217, L268, L230, L261

## Symptom

The PLAN reviewer found ten medium gaps (F4–F6, F9–F12, F15, F20). A Verification named an AC or a group, for example "the CHECK rules". It did not name the single cases. A missing overlap test or a missing 401 test could pass that plan.

## Cause

The author checked that each AC number was in a task row. L007, L217, L261, L268, and L230 ask for one test per clause, constraint, and `Elements` row. A summary line hides which ones are absent.

## Rule

In a plan, give each AC clause, constraint, state row, and Elements row a named case that can fail.

## Guard

None yet. Follow-up for the next lessons fold: add the line to `.agents/skills/feature-plan/SKILL.md`. A skill edit needs its own `docs/` branch and review (flow §2.0). The plan of this change shows the form: case IDs under `## Verification cases`, and the coverage tables point to them.

## Evidence

Review `docs/reviews/2026-12-04-qc-sampling-standard-plan-r1.md` findings F4, F5, F6, F9, F10, F11, F12, F15, F20. The fix is `docs/plans/2026-12-04-qc-sampling-standard.md` → Verification cases, Coverage.

2026-12-04, PLAN review r2: findings F11, F12, F14, F16, F21, and F22. A named case can still pass on a wrong build. Give each bound its own invalid row and a valid control at the bound. Compare the stored rows before and after each refusal. Add a positive control to each access refusal. Assert the rendered value of each AC variant, not only the first one.

2026-12-04, PLAN review r3: findings F3 and F9. A 422 case must name its code: a domain 422 takes another path than a validation 422. Copy the result of a UI rule from `ui.md` with a worked example, not in new words.

2026-12-04, PLAN review r4: finding F5. A case marked fail first must fail on the present code. Assert the new value, such as the exact key, not a count that already holds.

2026-12-05, PLAN delta review d3: findings F7 and F8. A contract decision added two rules: at most three decimal places for AQL, and a nonblank document code and revision on publish. Give each new rule a value that breaks only that rule: a fourth decimal inside the range, a text of white space.

2026-12-05, PLAN delta review d4: finding F8 again. Use the same breaking value on each layer that checks the rule. A tab breaks the CHECK and the service check; a space does not prove the service check.
