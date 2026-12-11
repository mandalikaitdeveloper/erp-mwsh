# DESIGN review r1 — slice A — termin-tracking S1

- Reviewed SHA: 270e80046
- Reviewer: codex (Orca structured worker), model gpt-6-luna, effort high
- Author: claude-opus-5-5
- Spec: /tmp/purchase-termin-tracking/spec-design-A-r1.txt

## Reply

```text
Verdict: REVISE
Summary: [Certain] Desain S1 memiliki kontradiksi dalam invariansi persentase saat alokasi mengubah nominal term, dan gagal mengikat status term yang masih dipakai jalur lama. Contoh alokasi AC1–AC8 dan IDR AC14 konsisten secara aritmetika, tetapi rebase amend dan migrasi belum menjamin seluruh constraint yang dinyatakan.

Findings:
- id: F1
  severity: medium
  rule: D13, S12
  path: docs/modules/purchase/termin-tracking/data.md:48
  evidence: Persentase didefinisikan round2(amount / Σ amount × 100) dengan minimum 0.01, sementara `purchase_order_payment_terms_contract_check` mengharuskan percent_of_total > 0 (migration.sql:31-39). Flow mengubah amount saat pembayaran (flow.md:52-58), namun tidak menjelaskan penyesuaian percent. Skenario: plan 100/100, pembayaran 150 menghasilkan amount term 100/50/150 sesuai residual; jika percent dihitung dari amount yang dialokasikan, hasil 33.33/16.67/50, tetapi persentase tersebut tidak lagi dapat dipakai untuk approval/amend recreation. Untuk term bernilai nol, minimum 0.01 juga membuat rasio berbeda dari nominal aktual.
  fix: Tetapkan apakah percent_of_total adalah bobot rencana atau persentase nominal hasil alokasi; jelaskan perlakuan term nol dan simpan nilai rencana terpisah bila perlu.
- id: F2
  severity: high
  rule: D12, S10, S12
  path: docs/modules/purchase/termin-tracking/flow.md:74
  evidence: Desain mensyaratkan status berdasarkan jumlah pembayaran dan mengganti helper di semua caller, termasuk amend. Namun payment-term.service.ts:27-33 dan :72-90 masih menulis/mengosongkan status PAID berdasarkan aksi lama; amend.service.ts:441 memanggil recalculatePaymentStatus dari jumlah term berstatus PAID. Skenario: pembayaran parsial tercatat lalu caller lama pay/unpay atau amend menghitung paidCount, sehingga payment_status dapat berubah ke PAID/UNPAID tanpa perubahan jumlah pembayaran. SOP menyebut rute lama dihapus setelah frontend berpindah, tetapi desain tidak menentukan waktu migrasi/larangan caller atau status fungsi lama sampai penghapusan.
  fix: Jadwalkan penghapusan/penonaktifan dua rute legacy dalam S1 atomik dengan ledger, dan definisikan semua penulis status/term menjadi amount-based sebelum rilis.
- id: F3
  severity: medium
  rule: D13
  path: docs/modules/purchase/termin-tracking/data.md:33
  evidence: CHECK baru menyatakan status PAID ⇔ paid_amount = amount, sedangkan kontrak lama tetap mengharuskan paid_at dan paid_by terisi iff PAID (migration.sql:31-39). Backfill hanya menulis paid_amount untuk term PAID dan tidak menjelaskan waktu/aktor `paid_at/paid_by` untuk term yang kemudian ditutup lewat beberapa pembayaran atau ketika alokasi ulang membuka kembali term. Output alokasi hanya menyebut closed/open dan payment yang menutupnya (flow.md:44-45), tanpa aturan pengosongan atau pembentukan timestamp/aktor.
  fix: Tetapkan aturan paid_at/paid_by dari ledger aktif dan tulis null saat term terbuka; sertakan constraint sebagai conjunction dengan kesetaraan amount.
- id: F4
  severity: medium
  rule: D13, S12
  path: docs/modules/purchase/termin-tracking/data.md:74
  evidence: Backfill mengatur paid_amount = amount hanya pada term PAID; term UNPAID mendapat default 0. CHECK yang diusulkan `paid_amount <= amount` valid untuk baris lama. Namun term PAID lama setelah term UNPAID (AC13) membuat payment_status PARTIALLY_PAID, sementara BR9 mendefinisikan status dari jumlah payment aktif terhadap Σ term amount. Migrasi menjanjikan payment_status tidak berubah (data.md:81), jadi invariant baru tidak berlaku untuk baris legacy tersebut sampai penulisan berikutnya.
  fix: Dokumentasikan legacy compatibility sebagai pengecualian eksplisit atau rekonsiliasi payment_status dalam migrasi; jangan klaim status selalu mengikuti jumlah aktif tanpa pengecualian.

Coverage: Dibaca AGENTS.md, CLAUDE.md, docs/product-context.md (Pembayaran (PO), Bayar Lunas), docs/modules/purchase/termin-tracking/README.md (Codebase findings, BR1–BR13, AC1–AC15, AB1–AB3, AB5, SOP decisions, Clarifications), data.md, flow.md; schema.prisma, migration 20260907090000_harden_purchase_database/migration.sql, payment-term.service.ts, purchase-order.shared.ts (helper status, calculator, locks, create terms), amend.utils.ts, amend.service.ts, approval/completeness.utils.ts, approval.service.ts, idempotency.ts, shared decimal.ts. Caller scan menemukan payment-term.service.ts dua jalur tulis dan amend.service.ts:441; pembacaan term/amount juga ada di approval recreation, amend resolution/audit, completeness checks, tracking, list, dan print sesuai daftar docs README.
Limitations: Tidak menjalankan tes/gate sesuai instruksi. Tidak ada migrasi S1 atau implementasi baru pada commit ini untuk memeriksa SQL/algoritme final; tinjauan mencakup klaim desain dan sumber saat ini.```

