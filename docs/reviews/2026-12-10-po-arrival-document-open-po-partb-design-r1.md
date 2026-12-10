# DESIGN review part B r1 — po-arrival-document-open-po

- Reviewed commit: 1231bba1d
- Reviewer: Codex CLI `codex exec -s read-only`, model gpt-6-luna, effort high

## Reviewer reply

Verdict: REVISE  
Summary: [Certain] Ada konflik alur dan celah desain pada jenis tujuan per item, integritas posting, serta idempotency. AC38 hitungannya benar, tetapi AC33 belum menetapkan saldo awal gudang QC.

Findings:
- id: F1
  severity: high
  rule: D13
  path: docs/modules/qc/arrival-document/data.md:79-81
  evidence: Part B menyimpan tujuan per item, tetapi tidak menetapkan cara setiap lot membawa `destination_kind`. Kode saat ini membaca `incoming.destination_kind` untuk validasi lot dan seluruh item (`apps/api/src/modules/application/qc/internal/qc.shared.ts:288-300`, `apps/api/src/modules/application/qc/incoming/incoming.service.ts:916`, `apps/api/src/modules/application/qc/issue/issue.service.ts:399`). Satu incoming campuran RM dan FG dapat menerima validasi jenis atau entitas stok yang keliru.
  fix: Tetapkan snapshot jenis tujuan per item atau lot, lalu jelaskan perubahan pada semua pembaca, pemetaan respons, validasi kuantitas, dan posting stok untuk mempertahankan dukungan incoming lama.

- id: F2
  severity: high
  rule: D11–D14, S10, S11, S13
  path: docs/modules/qc/arrival-document/README.md:339-341
  evidence: AB8–AB9 menyebut replay dan hasil race, tetapi keputusan SOP Part B tidak menetapkan aturan histori koreksi, batas mutasi setelah posting, constraint data, transaksi posting seimbang, atau urutan lock untuk coverage dan saldo stok. `postStockEntries` menghitung saldo dan menolak saldo negatif dalam transaksi pemanggil (`apps/api/src/lib/stock-ledger.ts:262-327`); desain belum menjelaskan bagaimana alur langsung memakai jaminan tersebut secara atomik.
  fix: Tambahkan keputusan SOP untuk D11–D14 dan S10/S11/S13 yang menetapkan constraint, koreksi append-only, payload replay, transaksi, serta urutan lock PO → incoming → lot → saldo.

- id: F3
  severity: medium
  rule: BR21
  path: docs/modules/qc/arrival-document/flow.md:21-25,41-49
  evidence: Dokumen alur masih menyatakan `Terima Fisik` memposting HOLD, PO Open tetap 100, dan `Di QC` menjadi 60. Part B menyatakan penerimaan langsung memposting GOOD ke gudang tujuan, PO Open menjadi 40, dan `Di QC` nol (`README.md:306-313`). `flow.md` tidak memiliki alur Part B atau cabang cutover BR20.
  fix: Tambahkan alur Part B dan tabel kuantitas untuk `DIRECT`, lalu tandai alur lama sebagai khusus incoming sebelum rilis.

- id: F4
  severity: medium
  rule: S11
  path: docs/modules/qc/arrival-document/api.md:113
  evidence: Payload `receive` menambahkan tujuan yang dapat diubah QC, tetapi kontrak hanya menyebut replay `200`. Hash replay saat ini mengabaikan tujuan (`incoming.service.ts:824-830,856-866`), sehingga permintaan dengan idempotency key sama dan tujuan berbeda dapat dianggap replay identik.
  fix: Masukkan tujuan item yang telah dinormalisasi ke hash permintaan, dan definisikan respons saat key yang sama dipakai dengan payload tujuan berbeda.

- id: F5
  severity: medium
  rule: -
  path: docs/modules/qc/arrival-document/README.md:361,371,377
  evidence: A7 menetapkan gudang QC aktif pertama berdasarkan nama, tetapi catatan start bundle hanya menyebut A4–A6 dan Open questions menyatakan A1–A6 disetujui. Aturan pemilihan gudang QC tidak tercakup dalam keputusan yang tercatat.
  fix: Catat persetujuan A7 atau tetapkan aturan pemilihan gudang QC yang sudah disepakati sebelum menetapkannya sebagai perilaku.

- id: F6
  severity: low
  rule: AC33
  path: docs/modules/qc/arrival-document/README.md:317-327
  evidence: Skenario mengatur saldo awal gudang RM dan FG, tetapi tidak mengatur saldo awal gudang QC. AC33 menyatakan “gudang QC shows no HOLD,” yang dapat gagal bila gudang itu memiliki stok HOLD lain.
  fix: Nyatakan saldo awal QC nol atau batasi hasil ke HOLD untuk item/lots pada incoming tersebut.

Coverage: Saya memeriksa AGENTS.md, katalog aturan backend/frontend, DESIGN.md, seluruh bagian Part B yang diminta, rencana, aturan receipt-flow dan handover-to-fg yang dirujuk, serta kode ledger, QC incoming/issue/handover, coverage, helper QC, dan skema Prisma. AC38 arithmetic benar: `200 − 110 − 40 − 0 = 50`.
Limitations: Tidak menjalankan tes sesuai instruksi.
## Dispositions

All findings accepted and fixed in 38f9ee257 (F1 destination kind per item read by every reader, data.md; F2 SOP decisions part B in README; F3 part A flow sections labelled old flow; F4 receive hash covers destinations, 409 on a changed destination; F5 A7 marked for approval in start bundle B; F6 AC33 scoped to the incoming lots).
