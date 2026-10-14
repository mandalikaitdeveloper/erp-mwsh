# Codex cross-agent review — PO Jenis Biaya & Scope Perhitungan

Arsip balasan reviewer lintas-agen (Codex CLI) atas spec dan plan, sesuai
`docs/ai-development-flow.md` §10. Arbitrase tiap temuan dicatat di bagian
"Review Codex ronde N — disposisi" pada
`docs/superpowers/plans/2026-10-14-po-charge-category.md`.

## Ronde 1 — commit `b99dab59` — Verdict: REVISE

- F1 (high) plan:1066 — `RequestChargeCategorySchema.partial()` setelah `superRefine`; Zod 4.4.3/4.6.5 melempar error untuk `.partial()` pada objek ber-refinement; mount route gagal saat import.
- F2 (high) plan:1618 — cancel menghitung ulang charge PERCENT tetapi tidak memperbarui baris charge; breakdown/print membaca nilai lama; termin tetap.
- F3 (high) plan:1586 — termin menerima `supplierPayableAmount` + kurs, IDR dihitung ulang dari jumlah gabungan; contoh 1,01 + 0,01 × 1,5 → 1,54 vs 1,53; amend seluruh PAID gagal cek kesamaan IDR.
- F4 (high) spec:390 — klaim rollback ke API lama tanpa membatalkan migrasi tidak berlaku (kolom NOT NULL tanpa default).
- F5 (medium) plan:362 — Task 2 mengharapkan typecheck hijau padahal kolom wajib belum diisi `purchaseOrder.create`; Task 3 juga.
- F6 (medium) plan:2004 — form memakai resolver schema wire; `InputForm` string ditolak `z.number()`; opsi `""` ditolak enum.
- F7 (medium) plan:1955 — picker satu halaman `take: 500`, filter `includeSlugs` setelah fetch.

Disposisi: semua diterima; F7 dengan pendekatan berbeda (gabung kategori terpakai dari baris charge PO). Revisi di commit `5298d93d`, `e00093b8`.

## Ronde 2 — commit `e00093b8` — Verdict: REVISE

- F5 (medium) plan:1063 — Task 5 masih mengharapkan typecheck exit 0; gate Task 7 mendahului fixture, amend (Task 8), candidates (Task 9).
- F7 (medium) plan:2019 — kategori aktif tetap dibatasi halaman pertama `take: 500`; spec tidak menetapkan batas.
- F8 (medium) spec:123 — klaim selisih setelah cancel diselesaikan lewat amend tidak berlaku: amend hanya ORDERED/PARTIALLY_RECEIVED (`amend.service.ts:29`); termin PAID 11.000 vs tagihan 5.500 ditolak `AMEND_TOTAL_BELOW_PAID`.
- F9 (medium) plan:2129 — ganti tipe dari PERCENT menyembunyikan input persen tanpa membersihkan nilainya; refine menolak; submit terblokir.
- F10 (medium) plan:1545 — fixture `submitted()` memakai `legacy-other` (LANDED_COST) untuk PPN tetapi asersi mengharapkan INPUT_VAT.

Disposisi: F5, F8, F9, F10 diterima; F7 diterima dengan batas server 200 kategori aktif alih-alih paginasi picker. Lihat tabel disposisi ronde 2 di plan.
