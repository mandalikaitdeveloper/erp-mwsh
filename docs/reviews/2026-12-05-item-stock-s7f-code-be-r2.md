# Review CODE contract + be r2 — item stock S7f

Reviewed SHA: `174278709` (delta `fd59d52b4..174278709`) · Reviewer: codex:gpt-6-luna effort medium, cli row · Author: claude:sonnet worker (fix dispatch `ctx_33e75f4fdbe6`)

Verdict: REVISE
Summary: [Certain] Putaran ini menambahkan race test untuk seluruh temuan yang diterima, dan saya menerima bukti penolakan a-F1 serta c-F2. Satu tes race posting pertama memakai delapan pemanggilan, di bawah ambang N ≥ 10 untuk jalur stok dalam panduan integrity.
Findings:
- id: F1
  severity: medium
  rule: T07
  path: apps/api/src/test/lib/item-stock-ledger.test.ts:1940
  evidence: Tes paralel untuk posting pertama ke saldo outlet baru hanya menjalankan delapan pemanggilan. Panduan integrity menetapkan N ≥ 10 untuk jalur stok; tes held-lock terpisah hanya menjalankan dua pemanggilan.
  fix: Naikkan jumlah pemanggilan paralel menjadi sedikitnya sepuluh dan sesuaikan ekspektasi saldo, jumlah movement, serta rantai qty_before.
Coverage: Seluruh `/tmp/item-stock-outlet/review-be-r2.diff`; `/tmp/item-stock-outlet/code-be-r1.md`; aturan T07, T08, D12–D14, S11; panduan integrity; helper race dan konteks service/tes terkait. Saya menerima penolakan a-F1: catatan sesi menyebut mismatch dokumentasi sudah diperbaiki dan `notes` memang tidak termasuk kontrak adjust. Saya menerima penolakan c-F2: bukti menunjukkan pola konversi `.toNumber()` mengikuti kontrak kuantitas stok yang sudah ada.
Limitations: Tidak menjalankan tes atau Git sesuai instruksi. Review dibatasi pada delta dan konteks yang diperlukan.
## Dispositions

- r2-F1 (medium, T07): **accepted**. Fix dispatch: ten or more parallel calls. The reviewer accepted the r1 rejections a-F1 and c-F2.
