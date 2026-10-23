# L007 — Every business rule needs a test before the gates

Date: 2026-10-20 · Area: process · Source: review · Status: active
Keywords: business rule, BR, test map, coverage, plan

## Symptom

A code review found a business rule of the module docs with no test, after the security gate had passed.

## Cause

The plan mapped acceptance criteria to `Verification`, but not each business rule. The gap stayed hidden until review.

## Rule

Before the security gate, map every business rule to a test name; a rule with no test is not implemented.

## Guard

`.agents/skills/feature-plan/SKILL.md` checklist (acceptance criteria and business rules map to `Verification`); `.agents/skills/backend-security-review/SKILL.md` checklist (business-rule-to-test map).

## Evidence

Commit a3f5bf11 (2026-10-20) added this lesson. The source incident came from an earlier project; its records are not in this repo.
