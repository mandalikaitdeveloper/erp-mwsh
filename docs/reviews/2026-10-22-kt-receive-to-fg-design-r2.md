# DESIGN review r2 — QC handover to FG (Kertas Tester)

Reviewer: Codex CLI `gpt-6.1-sol`, effort low, read-only. Reviewed commit: `6b878bfb`. Round 2 of cap 2.

Verdict: REVISE
Summary: [Certain] Desain 6b878bfb masih menyisakan snapshot kind yang tidak tersimpan, jalur pecahan melalui Goods Issue, dan metadata editor PO baru. Disposisi ronde 1 F1/F7/F8 memadai; F2/F4/F5 belum lengkap, F3 belum mencakup tujuan RM, F6 menyisakan kontradiksi status.

Findings:

- id: F1
  severity: high
  rule: S13
  where: docs/modules/qc/handover-to-fg/flow.md:28
  evidence: Kind disebut “stored on the handover through its destination”, tetapi README:97 hanya menambah `qc_handover_items.fg_id`, diset saat receive. Warehouse ID tidak menyimpan tipe historis; `warehouse.service.ts:202–210` membolehkan perubahan type. Skenario: lot/draft FG dibuat, gudang mendapat RAW_MATERIAL sebelum receive; tidak ada snapshot untuk menentukan kind asli tanpa membaca tipe lagi. Hal sama mengaburkan guard whole-number lot.
  fix: Tetapkan penyimpanan immutable kind pada Incoming/lot dan handover, waktu pengisian, serta backfill dokumen lama; selaraskan batas perubahan schema.

- id: F2
  severity: medium
  rule: S12
  where: docs/modules/qc/handover-to-fg/README.md:58
  evidence: BR6 melewatkan Goods Issue dan pengembalian pinjaman. `issue.schema.ts:39,46` memakai kuantitas RM pecahan; `issue.service.ts:413–416` mengurangi saldo lot, `:472–505` mengembalikan ke HOLD. GOOD 10 pada FG lot → consumption 0.5 → GOOD 9.5; handover 9 menyisakan 0.5 yang tetap menurunkan Recommendation.
  fix: Terapkan aturan whole-number pada issue, return, settlement, dan reversal terkait FG lot; tambahkan acceptance scenario residu.

- id: F3
  severity: medium
  rule: H01
  where: docs/modules/qc/handover-to-fg/api.md:21
  evidence: Picker FG bergantung pada `rm.paired_fg`, tetapi metadata hanya ditambahkan pada GET detail PO (:10). PO baru memilih RM melalui `useInventoryRMQuery` (`po-line-editor.tsx:59–75`); `ResponseRMSchema` (`rm.schema.ts:67–82`) tidak menyediakan pasangan. Sebelum penyimpanan pertama, editor tidak punya data untuk membuka pilihan FG.
  fix: Tambahkan metadata eligibility pada response daftar/detail RM yang dipakai picker, lalu tetapkan propagasinya ketika item ditambah atau diganti.

- id: F4
  severity: medium
  rule: "-"
  where: docs/modules/qc/handover-to-fg/README.md:63
  evidence: BR11 menganggap seluruh member RM di QC akan menjadi FG. Tujuan RM tetap diizinkan dan jalurnya tetap RM (flow.md:17). Member multiplier 1, need 100, GOOD QC 100 dengan tujuan RM: cover 100 sebelum handover; sesudah handover, RM operasional 100 diabaikan oleh anchor-group BR8 dan `rm-planning.source.shared.ts:242–253`, sehingga cover menjadi 0.
  fix: Tetapkan perlakuan member QC menurut destination kind dan tulis acceptance untuk tujuan RM serta gudang bertipe ganda.

- id: F5
  severity: low
  rule: H06
  where: docs/modules/qc/handover-to-fg/README.md:87
  evidence: AB4 menjanjikan 409 `STOCK_INSUFFICIENT`; BR8 (:60), api.md:16, dan `stock-ledger.ts` menetapkan 400 untuk error sama.
  fix: Ubah ekspektasi AB4 menjadi 400 agar kontrak dan acceptance konsisten.

Coverage: Membaca empat dokumen target, anchor-group BR8, disposisi F1–F8, AGENTS.md, dan product context. Memeriksa validator PO/Incoming/handover, replace draft, metadata editor/pemilihan lot, Goods Issue, model Warehouse/QCLot/QCHandoverItem/FGStock, ledger receive/reverse, forecast stock, cover KT, discrepancy, stock-condition reports, FG available_qty, filter inventory, serta CSV/print. Bersih: receipt QC menurunkan open_qty; handover mengurangi GOOD QC dalam transaksi posting; direct receipt baru tetap diblokir; FK destination tetap cocok; exact-month dan presisi print kini eksplisit. Tanpa perubahan file, git, test, atau gate.
## Dispositions

| Finding | Disposition |
|---|---|
| F1 kind not stored | accepted: `qc_incomings.destination_kind` set at create and `qc_handovers.destination_kind` copied at create, enum RM/FG, backfill RM (BR3, BR4, D13, AB8) |
| F2 Goods Issue fractions | accepted: BR6 covers issue, return, settlement, reversal; AC5, AB7 |
| F3 new PO picker has no pair | accepted: RM list/detail `paired_fg`; T8 tracks it per line |
| F4 member RM in QC of kind RM | accepted: BR11 counts only kind FG for members (KT with an RM destination is a setup mistake); AC7 |
| F5 AB4 status | accepted: 400 |

Cap 2 reached; these edits were not re-reviewed by Codex. The CODE review covers the implementation.
