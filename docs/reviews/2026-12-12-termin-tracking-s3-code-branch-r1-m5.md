# CODE review r1 — branch S3, slice m5 — termin-tracking S3

- Reviewed SHA: ea7e8cac3 (fork a511567f5)
- Reviewer: codex exec -s read-only, model gpt-6-luna, effort medium
- Spec: /tmp/purchase-termin-tracking-s2s4/code/branch-s3-r1/spec-m5.txt; diff /tmp/purchase-termin-tracking-s2s4/code/branch-s3-r1/m5.diff. The orchestrator wrote the S3 records (docs only) in this worktree during the round; no reviewer write.

## Reply

```text
Verdict: REVISE  
Summary: [Certain] Layar PO Delivery membuka detail tracking tanpa membawa asal daftar. Tombol kembali lalu selalu menuju PO Tracking, sehingga pengguna kehilangan konteks dan filter PO Delivery.

Findings:
- id: F1
  severity: medium
  rule: -
  path: apps/web/src/features/purchase/tracking/components/tracking-delivery-list.tsx:35
  evidence: Tautan nomor PO tidak membawa konteks PO Delivery. Di [tracking-detail.tsx:55](apps/web/src/features/purchase/tracking/components/tracking-detail.tsx:55), tombol kembali selalu menuju `/purchase/tracking`. Ini tidak memenuhi alur S3 di `ui.md:276–277`, yang meminta kembali ke daftar asal.
  fix: Bawa rute asal dan pencariannya saat membuka detail dari PO Delivery, lalu gunakan konteks itu pada tombol kembali.

Coverage: Diff m5 dibaca dalam potongan; komponen delivery, history, production, totals, feed state, list, dan data table; route tracking dan delivery; `po-tracking-link.tsx`; label tracking; `incoming-shipment-hint.tsx`; allowlist parity; tes daftar production, delivery, tracking, dan detail; dokumen S3 `ui.md`, README, API, data, flow, dokumen tracking, plan, aturan frontend, kebijakan tes, checklist review keamanan dan kode, serta bukti security track.

Limitations: Tidak menjalankan tes atau perintah lain, sesuai instruksi. Tidak menilai implementasi file di slice lain; untuk bagian tersebut saya membaca dokumen desain dan bukti review yang tersedia.
```

## Dispositions

- F1 (medium) accepted: the PO number link of PO Delivery carries the origin (route and search); the tracking detail back button returns to `/purchase/delivery` with that search (ui.md → Screen flow S3: back returns to the list and tab the user came from).
