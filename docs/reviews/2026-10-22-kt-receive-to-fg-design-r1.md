# DESIGN review r1 — QC handover to FG (Kertas Tester)

Reviewer: Codex CLI `gpt-6.1-sol`, effort low, read-only. Reviewed commit: `7024e9e4`.

Verdict: REVISE
Summary: [Certain] Desain 7024e9e4 masih memiliki gap pada Incoming, reversal historis, satuan coverage KT, dan kontrak editor/report. Keputusan pengguna tetap dipertahankan; temuan berikut membutuhkan pelengkapan desain.

Findings:
- id: F1
  severity: high
  rule: "-"
  where: docs/modules/qc/handover-to-fg/README.md:52
  evidence: BR3 ditandai “implemented”, tetapi incoming.service.ts:411–412 menolak destination tanpa RAW_MATERIAL. Helper dipanggil saat create (:570) dan update gudang QC (:641). Akibatnya PO FG lolos, tetapi Incoming gagal sebelum AC2. Caller ini belum masuk perubahan API atau ownership.
  fix: Masukkan perubahan validator Incoming create/update, pertahankan pencocokan destination PO, dan tambahkan acceptance test untuk keduanya.

- id: F2
  severity: high
  rule: S13
  where: docs/modules/qc/handover-to-fg/README.md:92
  evidence: Posting kind berasal dari warehouse terkini; flow.md:28 juga membaca ulang pasangan FG saat reverse. warehouse.service.ts:202–210 mengunci perubahan stock_role, tetapi membolehkan perubahan type. Skenario: receive FG 90, tambahkan RAW_MATERIAL pada warehouse, lalu reverse memilih jalur RM. FG asli dapat tetap tersimpan sementara RM QC dipulihkan. Identitas FG saat receive juga tidak disimpan untuk membuktikan klaim “pair changed … answers 409”.
  fix: Ikat reverse dan tampilan historis pada posting receive asli, termasuk entity kind dan FG ID; gunakan ledger yang tersimpan atau snapshot immutable.

- id: F3
  severity: high
  rule: "-"
  where: docs/modules/qc/handover-to-fg/README.md:60
  evidence: BR11 menghitung QC dalam RM units, tetapi stok sesudah handover menjadi FG × multiplier. Dengan multiplier 2, QC 100 memberi coverage 100; handover 1:1 menghasilkan FG 100 yang memberi coverage 200. Multiplier 0.5 menghasilkan perubahan sebaliknya. Keduanya didukung anchor-group README AC4a/AC4c dan rm-planning.source.shared.ts:242–253. AC7 “totals stay the same” tidak berlaku umum; penurunan anchor sheets juga harus dibagi yield.
  fix: Selaraskan satuan coverage sebelum/sesudah handover tanpa mengubah posting 1:1; tulis contoh numerik multiplier 0.5, 1, 2 dengan yield eksplisit.

- id: F4
  severity: medium
  rule: S12
  where: docs/modules/qc/handover-to-fg/README.md:55
  evidence: Whole-number guard hanya berlaku pada handover. Incoming receipt, count, dan decision menerima dua desimal melalui incoming.schema.ts:81–112. Lot FG-destination dapat memiliki GOOD 10.5; handover 10 menyisakan 0.5 yang tidak dapat diserahkan, tetapi tetap menurunkan Recommendation melalui Di QC. Editor juga mengisi qty langsung dari free_good_qty pada handover-editor.tsx:181.
  fix: Definisikan aturan fractional receipt/count/decision dan penanganan residu per lot; tambahkan acceptance test tanpa pembulatan stok diam-diam.

- id: F5
  severity: medium
  rule: H01
  where: docs/modules/qc/handover-to-fg/api.md:16
  evidence: PO editor harus mengetahui semua RM memiliki pasangan, tetapi ResponseRMSchema (rm.schema.ts:67–82) dan PO item response (po.schema.ts:289–296) tidak menyediakan pasangan atau eligibility FG. Handover editor memilih lot dari Incoming list/detail, sedangkan metadata fg/destination_kind yang dirancang hanya ditambahkan pada handover response. Draft baru belum memiliki response tersebut.
  fix: Definisikan metadata additive pada sumber data PO dan Incoming yang digunakan editor, termasuk mapper dan perilaku pasangan hilang/deleted.

