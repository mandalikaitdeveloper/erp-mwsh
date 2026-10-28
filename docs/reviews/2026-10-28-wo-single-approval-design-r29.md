# Design review r29 — wo-single-approval

Reviewed commit: c79096db · Reviewer: codex-cli 0.163.0 · Model: gpt-6.1-sol · Effort: high · Mode: read-only

Verdict: REVISE
Summary: [Certain] Tiga temuan medium dan dua low tersisa pada `c79096db`. Disposisi r1–r28 sudah diperiksa; keputusan pengguna dan penolakan r6 F3 tidak dibuka kembali.

Findings:
- id: F1
  severity: medium
  rule: D14, T07
  path: docs/modules/purchase/wo-single-approval/flow.md:139
  evidence: Bulk mengunci RM sebelum supplier. Writer PO memakai urutan sebaliknya: `po.service.ts:1032–1048` mengunci supplier lalu RM; `purchase-order.shared.ts:525–530` juga mengunci supplier sebelum commitment mengunci RM. Skenario: bulk memegang RM dan menunggu supplier; create atau submit memegang supplier dan menunggu RM. Terbentuk deadlock. SOP README:173 belum mempertimbangkan siklus ini.
  fix: Selaraskan urutan supplier/RM dengan seluruh writer terkait. Pertahankan validasi preferred supplier setelah lock. Tambahkan held-lock race bulk melawan create dan submit PO.

- id: F2
  severity: medium
  rule: FD01, FQ01, FQ02
  path: docs/modules/purchase/wo-single-approval/ui.md:28
  evidence: Switch biaya/PPN hanya ditetapkan untuk PO editor; perubahan UI amend hanya permission pada baris 59. Amend memakai state dan converter terpisah (`components/actions/amend-form.ts:8–17`, `po-amend-payload.ts:51–63`), tanpa flag tersebut. BR14 dan API:128–130 menolak penambahan charge jika flag tersimpan tetap true. Jalur UI untuk mengubah flag bersama charge belum dirancang.
  fix: Tambahkan perilaku drawer amend, default flag, pengiriman payload, dan deteksi perubahan flag pada converter. Tambahkan AC UI untuk penambahan charge dengan perubahan flag serta amend flag saja.

- id: F3
  severity: medium
  rule: D14, T07
  path: docs/modules/purchase/wo-single-approval/flow.md:82
  evidence: Pemeriksaan FG menggunakan `assertFgDestinationItems`, yang membaca `paired_fg.deleted_at` tanpa lock (`po.service.ts:1365–1367`). Lock step hanya melindungi warehouse, RM, dan WO. Soft-delete FG mengubah baris FG tanpa mengunci RM (`inventory/fg/fg.service.ts:446–454`). Setelah pemeriksaan lolos, FG dapat masuk trash sebelum transaksi publikasi commit; PO tetap menjadi ORDERED meski syarat FG sudah gagal.
  fix: Tetapkan serialisasi pemeriksaan FG terhadap soft-delete, dengan urutan lock konsisten lintas writer. Tambahkan race test submit/approve melawan soft-delete FG.

- id: F4
  severity: low
  rule: H01, E01
  path: docs/modules/purchase/wo-single-approval/flow.md:53
  evidence: Diagram menjalankan “commitment checks” sebelum completeness gate. Baris 75 dan 96–98 menetapkan commitment check setelah gate. Pemisahan lock step dan validasi dari perbaikan r24–r25 belum tercermin konsisten pada diagram.
  fix: Ubah langkah diagram menjadi lock step. Tempatkan commitment check setelah gate dan pemeriksaan FG.

- id: F5
  severity: low
  rule: H01, E01
  path: docs/modules/purchase/wo-single-approval/api.md:65
  evidence: Kondisi amend 422 `VALIDATION_ERROR` hanya menyebut status dan aturan harga. AC33 menetapkan request flag bernilai sama menghasilkan 422 “Tidak ada perubahan pada PO”; guard existing berada di `amend.service.ts:178–179`. Kondisi tersebut belum tercantum dalam tabel error.
  fix: Tambahkan kondisi tidak ada perubahan pada baris error amend, termasuk pengiriman ulang nilai flag yang sama.

Coverage: Lima dokumen target dibaca penuh sebelum penyusunan temuan. Diperiksa: AGENTS.md, CLAUDE.md, product context, approval hierarchy, legacy business-flow §§2/4/5/6, seluruh review/disposisi r1–r28, katalog BE/FE, checklist review/security/auth, SOP decisions, dan seluruh klaim Codebase findings. Seluruh 13 baris endpoint dicocokkan dengan AC20 dan tabel error. Flag, permission, status, error, serta rollout dicari lintas folder.

- Idempotency: not found; scope actor, hash, unique constraint, respons tersimpan, replay, dan siklus key diperiksa.
- Race conditions: found F1, F3; lock reservasi, periode, supplier, warehouse, FG, dan trigger diperiksa.
- N+1: not found; bulk set-based dan pembacaan reservasi batch diperiksa manual.
- A01 Access control / API1 / API5 / API7: not found; permission, scope, hierarchy diperiksa. Tanpa URL outbound baru.
- A02 Misconfiguration / API8: not found; flag dan rollout stop-start konsisten.
- A03 Supply chain: n/a; dependency tidak berubah.
- A04 Cryptography: n/a; kriptografi tidak berubah.
- A05 Injection: not found pada rancangan; pola SQL dan escaping print diperiksa.
- A06 Insecure design / API6: found F1–F3. Self-publish dan pemberian `publish` kepada pemegang `order` tetap risiko yang diterima pengguna.
- A07 Authentication / API2: n/a; autentikasi tidak berubah.
- A08 Data integrity: found F3; transaksi, history, dan audit flag diperiksa.
- A09 Logging and alerting: not found; activity log dan pengecualian replay diperiksa. Alerting tidak berubah.
- A10 Exceptional conditions: found F4–F5.
- API3 Object properties: found F2; kontrak dan consumer amend diperiksa.
- API4 Resource consumption: not found; batas bulk 100 dan query batch diperiksa.
- API9 Inventory: not found; inventaris endpoint dan cakupan Postman diperiksa.
- API10 Third-party APIs: n/a; integrasi eksternal tidak berubah.

Limitations: Review DESIGN; implementasi usulan dan topologi deployment belum diverifikasi. Risiko konkurensi dianalisis dari source tanpa reproduksi runtime. CodeGraph MCP tidak tersedia; RTK.md tidak ditemukan. Tidak mengubah file atau menjalankan tes, gate, maupun browser. HEAD cocok; working tree bersih.


## Dispositions

All 5 checked against the code; all accepted.
- F1 (D14): bulk locks preferred supplier rows before RM rows, the order of the PO writers (`po.service.ts:1032-1048`, `purchase-order.shared.ts:525-530`); it re-reads the preferred link after the RM lock; SOP D14 aligned; AC43.
- F2: amend drawer gets the two switches, converter sends a changed flag only; AC45.
- F3: the lock step locks paired FG rows `FOR SHARE` for an FG destination; the FG soft delete writes only its row, so no cycle; AC44.
- F4: the flag-off sequence diagram shows lock step → gate → FG → commitment.
- F5: amend 422 row names the no-change guard.
Self-check: grep for the replaced phrases and a table-row closure check.
