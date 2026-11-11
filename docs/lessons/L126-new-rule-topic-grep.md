# L126 — A new rule contradicted rules that other skills already hold

Date: 2026-11-11 · Area: docs · Source: review · Status: active
Keywords: new rule, skill, contradiction, topic, grep, DESIGN.md, frontend-design, review

## Symptom

The DESIGN review of the new `frontend-design` skill returned REVISE with 14 medium findings.
Seven of them were new rules that contradicted a rule another skill already held.

- `export-csv` already ruled the CSV export content.
- FD04 already ruled `page` in the URL.
- `frontend-forms` already ruled the disabled save button and the unsaved-change guard.
- The `frontend-ui` references already showed the create action place and the confirm label.
- DS-E02 already ruled the shadow tokens.

## Cause

The author wrote each rule from the source guideline and checked only the files it planned to
edit. It did not search the other skills and rule catalogs for the same topic before it wrote
the rule. L005 covers a change to an existing rule id. A new rule has no id to grep, so that guard did
not fire.

## Rule

Before you write a rule on a topic, grep that topic in the skills and rule catalogs, then align.

## Guard

`.agents/skills/frontend-design/SKILL.md` → "Change a rule", step 1: grep the topic in
`.agents/skills/`, `docs/DESIGN.md`, and `frontend-dev-flow/references/rules.md` before the rule
is written. No script check yet.

## Evidence

`docs/reviews/2026-11-11-frontend-fiori-design-design-r1.md`, findings F1, F5, F7, F8, F10, F13,
F14, reviewed commit `d030f0d5`.
