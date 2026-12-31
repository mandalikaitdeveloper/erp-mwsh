# DESIGN review r1: Draft PO move panel

Reviewed commit: `a30ea6ec7` · Reviewer: Codex CLI 0.179.0, `gpt-6-luna`, effort high, read-only · Author: Claude Code (claude-opus-5-6) · Date: 2026-12-31

## Reply

Verdict: REVISE  
Summary: [Certain] Riwayat untuk pemindahan sebagian ke draft yang sudah ada dari supplier saat ini tidak cocok dengan primitive yang tersedia. Desain perlu menetapkan cara mencatat versi dan perubahan baris pada draft tujuan.

Findings:
- id: F1
  severity: medium
  rule: BR15
  path: docs/modules/purchase/draft-move-panel/flow.md:87
  evidence: Desain mensyaratkan `DRAFT_SPLIT` pada draft asal dan draft tujuan yang sudah ada, dengan versi tujuan sebelum perubahan. Namun `writeDraftSplitHistory` hanya menerima `origin` dan `created`; setiap entri `created` menulis `before.version: 0` (draft-action.history.shared.ts:145-177). Skenario: pindahkan sebagian qty ke draft supplier yang sama dan sudah ada → primitive tidak dapat merekam versi awal draft tujuan seperti yang diwajibkan desain.
  fix: Tentukan format riwayat untuk draft tujuan yang sudah ada, termasuk versi sebelum/sesudah dan baris yang berubah; sesuaikan desain agar memakai atau memperluas primitive yang dapat merekamnya.

Coverage: AGENTS.md, CLAUDE.md, docs/product-context.md; draft-move-panel README.md, ui.md, api.md, flow.md; draft-flexibility README.md, api.md, flow.md; docs/DESIGN.md; supplier-change schema, po-action schema, supplier-change service, split service, draft-action history helper. Memeriksa aturan desain yang relevan, alur pemindahan, tujuan dengan baris kembar, supplier yang sama, MOQ, idempotensi, serta catatan riwayat.

Limitations: Tidak membaca seluruh katalog backend/frontend, OWASP, seluruh file sumber yang disebutkan, atau setiap bagian dokumen dasar. Tidak menjalankan tes atau gate sesuai instruksi.

## Dispositions

- F1: accepted. Checked: `writeDraftSplitHistory` writes `before.version` 0 for every row in `created`. `flow.md` → History rows and unit events now defines the row shape for an existing destination. It uses the keys `moved_to` and `moved_from`, which the history read already knows. The plan extends the writer (T8).
- Author finding in the same round: the action text of `USE_LINE_SPLIT` still named the removed screen "Pisah Draft". `api.md` → Blockers now gives the new text.
