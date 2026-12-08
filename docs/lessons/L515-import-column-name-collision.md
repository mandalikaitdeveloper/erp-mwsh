# L515 — Check the import header list before naming a column

Date: 2026-12-08 · Area: process · Source: execution · Status: active
Keywords: import, csv, column, header, collision, design

## Symptom

The S8 design named the FG item import column `LEAD TIME` for the forecast lead time. The contract worker found that `LEAD TIME` already holds the supplier lead time from S2B.

## Cause

The design copied the old FG master header names and did not read the header list of the item import it changed.

## Rule

Before a design names a new import column, read the existing header list of that import.

## Guard

The column is `FORECAST LEAD TIME`. Guard: none yet in a skill; this lesson.

## Evidence

T4 worker question (plan ledger row T4), `docs/modules/forecast/fg-items/README.md` → Clarifications (decision during T4).
