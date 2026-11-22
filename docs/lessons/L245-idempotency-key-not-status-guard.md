# L245 — Design a stored idempotency key for every stock post

Date: 2026-11-22 · Area: process · Source: review · Status: active
Keywords: idempotency, S11, status-guard, design, stock, post, review

## Symptom

The PLAN review r1 of the stock opname found F1 (medium). The design guarded post and approve
only by the opname status, so a replay got 409. S11 requires a stored key and the first result.

## Cause

The design chose the concurrency guard from the lock rules (D12–D14) and did not read the S11 row
of `backend-dev-flow/references/rules.md`. No discovery step pointed at S11 for a stock post.

## Rule

For a write that posts stock, money, or a document, design the S11 stored key, not a status guard.

## Guard

`docs/conventions/discovery.md` §1 item 3: a write that posts stock, money, or a document gets the
S11 stored key.

## Evidence

Review file `docs/reviews/2026-11-22-stock-opname-plan-r1.md`. Branch `feature/stock-opname-gudang`.
