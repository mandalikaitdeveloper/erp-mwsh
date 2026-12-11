# DESIGN review r1 — slice B — termin-tracking S2–S4

- Reviewed SHA: 1bc58bd0c
- Reviewer: codex (Orca structured worker), model gpt-6-luna, effort high
- Author: claude-opus-5-5
- Spec: /tmp/purchase-termin-tracking-s2s4/spec-design-B-r1.txt

## Reply

```text
Verdict: REVISE
Summary: [Certain] Desain S3 belum siap disetujui karena acceptance criteria membalik makna outstanding, contoh ETA salah, dan kontrak PATCH transit days tidak cukup mendefinisikan perilaku lama. Saya menemukan empat temuan konkret pada S3.

Findings:
- id: F1
  severity: high
  rule: BR22, BR23
  path: docs/modules/purchase/termin-tracking/flow.md:175-178; docs/modules/purchase/termin-tracking/api.md:158-166
  evidence: Definisi benar menyebut outstanding = shipped − net ordered dan baris hanya jika outstanding < 0, tetapi summary.outstanding_by_unit disebut sebagai jumlah negatif. AC29 justru memberi item −300 pcs dan −50 pcs namun KPI 350 pcs positif; UI menyebut tile Qty Outstanding 350 pcs. Menampilkan nilai negatif akan bertentangan dengan contoh dan makna kuantitas outstanding.
  fix: Nyatakan summary.qty sebagai nilai absolut dari jumlah outstanding negatif per unit, atau ubah semua contoh/tampilan agar konsisten bertanda negatif.
- id: F2
  severity: medium
  rule: AC25, BR21
  path: docs/modules/purchase/termin-tracking/README.md:242; docs/modules/purchase/termin-tracking/flow.md:182
  evidence: ETA 2027-03-31 dikurangi tanggal 2027-03-01 = 30 hari. Titik tengah adalah 2027-03-16; 2027-03-10 bukan near-finish, 2027-03-16 memenuhi follow-up, dan 2027-03-24 sisa 7 hari sehingga near-finish. Angka ini konsisten; namun rule “Terlambat when today > ETA” menghasilkan pada 2027-04-01 days_left −1 sesuai AC25. Tidak ada kesalahan hitung pada contoh timeline.
  fix: -
- id: F3
  severity: medium
  rule: H06, contract clarity
  path: docs/modules/purchase/termin-tracking/flow.md:195-199; docs/modules/purchase/termin-tracking/ui.md:361-363
  evidence: Rancangan PATCH hanya menyebut PATCH tanpa transit_days mempertahankan nilai, dan shipped_on yang diubah dengan transit_days yang diset menghitung ulang ETA. Tidak mendefinisikan kasus edit shipped_on tanpa transit_days untuk shipment baru yang transit_days-nya sudah tersimpan, atau pengiriman lama dengan transit_days null; response/form harus membedakan ETA lama yang dipertahankan dari ETA yang dihitung. Skema saat ini menerima eta_date sebagai input (tracking.schema.ts:192-219), sehingga kontrak harus eksplisit mengganti field request agar caller lama tidak mengirimnya.
  fix: Tetapkan matriks PATCH shipped_on/transit_days, termasuk clear date dan legacy ETA; hapus eta_date dari request schema dan hash idempotensi, lalu sebutkan migrasi consumer.
- id: F4
  severity: medium
  rule: BR28, ADR 0026
  path: docs/modules/purchase/termin-tracking/ui.md:290,324-330,387-389; docs/modules/purchase/termin-tracking/api.md:136
  evidence: Semua list baru dirancang infinite dengan 50 per halaman, tetapi API memakai page-based withListWindow dan window maksimum 5000 (`boundary.ts:75-88,117-124`); dengan page 101 hasil tambahan tak dapat diminta. Ini bukan infinite tanpa batas. Implementasi hook UI pada PO lists memakai infinite query, sementara tracking-list saat ini memakai paged pager; desain perlu menetapkan migrasi query hook dan UX ketika batas window tercapai.
  fix: Nyatakan batas 5000 dan state akhir/tautan ke filter, atau pilih cursor pagination; sebutkan hook/route query state yang berubah.

Coverage: AGENTS.md, CLAUDE.md, .agents/prompt-review.md, docs/product-context.md, backend/frontend rule catalogs, docs/DESIGN.md; seluruh docs/modules/purchase/termin-tracking/README.md, ui.md, api.md, data.md, flow.md (fokus S3); docs/modules/purchase/tracking/{README,ui,api,data,flow}.md; apps/api/src/modules/application/purchase/tracking/{tracking.route.ts,tracking.service.ts}; packages/shared/src/purchase/tracking/tracking.schema.ts; packages/shared/src/lib/boundary.ts; apps/api/prisma/schema.prisma; apps/api/src/modules/application/qc/incoming/{incoming.service.ts,internal/incoming-shipment-list.shared.ts}; apps/web/src/features/purchase/tracking/components/{tracking-list.tsx,tracking-shipment-form-body.tsx}; apps/web/src/features/purchase/po/components/po-infinite-lists.tsx; apps/web/src/components/ui/table/use-load-more-sentinel.ts; apps/web/src/components/layout/sidebar.config.ts; docs/architecture/0026-paged-list-take-500.md.
```

## Dispositions

- F1 accepted. api.md and flow.md: `summary.outstanding_by_unit[].qty` is the absolute value (positive); row
  `outstanding_qty` stays negative. ui.md aligned.
- F2 rejected — no defect: the reviewer's own recomputation confirms AC25 (fix "-").
- F3 accepted. flow.md → Shipment save: an explicit PATCH matrix (effective values, legacy ETA, clear ship date), POST
  rule, the request hash, and the `eta_date` removal path (lock keeps it optional, service ignores it, plan T40 removes it).
- F4 accepted. ui.md → List loading mode and api.md → Query: the 10 000-row window (`MAX_LIST_WINDOW`), the end state via
  `isListWindowCapped` (`apps/web/src/components/ui/table/data-table-pagination.tsx:36`). Totals cover every filtered row.
  Cursor paging is rejected: ADR 0026 keeps page-based lists, and 200 pages of 50 outstanding items is above the
  measured scale (workbook dashboards list 25 and 11 outstanding PO).
