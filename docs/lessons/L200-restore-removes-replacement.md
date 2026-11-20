# L200 — A fix that restores a removed section removes its replacement

Date: 2026-11-20 · Area: frontend · Source: user · Status: active
Keywords: restore, section, duplicate, replaced, regression, purchase, wo-siap-dibeli

## Symptom

The Draf & WO tab on `/purchase/po` showed every approved WO twice: in the restored "Kebutuhan dari WO" card and in "WO Siap Dibeli". The user said the original flow has two sections only.

## Cause

Bug fix `273925022` restored the candidate card that T13 (`44834e489`) had replaced. It kept "WO Siap Dibeli", the section that T13 added, and listed it as a non-goal. The plan never asked which of the two sections the user wants.

## Rule

When a fix restores a removed section, remove or merge the section that replaced it in the same plan.

## Guard

Page test: the tab renders no "WO Siap Dibeli" region. Skill line: `.agents/skills/frontend-dev-flow/references/rules.md`, next to L030 (added 2026-11-20 on `bugfix/purchase-wo-ready-duplicate` at the user's request, reviewed by codex:gpt-6-luna). The lesson stays active until this branch merges; a later fold on a `docs/` branch deletes this entry (`lessons-learned` → Fold, Keep).

## Evidence

User correction 2026-11-20. Plan `docs/plans/2026-11-20-purchase-wo-ready-duplicate.md`. Test `po-list-page.test.tsx` → "Draf & WO shows two sections only". Related: L030.
