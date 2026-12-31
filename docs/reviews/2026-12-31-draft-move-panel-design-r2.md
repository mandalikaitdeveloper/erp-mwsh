# DESIGN review r2: Draft PO move panel

Reviewed commit: `93450517e` (delta from `a30ea6ec7`) · Reviewer: Codex CLI 0.179.0, `gpt-6-luna`, effort high, read-only · Author: Claude Code (claude-opus-5-6) · Date: 2026-12-31

## Reply

Verdict: REVISE  
Summary: [Certain] Temuan F1 sudah ditangani: desain kini menetapkan versi nyata draft tujuan dan bentuk riwayat untuk tujuan yang sudah ada. Namun, bentuk baris tujuan masih ambigu saat baris yang menerima sebagian kuantitas sudah ada.

Findings:
- id: F1
  severity: medium
  rule: BR15
  path: docs/modules/purchase/draft-move-panel/flow.md:92
  evidence: `before.lines.<slug>.ordered_qty` disebut sebagai kuantitas “of a line that takes a part”, sedangkan `after.lines.<slug>` hanya menyebut `ordered_qty` dan `origin_slug`. Untuk skenario baris tujuan kembar, desain tidak menetapkan apakah nilai setelah adalah kuantitas hasil gabungan atau kuantitas bagian yang dipindahkan, maupun bagaimana riwayat membedakan baris tujuan lama dari baris asal.
  fix: Tetapkan nilai sebelum dan sesudah untuk baris tujuan kembar, serta identitas asal dan tujuan yang dicatat saat bagian pindahan digabungkan ke baris tersebut.

Coverage: Membaca AGENTS.md, CLAUDE.md, docs/product-context.md, laporan review r1 dan disposisi F1, delta r2, serta `draft-action.history.shared.ts`, `purchase-order-history.shared.ts`, dan `po-action.schema.ts`. Memeriksa klaim delta tentang versi tujuan, kunci `moved_to`/`moved_from`, dan teks aksi.  
Limitations: Tidak menjalankan tes atau gate sesuai instruksi. Memeriksa delta saja untuk target; tidak meninjau ulang seluruh dokumen modul atau sumber lain di luar delta.

## Dispositions

- F1: accepted. `flow.md` → History rows and unit events now fixes the before and after quantity of a joined twin, the meaning of `<slug>` and `origin_slug`, and an example from AC8.

The review cap (2) is reached. No reviewer has read this fix. The PLAN review reads the module docs again and checks it.
