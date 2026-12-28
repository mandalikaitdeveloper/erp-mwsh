# L669 — Test an opname before the posting

Date: 2026-12-25 · Area: docs · Source: user · Status: active
Keywords: opname, posting, finish, started, half-made, setengah jadi, double count, reversal, pembalik, late date, acceptance criteria, discovery, STOCK_INSUFFICIENT

## Symptom

The requirements of the production result (P3) post the used materials only at "Selesai Produksi". The user then described half-made goods that wait for late material. An opname in between counts the used bottles as missing and posts the loss. The finish needs them again and is refused.

The first draft of the opname of returned goods repeated the gap. It refused waiting documents only. A review found three documents that post after the opname: a BA with an old date, a BA pembalik, and a result that is opened again.

## Cause

The discovery tested an opname that is active during the finish (P3 BR38). It assumed that each run ends on its day. So it did not test an opname that starts and ends between the use and the posting. The later draft looked at the documents that are open at the start, not at those that come after it.

## Rule

For each stock document, write an example with an opname before its posting, its reversal, and its late entry.

## Guard

`docs/modules/warehouse/stock-opname-return/README.md` BR16 (open documents), BR20 (late date), and BR25 (reversal). `docs/modules/production/rework/README.md` BR26 to BR28 and W6. No line in `feature-discovery` yet; that is a follow-up.

## Evidence

The user message of 2026-12-25 about half-made goods; P3 BR20 and BR38 on `feature/production-result`; stock-opname BR20. The review of 2026-12-25 on `feature/stock-opname-return`; P8 BR24; item-stock BR68.
