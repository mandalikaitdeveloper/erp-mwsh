# L689 — Test a threshold on months

Date: 2026-12-30 · Area: docs · Source: review · Status: active
Keywords: threshold, limit, mark, capacity, 480, minutes, sample, week, evidence, real data, discovery

## Symptom

P1 marked each day above 480 minutes. The evidence was one week, with 2 of 6 days above it. Three months of real output then had 40 of 61 weekdays above it. The mark would have meant nothing.

## Cause

The day tabs hold one week only. The tabs with the output of each month were known, but nobody measured the threshold on them.

## Rule

Before a rule gets a threshold, test it on two months of real data and state how often it fires.

## Guard

none yet. A line in `feature-discovery` step 2 is a follow-up.

## Evidence

`docs/modules/production/request/README.md` on `feature/production-request`: "Real output per day", Q26, and BR56.
