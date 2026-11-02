# Design review r30 — wo-single-approval

Reviewed commit: 155e711a · Reviewer: codex-cli 0.163.0 · Model: gpt-6.1-sol · Effort: high · Mode: read-only

Verdict: REVISE
Summary: [Certain] Dua temuan medium dan dua low terbuka pada `155e711a`. Perbaikan r29 tercantum, tetapi keselamatan lock lintas writer belum lengkap; keputusan pengguna dan penolakan r6 F3 tidak dibuka kembali.

Findings:

- id: F1
  severity: medium
  rule: D14, T07
  path: docs/modules/purchase/wo-single-approval/flow.md:71
  evidence: Publish menetapkan urutan warehouse → RM. Draft create mengambil lock RM melalui `po.service.ts:1043–1048`, lalu lock warehouse melalui `:1335–1340`, dipanggil pada `:1393–1400`. Replace memakai urutan serupa (`:1740–1748`). Skenario sah: RM R terdaftar pada supplier A; PO MANUAL supplier B memakai R dengan override_reason, tanpa hubungan supplier-material B (`:940–950`). Create A memegang R dan menunggu warehouse W; publish B memegang W dan menunggu R. Lock supplier tidak memutus siklus tersebut karena B tidak termasuk supplier terkait R.
  fix: Selaraskan urutan warehouse/RM pada publish, create, dan replace. Tambahkan held-lock race submit/approve melawan create/replace dengan supplier berbeda.

- id: F2
  severity: medium
  rule: D14, T07
  path: docs/modules/purchase/wo-single-approval/flow.md:166
  evidence: Bulk mengunci beberapa supplier menurut id. Namun replace terlebih dahulu mengunci supplier PO melalui `po.service.ts:1727` dan `purchase-order.shared.ts:525–530`. Setelah itu, `lockDraftResources` mengunci seluruh supplier terkait menurut id (`po.service.ts:1026–1037`, dipanggil pada `:1740`). Contoh: replace memegang supplier 2, lalu meminta supplier 1. Bulk dua WO dengan preferred supplier 1 dan 2 memegang supplier 1, lalu menunggu supplier 2. Terbentuk deadlock. AC43 hanya mencakup create dan submit; disposisi r29 F1 belum menutup kasus replace.
  fix: Tetapkan urutan global seluruh lock supplier, termasuk supplier PO yang dikunci lebih dahulu. Tambahkan race bulk beberapa supplier melawan draft replace.

- id: F3
  severity: low
  rule: D14
  path: docs/modules/purchase/wo-single-approval/flow.md:131
  evidence: Pembuka menyatakan urutan bulk sama dengan single-row: RM → periode → WO. Diagram baris 142 dan SOP README:176 menetapkan supplier → RM → periode → WO. Single-row existing memang tidak mengambil lock supplier (`candidates.service.ts:351–375`). Klaim kesamaan urutan tidak sesuai diagram maupun kode.
  fix: Nyatakan bulk menambahkan lock supplier sebelum urutan single-row. Selaraskan klaim pada SOP README.

- id: F4
  severity: low
  rule: H02, S22
  path: docs/modules/purchase/wo-single-approval/README.md:160
  evidence: AB2 mengaitkan batas array JSON bulk dengan H03. Katalog mendefinisikan H03 untuk validasi path/query; validasi body dan batas array diatur H02 serta S22.
  fix: Ganti rujukan AB2 menjadi H02 dan S22.

Coverage: Kelima dokumen target dibaca penuh. Diperiksa: AGENTS.md, CLAUDE.md, product context, approval hierarchy, legacy business-flow §§2/4/5/6, seluruh laporan/disposisi r1–r29, katalog BE/FE, checklist review/security/auth, serta aturan UI relevan. Seluruh klaim Codebase findings dicocokkan dengan source yang dirujuk. Semua 13 baris endpoint dibandingkan dengan AC20 dan tabel error. Flag, permission, status, error, field baru, dan rollout dicari lintas folder.

- Idempotency: not found; scope actor, hash, unique constraint, respons tersimpan, replay, dan siklus key diperiksa.
- Race conditions: found F1–F2; lock supplier, warehouse, RM, FG, periode, WO, dan trigger diperiksa.
- N+1: not found; bulk set-based dan reservasi batch diperiksa manual.
- A01 Access control / API1 / API5 / API7: not found; permission, scope, hierarchy diperiksa. Tanpa URL outbound baru; tenant isolation n/a.
- A02 Misconfiguration / API8: not found; flag dan rollout stop-start diperiksa.
- A03 Supply chain: n/a; dependency tidak berubah.
- A04 Cryptography: n/a; kriptografi tidak berubah.
- A05 Injection: not found pada rancangan; pola SQL dan escaping print diperiksa.
- A06 Insecure design / API6: found F1–F2. Self-publish dan pemberian publish kepada pemegang order tetap risiko yang diterima pengguna.
- A07 Authentication / API2: n/a; autentikasi tidak berubah.
- A08 Data integrity: not found tambahan; transaksi, history, audit flag, dan replay diperiksa.
- A09 Logging and alerting: not found; activity log dan pengecualian replay diperiksa. Alerting tidak berubah.
- A10 Exceptional conditions: not found tambahan; tabel error dan prioritas guard diperiksa.
- API3 Object properties: not found; mapping, omission flag, dan kompatibilitas response strict diperiksa.
- API4 Resource consumption: not found; batas 100 dan query batch diperiksa.
- API9 Inventory: not found; endpoint dan cakupan pembaruan Postman diperiksa.
- API10 Third-party APIs: n/a; integrasi eksternal tidak berubah.

Limitations: Review DESIGN; implementasi usulan dan topologi deployment belum diverifikasi. Deadlock dianalisis dari urutan lock, tanpa reproduksi runtime. CodeGraph MCP tidak tersedia; RTK.md tidak ditemukan. Tidak mengubah file atau menjalankan tes, gate, maupun browser. HEAD cocok; worktree bersih.


## Dispositions

All 4 checked against the code; all accepted.
- F1 (D14): publish lock step is RM → warehouse → FG → WO, the order of draft create and replace (`po.service.ts:1043-1048`, `:1335-1340`, `:1740-1748`); AC43 adds a supplier-B submit against a supplier-A create and replace.
- F2 (D14): bulk takes no supplier lock, so it leaves the supplier order of replace (`po.service.ts:1727,1026-1037`). New BR18 makes the supplier update lock its RM rows (supplier → RM) before writing, which serializes a category change with bulk; AC41 reworded, AC43 adds bulk over two suppliers against replace. README D14 states one global lock order for every writer. Scope adds BR18 in the suppliers module.
- F3: flow.md says bulk keeps the single-row order and adds no lock.
- F4: AB2 cites H02, S22.
Self-check: grep for the replaced lock-order phrases and a table-row closure check.
