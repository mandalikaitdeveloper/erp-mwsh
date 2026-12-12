# CODE review r1 — branch S2, slice k2 — termin-tracking S2

- Reviewed SHA: 230199830 (base 861dfa368)
- Reviewer: codex exec -s read-only, model gpt-6-luna, effort medium
- Spec: /tmp/purchase-termin-tracking-s2s4/code/branch-s2-r1/spec-k2.txt; diff /tmp/purchase-termin-tracking-s2s4/code/branch-s2-r1/k2.diff; git status before and after: unchanged

## Reply

```text
Verdict: REVISE  
Summary: [Certain] Perilaku pembayaran pertama, estimasi selesai, idempotensi, race, dan query count utama memiliki pengujian. Namun status pembayaran “aktif” dibaca berdasarkan `status: "ACTIVE"`, sementara pembatalan mungkin mengubah status PO sebelum transaksi pembayaran berikutnya; perilaku itu belum dibuktikan untuk PO yang pembayarannya dibatalkan.

Findings:
- id: F1
  severity: medium
  rule: T01, T07, BR15
  path: apps/api/src/modules/application/purchase/po/payment-term/payment-term.service.ts:167
  evidence: Pemicu produksi bergantung pada `payments.length === 0`, dengan `payments` hanya mengambil baris berstatus `ACTIVE` (sekitar baris 134). Tes AC20 membuktikan pembayaran kedua tanpa pembatalan tidak memulai ulang produksi; AC24 membuktikan pembatalan tidak mengubah baris produksi. Tidak ada tes untuk pembayaran baru setelah pembayaran pertama dibatalkan. Pada skenario itu, pembayaran aktif kembali nol dan pemicu berjalan lagi; jika baris produksi masih `IN_PRODUCTION`, filter kandidat melewatinya, tetapi baris `WAITING` yang tersisa dapat dimulai pada pembayaran berikutnya. Ini belum membuktikan apakah aturan “pembayaran pertama” berlaku sekali sepanjang riwayat atau sekali per siklus pembayaran aktif.
  fix: Tambahkan tes service yang mencatat pembayaran pertama, membatalkannya, lalu mencatat pembayaran baru. Pastikan perilaku baris `WAITING` sesuai BR15/BR20 dan tetapkan aturan eksplisit bila perlu menjaga status “pernah mulai” terpisah dari jumlah pembayaran aktif.

Coverage: Diff k2 dibaca seluruhnya dalam chunk; dibuka `payment-term.service.ts`, `po.service.ts`, `tracking-auto-start.shared.ts`, `purchase-order.mapper.shared.ts`, skema produksi Prisma, tes `payment.auto-start`, `payment.routes`, `po.list-estimate`, fixture pembayaran dan cleanup terkait; bagian relevan modul `README.md`, `flow.md`, `data.md`, `api.md`, rencana, aturan backend, testing policy, checklist review, dan bukti security backend/frontend.

Limitations: Tes tidak dijalankan sesuai instruksi. Tidak memeriksa slice k1, k3, k4, atau k5; UI dan nilai render AC16/AC17 berada di slice lain. Tidak menjalankan pemeriksaan atau scan; bukti security dibaca dari dokumen yang tersedia.
```

## Dispositions

- F1 (medium) accepted as a test: the rule is "the first ACTIVE payment" (flow.md → Slice S2 rule 1: the ACTIVE count before the insert is 0, LEGACY included), so after a cancel the next payment runs the start again; rows already started are skipped (rule 3). A service test records a payment, cancels it, records a new one, and proves started rows keep their values and a WAITING row without actual dates starts.
