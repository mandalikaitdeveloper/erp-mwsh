# L698 — Chain each undo step

Date: 2026-12-31 · Area: docs · Source: review · Status: active
Keywords: undo, reopen, reversal, cancel, rule, interaction, example, simulation, discovery, ready

## Symptom

The check of the P10 requirements was green: each rule had an example, and each number was right. A second reviewer then found five rules that broke each other. One of them: a reopened production result put 12 pieces back into stock that QC already had.

## Cause

Each example tested one rule from a clean start. No example ran an undo, a cancel, or a reopening after another rule had moved the stock.

## Rule

Before the Ready, run each undo and reopen step through all rules of the document, with real numbers.

## Guard

none yet. A random simulation of finish, check, cancel, and reopen took one minute to write. It failed in 3,408 of 20,000 runs, and in none after the repair of BR8.

## Evidence

`docs/modules/purchase/supplier-claim/README.md` BR8, BR9, BR12, BR22, BR27, with AC9, AC10, AC13, AC23, AC27, and AC28.
