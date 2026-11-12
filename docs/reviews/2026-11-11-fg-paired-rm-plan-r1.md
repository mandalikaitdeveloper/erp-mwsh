# FG paired RM link — PLAN review r1

- Reviewed commit: 01f9fa95
- Reviewer: Codex CLI 0.167.0, gpt-6-luna, effort high, `codex exec -s read-only`
- Author: Claude Code (claude-opus-5-5)

## Reviewer reply

Verdict: REVISE  
Summary: **[Certain]** Saya menemukan dua celah verifikasi invariant dan satu skill wajib yang tidak dicantumkan. Permintaan proposal RM juga berpotensi gagal untuk FG dengan kode lebih dari 50 karakter.

Findings:
- id: F1
  severity: medium
  rule: -
  path: docs/plans/2026-11-11-fg-paired-rm-link.md:47
  evidence: N9 meminta query `barcode=<FG code>`, sementara [QueryRMSchema](</Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/EDIT-FG-Paired/packages/shared/src/inventory/rm/rm.schema.ts:93>) akan membatasi barcode baru hingga 50 karakter. FG menerima kode hingga 100 karakter ([fg.schema.ts](</Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/EDIT-FG-Paired/packages/shared/src/inventory/fg/fg.schema.ts:7>)). Untuk FG tanpa pasangan dengan kode 51–100 karakter, proposal mengirim query yang ditolak validasi RM; N10 hanya menonaktifkan pembuatan RM.
  fix: Lewati query proposal jika kode FG lebih dari 50 karakter. Tambahkan verifikasi UI untuk keadaan itu; pertahankan picker dan hint bahwa pembuatan RM tidak tersedia.
- id: F2
  severity: medium
  rule: D13, T11
  path: docs/plans/2026-11-11-fg-paired-rm-link.md:41
  evidence: N1 merencanakan trigger `raw_materials` untuk `INSERT` dan `UPDATE`, tetapi N3 hanya merencanakan pengujian SQL untuk update FG dan RM serta Others. Skenario yang belum diverifikasi: SQL langsung memasukkan RM dengan `paired_fg_id` dan unit berbeda; jalur `INSERT` trigger tidak memiliki kasus uji.
  fix: Tambahkan kasus migrasi untuk menolak insert pasangan yang unitnya berbeda atau RM yang berstatus Others.
- id: F3
  severity: medium
  rule: feature-plan — REQUIRED SKILL
  path: docs/plans/2026-11-11-fg-paired-rm-link.md:24
  evidence: T3 membuat atau menghubungkan RM, lalu N4 menyatakan enqueue sinkronisasi RM setelah commit. T3 mencantumkan `backend-module`, `backend-database`, dan `backend-testing`, tetapi tidak mencantumkan `sheet-sync` sebagaimana diwajibkan untuk task yang mengubah sinkronisasi Sheets.
  fix: Tambahkan `sheet-sync` ke REQUIRED SKILL T3.

Coverage:
- Idempotency: n/a — endpoint pasangan bukan POST stok, uang, atau dokumen; AB13 merencanakan pengujian submit ganda dan race.
- Race conditions: not found — AB12, AB13, AB20, serta lock order pair/import dan deadlock yang diperiksa di N3–N8.
- N+1: not found — N6 dan N8 meminta query batched; N9 meminta pengujian jumlah pemanggilan API.
- A01 Access control / API1 / API5 / API7: not found — izin route, pemeriksaan izin kondisional, scope slug, dan tidak adanya URL dari pengguna diperiksa.
- A02 Misconfiguration / API8: not found — tidak ada perubahan konfigurasi, body limit, atau autentikasi cookie yang direncanakan.
- A03 Supply chain: n/a — tidak ada dependensi baru.
- A04 Cryptography: n/a — tidak ada perubahan token, secret, atau penyimpanan kredensial.
- A05 Injection: not found — query SQL direncanakan dengan parameter; rencana mencakup pembersihan karakter kontrol pada log.
- A06 Insecure design / API6: not found — aturan abuse dan pemeriksaan izin serta unit ditinjau; celah pengujian insert dicatat sebagai F2.
- A07 Authentication / API2: not found — endpoint tetap memakai autentikasi route yang ada; tes 401 direncanakan.
- A08 Data integrity: found — F2: jalur `INSERT` trigger belum masuk verifikasi migrasi.
- A09 Logging and alerting: not found — activity log direncanakan dan tidak ada perubahan alerting.
- A10 Exceptional conditions: not found — pemetaan deadlock, serialization, dan trigger error direncanakan; eksekusi belum diverifikasi.
- API3 Object properties: not found — schema strict, actor dari request, serta detail identitas RM yang dibatasi izin diperiksa.
- API4 Resource consumption: not found — batas panjang query dan `take` diperiksa; F1 mencatat ketidakcocokan batas query dengan kode FG.
- API9 Inventory: not found — Postman collection dan dokumentasi endpoint tercantum di T11.
- API10 Third-party APIs: n/a — task memakai sinkronisasi RM Sheets yang sudah ada; tidak merencanakan klien API pihak ketiga baru.

Limitations: Saya tidak menjalankan tes, gate, browser, atau git sesuai instruksi. Saya menilai isi file di workspace dan tidak memverifikasi riwayat commit atau menjalankan migrasi terhadap database.
## Dispositions

- F1 (medium): accepted. N9: the proposal query uses `skipToken` when the FG code has more than 50 characters; its test asserts no request. N10: that state shows no proposal, keeps the picker, and disables create with its hint; a UI test covers it.
- F2 (medium): accepted. N3: the migration test adds direct SQL inserts of a paired RM with another unit, a null unit, or `is_others` (23514), and an unpaired insert that passes.
- F3 (medium): accepted. T3 adds `sheet-sync` and rule J02.
