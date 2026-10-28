# Design review r28 — wo-single-approval

Reviewed commit: 22d60dee · Reviewer: codex-cli 0.163.0 · Model: gpt-6.1-sol · Effort: high · Mode: read-only

Verdict: REVISE
Summary: [Certain] Dua finding medium dan dua low terbuka pada commit `22d60dee`. Perbaikan r27 sudah tercermin; keputusan pengguna dan penolakan r6 F3 tidak dibuka kembali.

Findings:

- id: F1
  severity: medium
  rule: D14, BR5
  path: docs/modules/purchase/wo-single-approval/flow.md:106
  evidence: Gate gudang hanya memeriksa “Not set”. Gudang tujuan bisa masuk trash setelah draft dibuat (`apps/api/src/modules/application/warehouse/warehouse.service.ts:246–254`). Pemeriksaan FG juga melewati gudang tersebut karena `warehouseDestinationKind` menghasilkan null (`purchase/po/po.service.ts:1363`). Akibatnya, PO lengkap dapat diterbitkan menuju gudang nonaktif. QC kemudian menolak kedatangannya (`qc/incoming/incoming.service.ts:421–423`), sementara perubahan gudang setelah publish berada di luar scope.
  fix: Periksa validitas gudang melalui `warehouseDestinationKind`, selain keberadaan ID. Kunci gudang sebelum RM/WO sesuai urutan global. Tambahkan AC submit/approve setelah gudang dinonaktifkan.

- id: F2
  severity: medium
  rule: S05, D14, T07
  path: docs/modules/purchase/wo-single-approval/flow.md:137
  evidence: Bulk mengunci RM, periode, dan WO; supplier hanya dibaca. Namun perubahan `Supplier.source` tidak mengambil lock RM (`apps/api/src/modules/application/suppliers/supplier.service.ts:138–162`; request mengizinkan `source`). Skenario: bulk membaca supplier LOCAL; transaksi lain mengubahnya menjadi IMPORT dan commit; bulk kemudian menyetujui WO dengan permission LOCAL saja. Lock yang dirancang belum menstabilkan kategori supplier sepanjang pemeriksaan dan penulisan.
  fix: Tetapkan serialisasi pemeriksaan supplier terhadap perubahan kategori dan deaktivasi supplier. Selaraskan urutan lock dengan writer terkait. Tambahkan held-lock race test untuk kedua perubahan tersebut.

- id: F3
  severity: low
  rule: H01, E01
  path: docs/modules/purchase/wo-single-approval/api.md:22
  evidence: Ringkasan menyatakan semua error existing dipertahankan selain pengecualian yang disebutkan. Daftar pengecualian belum mencakup RM nonaktif. Flow:101 dan AC39 menetapkan kasus tersebut menjadi 422 `PO_INCOMPLETE`, sedangkan kode existing menghasilkan 422 `VALIDATION_ERROR` (`apps/api/src/modules/application/purchase/po/po.service.ts:1137–1144`).
  fix: Tambahkan RM nonaktif ke daftar perubahan kode error. Selaraskan ringkasan dengan flow dan AC39.

- id: F4
  severity: low
  rule: H01, T02
  path: docs/modules/purchase/wo-single-approval/api.md:49
  evidence: `PO_FG_DESTINATION_ITEM` ditandai existing untuk submit dan approve. Kode existing hanya memanggil pemeriksaan tersebut saat submit (`approval.service.ts:40`); approve tidak memanggilnya (`:192–199`). Flow:80–81 menambahkan pemeriksaan itu pada approve. Label existing menyamarkan perubahan perilaku dan tidak masuk kewajiban error planned pada AC20.
  fix: Pisahkan baris: existing untuk submit, planned untuk approve. Tambahkan AC approve setelah pasangan FG menjadi tidak valid; pastikan keputusan dan nomor PO tidak berubah.

Coverage: Lima dokumen target dibaca penuh sebelum penyusunan finding. Diperiksa: AGENTS.md, CLAUDE.md, product context, approval hierarchy, legacy business-flow §§2/4/5/6, seluruh laporan/disposisi r1–r27, katalog BE/FE, checklist review/security/auth, dan SOP decisions. Klaim Codebase findings dicocokkan dengan source yang dirujuk. Seluruh 13 baris endpoint dibandingkan dengan AC20 dan tabel error. Flag, status, permission, error, serta rollout dicari lintas folder.

- Idempotency: not found; scope actor, hash, unique constraint, respons tersimpan, replay, dan siklus key diperiksa.
- Race conditions: found F2; lock reservasi, periode, trigger, dan AC konkurensi diperiksa.
- N+1: not found; bulk set-based dan reservasi batch diperiksa manual.
- A01 Access control / API1 / API5 / API7: found F2; permission, scope, hierarchy diperiksa. Tanpa URL outbound baru.
- A02 Misconfiguration / API8: not found; flag dan rollout stop-start diperiksa.
- A03 Supply chain: n/a; dependency tidak berubah.
- A04 Cryptography: n/a; kriptografi tidak berubah.
- A05 Injection: not found pada rancangan; pola SQL dan escaping print diperiksa.
- A06 Insecure design / API6: found F1–F2. Self-publish dan pemberian `publish` kepada pemegang `order` tetap risiko yang diterima pengguna.
- A07 Authentication / API2: n/a; autentikasi tidak berubah.
- A08 Data integrity: found F1; transaksi, history, dan audit flag diperiksa.
- A09 Logging and alerting: not found; activity log dan pengecualian replay diperiksa. Alerting tidak berubah.
- A10 Exceptional conditions: found F3–F4.
- API3 Object properties: not found; mapping dan kompatibilitas nested schema strict diperiksa.
- API4 Resource consumption: not found; batas bulk 100 dan query batch diperiksa.
- API9 Inventory: found F4; inventaris endpoint dan scope Postman diperiksa.
- API10 Third-party APIs: n/a; integrasi eksternal tidak berubah.

Limitations: Review DESIGN; implementasi usulan dan topologi deployment belum diverifikasi. Risiko konkurensi dianalisis dari source, tanpa reproduksi runtime. CodeGraph MCP tidak tersedia; RTK.md tidak ditemukan. Tidak mengubah file atau menjalankan tes/gate/browser. HEAD cocok dengan target; worktree bersih.


## Dispositions

All 4 checked against the code; all accepted.
- F1: the gate checks the warehouse through `warehouseDestinationKind` (trash → missing); the lock step locks the warehouse row `FOR SHARE` first; AC40.
- F2 (S05, D14): bulk locks the preferred supplier rows `FOR SHARE` (id order) after the RM rows; the supplier writer holds no RM, period, or WO lock, so no cycle; SOP D14 aligned; AC41.
- F3: the api.md summary names the inactive-RM code change.
- F4: approve FG destination is a planned row, submit stays existing; AC42.
Self-check: grep for the replaced phrases and a table-row closure check.
