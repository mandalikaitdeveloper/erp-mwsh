# PLAN review r2 — po-wo-qty-gap

Reviewed commit: 531cf3dc · Reviewer: Codex CLI 0.167.0, gpt-6-luna, effort medium (user choice), `codex exec -s read-only`

```text
Verdict: REVISE  
Summary: **[Certain]** F1 tertutup: keputusan pengguna menetapkan WO bulan M sebagai bulan PO yang ditandai. **[Likely]** Rencana masih dapat menampilkan penanda untuk alokasi PO draft atau pending approval, meski kolom Open PO menghitung status PO yang berbeda.

Findings:
- id: F2
  severity: medium
  rule: -
  path: docs/plans/2026-11-06-po-wo-qty-gap.md:25-27
  evidence: Rencana menghitung `po_quantity` dari alokasi pada setiap PO selain `CANCELLED`. Sementara itu, kolom Open PO dibentuk melalui `fetchOpenPoMonthlyMap`, yang memakai `OPEN_PO_STATUS` (`apps/api/src/modules/application/forecast/rm/internal/rm-forecast.read.shared.ts:83-102`). Skenario: hanya PO `DRAFT` mengalokasikan 40 dari WO 100; rencana menghitung gap 40, padahal PO itu belum masuk ke Open PO bulanan. T2 tidak menetapkan atau menguji status PO yang dihitung.
  fix: Tetapkan status PO yang harus dihitung untuk penanda, selaraskan dengan aturan bisnis kolom Open PO, lalu tambahkan kasus status draft dan pending approval pada verifikasi T2.

Coverage: AGENTS.md, CLAUDE.md, docs/product-context.md; README purchase dan forecast; seluruh plan dan diff r2; review r1 serta disposisi F1; file PO form schema, payload, reason helper, line editor, service PO di sekitar reservasi dan validasi; file Forecast RM read dan mapper; shared schema; recommendation columns; aturan backend dan frontend, DESIGN.md, serta testing-policy.md. Saya memeriksa BR1, BR6, keputusan amend 2026-11-04, ownership, kontrak, urutan dependensi, verifikasi, edge case yang diminta, dan SOP.  
Limitations: Saya tidak menjalankan test atau gate sesuai instruksi. Saya menilai diff r2 dan file yang tersedia di workspace; saya tidak memverifikasi status cabang Prodev.```

## Dispositions

- F1: closed (reviewer confirmed).
- F2 (medium): accepted. PO quantity now counts only approved POs (`ORDERED`, `PARTIALLY_RECEIVED`, `RECEIVED`), aligned with `OPEN_PO_STATUS` plus `RECEIVED`. A Work Order with PO quantity 0 has no marker. T2 Verification adds the `DRAFT`, `PENDING_APPROVAL`, `RECEIVED`, and zero cases. The user confirms this definition at plan approval.