## Dispositions

- F1 (medium) — accepted. `percent_of_total` becomes the share of the current term amount in the term
  total (display only); the plan weight is `planned_amount`. The allocation never makes a term amount 0:
  a closed term holds its paid amount (> 0), and a moved remainder only raises a later term. Note: the
  reviewer's scenario "plan 100/100, payment 150 → 100/50/150" has three terms on a two-term plan; with
  two terms, term 2 is the last term and stays partly paid (BR7). Fix: `data.md` term column table,
  `flow.md` Allocation step 5.
- F2 (high) — accepted. S1 removes the `pay` and `unpay` routes, service functions, and schemas in the
  same release as the ledger; no window with two writers. Every writer of term status and
  `payment_status` (payment create, payment cancel, amend) uses the amount-based function. Fix:
  `api.md` (removal is part of S1, caller list), `flow.md` Payment status, README SOP H06.
- F3 (medium) — accepted. `paid_at` and `paid_by` of a closed term = `created_at` and `created_by` of
  the payment that closed it; an open term has both null. A legacy term keeps its old values (its pinned
  payment carries them). The CHECK is the conjunction with the existing pair rule. Fix: `data.md`.
- F4 (medium) — rejected with evidence, plus a migration check. For legacy rows the count rule and the
  amount rule give the same status: each legacy payment equals its whole term, so Σ payments = 0 ⇔
  paidCount = 0, Σ payments = Σ terms ⇔ every term paid, and otherwise both give `PARTIALLY_PAID`
  (`purchase-order.shared.ts:43-47`). Both rules use the term total, so a PO whose term sum differs from
  `supplier_payable_amount` is also equal. Added: the migration test recomputes the status by amount for
  every PO and expects zero differences (`data.md` rollout check).

Candidate lesson: a new CHECK on an existing table breaks every test fixture that writes that table
directly (found while fixing F3: 12 test files set `status: "PAID"` without the new columns). L137
already covers it; `data.md` now lists the fixtures.
