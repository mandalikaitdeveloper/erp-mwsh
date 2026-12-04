# L438 — ARC commits need an attribution path

Date: 2026-12-04 · Area: process · Source: review · Status: active
Keywords: positions, attribution, signature, ARC PR, integration PR, check-positions, team mode, QA holder

## Symptom

The PLAN reviewer found F17 (medium). The plan put `ARC` commits on the feature branch and named no proof of their author. `QA` has another holder, so the integration PR would give those commits to the `QA` login.

## Cause

`docs/team.md` → Position guard asks for a verified signature or a PR into the branch. Every earlier team plan had one holder for `ARC` and `QA`, so no plan had to name the path.

## Rule

When ARC and QA holders differ, plan a signed commit or an ARC PR for each ARC commit.

## Guard

None yet. Follow-up for the next lessons fold: add the line to `.agents/skills/feature-plan/SKILL.md`. A skill edit needs its own `docs/` branch and review (flow §2.0). The CI `positions` job fails the integration PR when the path is missing.

## Evidence

Review `docs/reviews/2026-12-04-qc-sampling-standard-plan-r1.md` finding F17. The fix is the plan section `Commit attribution`.
