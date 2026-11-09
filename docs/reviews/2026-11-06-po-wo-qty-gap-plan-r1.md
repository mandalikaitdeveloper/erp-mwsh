# PLAN review r1 — po-wo-qty-gap

Reviewed commit: 33f1ea9b · Reviewer: Codex CLI 0.167.0, gpt-6-luna, effort medium (user choice), `codex exec -s read-only`
Reviewer probe (transports §4): Codex 0.167.0 read-only, 2026-11-06, this repo: pass (touch and git --output both refused, no file left).

```text
Verdict: REVISE  
Summary: **[Likely]** Rencana menangani pemotongan alokasi dan tidak mengubah data WO. Namun, bulan yang diberi penanda belum jelas cocok dengan arti “PO bulan tersebut” dan kolom Open PO yang saat ini dikelompokkan berdasarkan `po_date`.

Findings:
- id: F1
  severity: medium
  rule: -
  path: docs/plans/2026-11-06-po-wo-qty-gap.md:54-56
  evidence: Rencana menempatkan penanda pada bulan WO, meskipun PO bertanggal bulan lain. Sementara itu, kolom Open PO memakai `open_po_monthly` berdasarkan bulan `po_date` (`apps/web/src/features/forecast/rm/components/recommendation-columns.tsx:203-205`). Contoh: WO Januari berjumlah 100 dan PO Februari mengalokasikan 40; rencana memberi penanda di Januari, bukan Februari.
  fix: Tegaskan bulan yang dimaksud pada keputusan bisnis dan samakan pengelompokan penanda dengan keputusan itu. Jika penanda harus berada pada bulan WO, jelaskan bahwa kolom Open PO menampilkan penanda alokasi WO lintas bulan PO.

Coverage: AGENTS.md, CLAUDE.md, docs/product-context.md; kedua README modul; seluruh plan; rule backend/frontend, DESIGN.md, dan testing-policy.md; kode form PO, payload, alasan baris, editor, validasi dan reservasi service PO, pembacaan serta mapper Forecast RM, shared schema, dan kolom rekomendasi. Saya tidak menjalankan tes atau gate sesuai instruksi.  
Limitations: Diff tidak disediakan. Saya tidak memverifikasi perubahan kode pada commit `33f1ea9b` atau status cabang Prodev; penilaian kode berdasarkan file yang tersedia di workspace.```

## Dispositions

- F1 (medium): accepted. The month meaning is a business rule, so it went to the user (L022). User decision 2026-11-06: "WO Januari sudah pasti untuk PO Januari". The marker stays on the Work Order month; the plan risk bullet now records the decision and that the code does not enforce it.
