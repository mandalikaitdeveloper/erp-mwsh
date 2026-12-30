# L691 — Calculate a need per item

Date: 2026-12-30 · Area: docs · Source: review · Status: active
Keywords: need, stock, target, total, netting, per product, option, question, AskUserQuestion, Kebutuhan Produksi, discovery

## Symptom

The question about the stock target of P7 named 36,140 pieces for 40 days. The number per product was 64,596. The user chose between wrong numbers and had to answer again.

## Cause

The first number was the target of all products minus the stock of all products. 42 products had more stock than their target, and this surplus reduced the need of the others.

## Rule

Calculate a need per item before you add it, because a surplus of one item never covers another.

## Guard

none yet. A second script that calculates per item, before a question names the total, would catch it.

## Evidence

P7 Q6 and Q11 on `feature/production-need`.
