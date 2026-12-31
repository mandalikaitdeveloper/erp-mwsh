# L708 — Ledger rows landed in the Tasks table

Date: 2027-01-01 · Area: process · Source: execution · Status: active
Keywords: ledger, plan, perl, regex, table, separator, tasks

## Symptom

Two plans had their ledger rows in the Tasks table and an empty Ledger table. One was merged to `staging` (#1251), and the
other was on its bugfix branch.

## Cause

A perl edit inserted the rows after the first match of the separator `|---|---|---|---|---|---|---|`. The pattern also
matches the first seven cells of the Tasks separator. The Tasks table comes first in a plan.

## Rule

Insert ledger rows below the Ledger header; never anchor a script edit on the first table separator.

## Guard

None yet. Read the Tasks table after each scripted ledger edit.

## Evidence

`docs/plans/2026-12-31-po-ordered-tab-item-only.md` and `docs/plans/2027-01-01-qc-decision-key-flake.md`, fixed on branch
`bugfix/qc-decision-key-flake`.
