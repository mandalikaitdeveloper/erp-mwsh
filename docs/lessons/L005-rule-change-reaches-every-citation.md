# L005 — Change a rule in every place that cites it

Date: 2026-10-20 · Area: docs · Source: review · Status: active
Keywords: S01, T02, FS01, checklist, rule change, grep

## Symptom

Four review rounds each found one more place where the S01 authenticated-only exception was missing: T02, FS01, a checklist, a template.

## Cause

The author changed the rule row and the skill in front of it. Other files cite the same rule and kept the old text.

## Rule

Before you change a rule, grep its id and key phrase repo-wide, and change every hit together.

## Guard

`.agents/skills/lessons-learned/references/review-lessons.md` → A rule change must reach every place that cites the rule. ERP commit of this lesson ported the S01 exception to every T02 and 403 citation.

## Evidence

Commit a3f5bf11 (2026-10-20) added this lesson. The source incident came from an earlier project; its records are not in this repo.
