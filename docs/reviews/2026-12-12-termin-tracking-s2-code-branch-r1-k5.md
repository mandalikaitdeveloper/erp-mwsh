# CODE review r1 — branch S2, slice k5 — termin-tracking S2

- Reviewed SHA: 230199830 (base 861dfa368)
- Reviewer: codex exec -s read-only, model gpt-6-luna, effort medium
- Spec: /tmp/purchase-termin-tracking-s2s4/code/branch-s2-r1/spec-k5.txt; diff /tmp/purchase-termin-tracking-s2s4/code/branch-s2-r1/k5.diff; git status before and after: unchanged

## Reply

```text
Verdict: REVISE
Summary: [Likely] Tanggal estimasi dan kondisi banner memiliki tes komponen yang relevan. Namun, tes belum membuktikan alih status dari dialog pembayaran ke banner pada halaman PO seperti diwajibkan FQ08.

Findings:
- id: F1
  severity: medium
  rule: FQ08
  path: apps/web/src/test/purchase/po/components/record-payment-dialog.test.tsx:142
  evidence: Tes memverifikasi callback `onRecorded` pada dialog, sedangkan tes banner merender `PaymentSavedBanner` secara terpisah. Tidak ada tes yang membuktikan bahwa setelah pembayaran terkonfirmasi, banner benar-benar muncul pada halaman PO yang tetap terbuka.
  fix: Tambahkan tes UI yang merender halaman PO bersama dialog, lalu buktikan pembayaran terkonfirmasi menampilkan banner pada halaman tersebut.

Coverage: Membaca seluruh diff k5 dalam potongan 150 baris; membuka `payment-saved-banner.tsx`, `record-payment-dialog.tsx`, `po-list-table.tsx`, `po-infinite-lists.tsx`, bagian terkait `po-detail.tsx`, tes terkait banner, tabel PO, daftar infinite, dialog pembayaran, dan formatter tanggal. Membaca `frontend-dev-flow/references/rules.md`, checklist skill review frontend, `docs/conventions/testing-policy.md`, bagian relevan `docs/DESIGN.md`, `docs/modules/purchase/termin-tracking/ui.md` dan `flow.md`, plan, serta bukti security frontend.

Limitations: Tidak menjalankan tes sesuai instruksi. Tidak memeriksa file slice lain, backend, atau kebenaran hasil tes yang tercatat dalam bukti security.
```

## Dispositions

- F1 (medium) accepted (FQ08): a UI test renders the PO detail with the payment dialog; a confirmed save shows the banner on the page (AC35).
