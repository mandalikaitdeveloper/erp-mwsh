# Purchasing warehouse access revision — DESIGN+PLAN review r1

- Reviewed commit: `3e8b92f9d`
- Reviewer: Codex CLI 0.169.0, model `gpt-6-luna`, effort `high`, `codex exec -s read-only`

## Reply

Verdict: REVISE  
Summary: [Certain] Tujuan revisi dan rollout tanpa migrasi selaras dengan kode yang diperiksa. Satu celah cakupan uji keamanan masih terbuka; ada juga dua temuan rendah pada format temuan kode dan panjang kalimat.

Findings:
- id: F1
  severity: medium
  rule: S01
  path: docs/plans/2026-11-22-stock-opname-gudang.md:118
  evidence: `api.md:18` mensyaratkan `purchase:tracking:write` dan `qc:incoming:create`, tetapi verifikasi T29 hanya mencantumkan 403 tanpa kunci pertama. Tidak ada skenario 403 bagi pemanggil yang punya kunci pertama tetapi tidak punya `qc:incoming:create`.
  fix: Tambahkan kasus 403 tanpa `qc:incoming:create` ke AC22 dan verifikasi T29.
- id: F2
  severity: low
  rule: Writing standard, AGENTS.md
  path: docs/modules/purchase/receipt-flow/README.md:150
  evidence: AC22 menggabungkan hasil lookup, penolakan token lain, dan tampilan sidebar dalam satu kalimat panjang. BR17 di baris 153 dan uraian revisi rencana di baris 105–111 juga melampaui batas 25 kata per kalimat deskriptif.
  fix: Pecah AC22 menjadi kriteria terpisah, lalu ringkas kalimat panjang pada BR17 dan uraian rencana.
- id: F3
  severity: low
  rule: docs/conventions/discovery.md §5
  path: docs/plans/2026-11-22-stock-opname-gudang.md:103
  evidence: Catatan revisi memuat klaim dan rujukan, tetapi tidak memakai format `## Codebase findings` dengan butir Exists, Affected, Not found, dan Recommendation. Hasil pemeriksaan scope Warehouse di service purchase/QC serta pengecualian BSEC001 tidak dicatat di sana.
  fix: Tambahkan catatan temuan kode untuk revisi ini di format yang ditentukan.

Coverage: Diff tersimpan, baris 1–132; `permission-dependencies.ts:110–160`; `purchase-capabilities.ts:1–58`; `use.incoming.ts:20–45`; `tracking-arrival-dialog.tsx:40–60`; `tracking-shipments-section.tsx:50–70`; `tracking.route.ts:1–110`; `incoming-arrival.shared.ts:100–126`; `tracking.service.ts:1–180, 749–755`; `warehouse.service.ts:71–79, 209–213`; `check-security-quality.ts:1–105`; receipt-flow README/API/UI; access-scope README; RBAC README; plan lengkap; hasil pencarian pemanggil, scope service, dan klaim dokumentasi lama. Tidak ditemukan pemeriksaan scope Warehouse di service purchase atau QC yang dicari. Klaim lama yang ditemukan berada di rencana/review historis.
Limitations: Tidak menjalankan tes atau gate sesuai instruksi. Tidak meninjau implementasi revisi karena target hanya desain, rencana, dan diff dokumentasinya.

## Dispositions

- F1 (medium): accepted. AC23 adds the 403 without `qc:incoming:create`; T29 Verification names both 403 cases.
- F2 (low): accepted. AC22 split into AC22–AC24; BR17 and the plan intro shortened.
- F3 (low): accepted. The plan revision has a Codebase findings block.
