# L026 — Confirm the physical flow before a stock rule

Date: 2026-10-22 · Area: process · Source: user · Status: active
Keywords: stock, paired, FG, RM, tester, anchor, BR8, double count

## Symptom

BR8 counted the member stock as RM stock plus paired FG stock. The user later explained that cut KT pieces arrive directly as FG stock. With RM stock rows present (for example KTB-GOR 82,100 in 2026-08), the rule counted the same paper twice and lowered the recommendation.

## Cause

The design asked only where the FG stock should show ("taruh di stock RM juga stock FG"). It did not ask where a received item is booked and whether it moves between RM and FG stock. The legacy rule (RM stock, FG stock only when RM is 0) was replaced without that question.

## Rule

Before you add two stock sources into one number, ask where a received item is booked and how it moves between them.

## Guard

`feature-design` question batch: a stock rule that combines RM and FG stock needs the receipt and transfer path in its SOP decisions row. none yet as a check.

## Evidence

`docs/modules/forecast/anchor-group/README.md` BR8 (2026-10-22 decision); plan Addendum A3; dev data `rm_stocks` KT rows 2026-04 and 2026-08.
