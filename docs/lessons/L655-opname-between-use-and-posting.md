# L655 — Test an opname before the posting

Date: 2026-12-25 · Area: docs · Source: user · Status: active
Keywords: opname, posting, finish, started, half-made, setengah jadi, double count, acceptance criteria, discovery, STOCK_INSUFFICIENT

## Symptom

The requirements of the production result (P3) post the used materials only at "Selesai Produksi". The user then described half-made goods that wait for late material. An opname in between counts the used bottles as missing and posts the loss. The finish needs them again and is refused.

## Cause

The discovery tested an opname that is active during the finish (P3 BR38). It assumed that each run ends on its day. So it did not test an opname that starts and ends between the use and the posting.

## Rule

When a document uses goods before it posts them, write an example with an opname in between.

## Guard

`docs/modules/production/rework/README.md` BR26 to BR28 (half-made pieces post their materials at the finish) and W6. No line in `feature-discovery` yet; that is a follow-up.

## Evidence

The user message of 2026-12-25 about half-made goods; P3 BR20 and BR38 on `feature/production-result`; stock-opname BR20.