- id: F6
  severity: medium
  rule: H06
  where: docs/modules/qc/handover-to-fg/api.md:9
  evidence: Kontrak mendokumentasikan route berbeda dari implementasi: mount QC adalah `/qc/handover`, bukan `/qc/handovers` (qc.route.ts:12); revise memakai PATCH, receive/reverse memakai POST (handover.route.ts:63,85–86); PO submit memakai POST (po.route.ts:111). Forecast report memakai GET `/planning/report` serta POST `/report/print` dan `/report/csv`, bukan GET `/report`. STOCK_INSUFFICIENT saat ini memakai BadRequestError, bukan 409.
  fix: Cocokkan method, path, report consumer, dan status error dengan route aktual; nyatakan eksplisit setiap perubahan kontrak yang memang disengaja.

- id: F7
  severity: medium
  rule: "-"
  where: docs/modules/qc/handover-to-fg/README.md:74
  evidence: AC8 menjanjikan nilai print sama dengan list. planning-report.ts:12–13 memakai maximumFractionDigits: 0 dan Math.round; kedua renderer menerapkan formatter tersebut pada angka. Di QC 10.25 akan tercetak 10 jika hanya kolom baru ditambahkan. Cakupan mencakup semua RM, termasuk satuan pecahan.
  fix: Tetapkan presisi Di QC pada list, CSV, dan kedua jalur print; tambahkan contoh acceptance dengan nilai 10.25.

- id: F8
  severity: medium
  rule: "-"
  where: docs/modules/qc/handover-to-fg/flow.md:45
  evidence: “same rule as the operational stock: the latest balance” bertentangan dengan forecast.stock.shared.ts:54 yang memakai exact month. Belum tegas apakah QC Oktober tanpa row November tetap dihitung pada November. Pilihan query berbeda menghasilkan Recommendation berbeda; latest juga harus dipisahkan per condition agar HOLD dan GOOD tidak saling menimpa.
  fix: Tetapkan latest-as-of atau exact-month secara eksplisit, lengkap dengan key RM/location/condition dan acceptance test lintas bulan.

Coverage: Aturan proyek, empat dokumen target, anchor-group BR8, seluruh klaim Codebase findings, model/FK, PO create/replace/submit/add-to-draft, Incoming create/update/receive, direct receipt, discrepancy, editor/pemilihan lot, ledger, laporan kondisi, FG available_qty, layar inventory, cover order KT, dan CSV/print diperiksa. Bersih: open_qty berkurang saat receipt QC; handover mengurangi GOOD QC dalam transaksi yang sama; composite FK menjaga destination lot/handover; BR2 mencakup replace dan add-to-draft. Direct receipt baru tetap diblokir. Tidak menjalankan git, test, gate, atau perubahan file.
## Dispositions (commit `6b878bfb`)

| Finding | Disposition |
|---|---|
| F1 Incoming rejects FG destination | accepted: BR3 now changes `resolveWarehouses` (create and QC-warehouse update); AC2 covers both |
| F2 reverse reads current warehouse/pair | accepted: kind fixed at create/revise; `qc_handover_items.fg_id` stored at receive; reverse uses only stored values (BR4, BR5, BR8, AB6, AC4) |
| F3 member coverage units | accepted: member RM in QC counts as FG units × multiplier (BR11); AC7 gives multiplier 0.5, 1, 2 with yield 10 |
| F4 fractions in an FG lot | accepted: BR6 whole quantities at receive, count, correction, decision, and handover; AB7, AC5 |
| F5 editor metadata | accepted: PO item `rm.paired_fg`; Incoming `destination_kind` and lot `fg` (api.md) |
| F6 wrong routes and error code | accepted: api.md rewritten from the route files; `STOCK_INSUFFICIENT` is 400 |
| F7 print rounding | accepted: BR12 and AC8 state list/CSV 2 decimals, print whole like every quantity column |
| F8 month rule | accepted: exact read month, HOLD and GOOD summed (BR9, flow.md, AC6 with November) |
