# Spec review r1 — QC incoming

- Reviewed commit: `f00cf4c2`
- Reviewer: Codex CLI `codex exec -s read-only -m gpt-6.1-sol`
- Exit: 0
- Targets: spec QC incoming dan kontrak target

```text
Verdict: REVISE
Ringkasan: Review commit f00cf4c2 menemukan empat masalah medium pada kontrak target. Masalah tersebut memengaruhi validasi keputusan kualitas, over-receipt, periode posting, dan status pembalikan penyerahan.

Findings:
- id: F1
  severity: medium
  path: docs/superpowers/contracts/2026-10-16-qc-stock-contract.md:34
  evidence: Aturan RM qty hanya mengizinkan nol pada hasil hitung, sisa, atau response. Namun, decision menerima good_qty dan reject_qty pada baris 203. Keputusan seluruhnya GOOD memerlukan good_qty=100 dan reject_qty=0. Payload tersebut melanggar aturan umum, meskipun baris 210 hanya melarang total keputusan nol.
  fix: Izinkan nol untuk masing-masing good_qty dan reject_qty. Wajibkan jumlah keduanya positif dan tidak melebihi HOLD yang tersedia.

- id: F2
  severity: medium
  path: docs/superpowers/contracts/2026-10-16-qc-stock-contract.md:201
  evidence: Field receive tidak mencakup alasan over-receipt. Spec QC baris 163 mempertahankan toleransi 10% dan alasan wajib. Baseline receipt.service.ts:390 memeriksa over_receipt_reason per item. Untuk sisa PO 100 dan received_qty=105, kontrak belum menyediakan field atau mapping alasan wajib tersebut.
  fix: Tambahkan over_receipt_reason per item receive. Tetapkan validasi kondisional dan penyimpanannya pada receipt terkait. Jelaskan aturan yang sama untuk count positif yang menghasilkan over-receipt.

- id: F3
  severity: medium
  path: docs/superpowers/contracts/2026-10-16-qc-stock-contract.md:200
  evidence: Incoming hanya mendefinisikan sj_date, tanpa receipt_date atau aturan penentuan tanggal posting receive. Baseline receipt.service.ts:718 menentukan periode stok dari receipt_date. SJ 30 September yang diterima 1 Oktober dapat diposting ke September atau Oktober, tergantung interpretasi implementer.
  fix: Tetapkan tanggal bisnis penerimaan secara eksplisit. Definisikan sumber tanggal, field request/response, periode posting stok, dan validasi jendela koreksinya.

- id: F4
  severity: medium
  path: docs/superpowers/contracts/2026-10-16-qc-stock-contract.md:278
  evidence: Endpoint reverse membalik transfer penuh, tetapi QCHandoverStatus pada baris 67 tidak memiliki keadaan pembalikan. Response pada baris 294–297 juga tidak menetapkan penanda atau referensi pembalikan. Setelah penyerahan 10 dibalik, kontrak belum menentukan status dokumen, tampilan print, atau kelayakan receive berikutnya.
  fix: Definisikan keadaan setelah pembalikan dan referensi dokumen pembalik. Tetapkan larangan pembalikan berulang, aturan penyerahan ulang, serta penanda pada detail dan print.

Coverage: Spec QC dan kontrak dibaca penuh. Spec kondisi stok dibaca penuh untuk konsistensi lintas dokumen. Approval desain, AGENTS.md, CLAUDE.md, .claude/CLAUDE.md, workflow, product context, SOP backend/frontend, testing policy, writing standard, dan DESIGN.md diperiksa. Checklist tujuh skill yang diminta diterapkan sesuai scope SPEC. Baseline yang diperiksa mencakup model Prisma Warehouse/stock/PO/receipt; service dan route receipt; derivasi status, kategori permission, dan pembatalan PO; service warehouse; stok RM/FG; stok outlet; forecast FG; shared receipt; registry RBAC dan middleware permission. Requirement yang diperiksa mencakup coverage PO, kondisi stok, count, decision, issue/pinjaman, approval, handover, reversal, idempotency, otorisasi, attachment, print, dan batas migrasi.

Limitations: Implementasi QC target belum tersedia; perilaku runtime dan UI belum dapat diverifikasi. Plan tidak diperiksa karena berada di luar scope. Tidak ada file yang diubah. Test dan gate tidak dijalankan sesuai instruksi.```

## Disposition (coordinator, receiving-code-review)

- F1 — Accepted. Same defect as stock review F2; one fix in contract §2 and §7 covers both.
- F2 — Accepted. Evidence verified: `purchase/po/receipt/receipt.service.ts:390-395` requires `over_receipt_reason` and the 10% cap. Fix: contract §7 adds `over_receipt_reason` per receive item, storage on the receipt item, and the same rule for count increases. QC spec §6 records the field.
- F3 — Accepted. Evidence verified: `receipt.service.ts:718-720` derives the stock period from `receipt_date` and checks the correction window. User decision (2026-10-16): a separate `received_on`. Fix: contract §7 "Tanggal posting receive".
- F4 — Accepted. Contract line 67 had no post-reverse status. User decision (2026-10-16): terminal REVERSED. Fix: contract §3 enum, contract §9 "Reverse handover", and the QC spec state table.
