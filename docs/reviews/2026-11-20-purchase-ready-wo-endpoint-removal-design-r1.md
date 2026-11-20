# DESIGN review r1 — purchase-ready-wo-endpoint-removal

Reviewed commit: 37f05ad7616e1d90d30b97c9e4a2e9315a46db87
Reviewer: Codex CLI 0.169.0, model gpt-6-luna, effort high, `codex exec -s read-only` (reviewer row pass, `transports.md`)
Author: claude:opus-5-5
Target: `docs/modules/purchase/flow-simplify/` (BR23 delta); delta diff `/tmp/purchase-ready-wo-removal/design-delta-37f05ad76.diff`

## Reply

Verdict: APPROVED  
Summary: [Certain] Tujuan penghapusan jelas, AC35–AC36 dapat diuji, dan tidak ditemukan pemanggil aktif di kode aplikasi. Ada dua temuan rendah terkait referensi rencana dan koleksi Postman.

Findings:
- id: F1
  severity: low
  rule: -
  path: docs/modules/purchase/flow-simplify/api.md:14
  evidence: Tautan menunjuk ke `2026-11-20-purchase-ready-wo-endpoint-removal.md`, tetapi berkas yang ada adalah `docs/plans/2026-11-20-purchase-wo-ready-duplicate.md`, yang juga ditautkan README.
  fix: Perbaiki tautan setelah rencana penghapusan ditetapkan.

- id: F2
  severity: low
  rule: -
  path: apps/api/docs/postman/erp-flamboyan.postman_collection.json:12657
  evidence: Koleksi Postman masih menyediakan permintaan “List Ready Work Orders” ke `/api/app/purchase/po/candidates/ready`. Permintaan tersimpan itu akan menghasilkan 404 setelah endpoint dihapus, meski bukan pemanggil runtime.
  fix: Sertakan penghapusan atau penandaan permintaan Postman dalam rencana rollout agar koleksi tidak menyiratkan endpoint masih tersedia.

Coverage: AGENTS.md, docs/product-context.md, delta diff, bagian README yang diminta, api.md, ui.md bagian “Draf & WO” dan “Kebutuhan dari WO”; sumber route, service, controller, shared schema, app.ts, dan komponen web yang diminta; pencarian `candidates/ready` dan `ReadyWorkOrder` di apps/, packages/, dan scripts/; entri Postman terkait. HEAD cocok dengan commit yang ditinjau.

Limitations: Tes dan gate tidak dijalankan sesuai instruksi.
## Dispositions

- F1 (low): REJECTED. The link targets the plan of this escalation. `docs/plans/2026-11-20-purchase-ready-wo-endpoint-removal.md` exists since `fcd8d3978`; the reviewed commit predates it.
- F2 (low): ACCEPTED. Plan T11 removes the Postman item "List Ready Work Orders" and runs `postman:validate`.

Loop result: APPROVED in round 1. No open high or medium finding.

Candidate lessons: none.
