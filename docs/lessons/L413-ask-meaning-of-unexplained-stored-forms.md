# L413 — Ask what an unexplained stored form means before a default

Date: 2026-12-01 · Area: process · Source: user · Status: active
Keywords: discovery, legacy, prefix, default, guessing, question, format, feature-discovery

## Symptom

Discovery of the PO number format asked "Prefix of a `FRAGRANCE` PO?" with the default "follow the supplier source", marked [Guessing].
The user chose it. Then the user wrote: "Kode PRO untuk pembelian operasional (non Raw mat). Kode FOM, FOP, FOF untuk pembelian fragrance oil Mandalika, Performance, dan Flamboyan".
The answer, two rules, and four examples of the module README were replaced.

## Cause

The findings already listed the stored forms `FOM...` and `PRO...` (L322). The agent treated them as unknown history.
It proposed a default for the fragrance prefix before it asked what those forms mean.

## Rule

Before a default for a value form, ask the user what each unexplained stored form means.

## Guard

none yet. A line in `feature-discovery` step 6 is a fold candidate, next to the L322 line.

## Evidence

`docs/modules/purchase/po-number-format/README.md` → Clarifications, Session 2026-12-01: Q3, the user message, and Q9.
