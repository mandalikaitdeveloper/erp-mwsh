# FG paired RM link — DESIGN review r1

- Reviewed commit: 079d68b1
- Reviewer: Codex CLI 0.167.0, gpt-6-luna, effort high, `codex exec -s read-only`
- Author: Claude Code (claude-opus-5-5)

## Reviewer reply

Verdict: REVISE  
Summary: [Certain] Desain belum menetapkan kompatibilitas unit RM–FG, izin baca untuk picker, dan penanganan deadlock. Pembuatan RM juga belum membatasi kode FG yang melebihi batas barcode RM.

Findings:
- id: F1
  severity: high
  rule: -
  path: docs/modules/inventory/fg/README.md:56
  evidence: P2 mengizinkan RM unpaired tanpa syarat unit; P3 juga mengizinkan pemilihan RM lain. Namun, alur QC yang sudah ada memindahkan kuantitas RM ke stok FG dengan konversi 1:1 (`docs/modules/qc/handover-to-fg/README.md:35-43`). Skenario: RM berunit kg dipasangkan dengan FG berunit pcs, lalu penerimaan QC mencatat kuantitas kg sebagai stok pcs. Codebase findings pasangan juga belum mencatat dampak PO dan QC tersebut.
  fix: Tetapkan aturan kompatibilitas unit untuk mode EXISTING. Tolak pasangan dengan unit berbeda atau spesifikasikan konversi yang dipakai PO dan QC. Catat dampak pasangan pada PO dan QC, lalu tambahkan acceptance scenario untuk unit berbeda.
- id: F2
  severity: medium
  rule: FS01
  path: docs/modules/inventory/fg/api.md:43-44
  evidence: Picker memakai `GET /api/app/inventory/rm`, yang membutuhkan `inventory:rm:read`. Izin itu tidak termasuk dalam tiga izin pasangan yang ditetapkan desain. Skenario: pengguna memiliki `inventory:fg:write`, `inventory:rm:write`, dan `forecast:recipe:write`, tetapi tanpa izin baca RM; picker menerima 403. Builder yang ada memeriksa `inventory:rm:read` untuk material EXISTING (`builder.controller.ts:21-29`).
  fix: Tetapkan izin baca RM untuk alur EXISTING dan gate picker sesuai izin itu, atau sediakan pencarian RM dengan izin yang memang disepakati. Selaraskan actor, API, dan UI.
- id: F3
  severity: medium
  rule: D14
  path: docs/modules/inventory/fg/README.md:134
  evidence: Keputusan Pair menetapkan lock FG lalu RM, tetapi tabel error API tidak mencantumkan deadlock atau serialization failure (`docs/modules/inventory/fg/api.md:48-56`). PO submit/approve mengunci RM lalu FG (`apps/api/src/modules/application/purchase/po/po.service.ts:1160-1184`). Skenario: pairing mengunci FG dan menunggu RM, sementara approval PO mengunci RM dan menunggu FG; transaksi dapat deadlock.
  fix: Tetapkan pemetaan deadlock dan serialization failure menjadi 409 tanpa perubahan parsial. Tambahkan skenario race pairing dengan submit atau approval PO.
- id: F4
  severity: medium
  rule: H02
  path: docs/modules/inventory/fg/README.md:58
  evidence: P4 mensyaratkan barcode RM sama dengan kode FG. Skema menerima kode FG hingga 100 karakter (`packages/shared/src/inventory/fg/fg.schema.ts:7-10`), sedangkan barcode RM dibatasi 50 karakter (`packages/shared/src/inventory/rm/rm.schema.ts:42-44`). Skenario: FG berkode 60 karakter tanpa RM cocok; **Buat RM dari FG** mencoba menyimpan barcode yang tidak muat.
  fix: Tetapkan respons 422 untuk kode FG di atas 50 karakter dan jelaskan perilaku UI. Tambahkan kondisi tersebut ke AC9, termasuk pilihan untuk menghubungkan RM lain.

Coverage: Membaca `AGENTS.md`, `CLAUDE.md`, `docs/product-context.md`, diff yang disediakan, lima dokumen FG, skema Prisma terkait, builder, helper penulisan RM dan Prodev, recipe service, FG/RM service dan route, skema shared, Edit FG, `RmPicker`, dokumen anchor group, dokumen QC handover, katalog aturan, checklist review dan auth, serta OWASP coverage.

### Coverage (owasp.md)
- Idempotency: n/a — pairing mengubah master data, bukan posting stok, uang, atau dokumen; replay 409 dan constraint unik dijelaskan di P1, P2, AB12, AB13.
- Race conditions: found — F3; desain menyebut lock dan constraint, tetapi belum menetapkan hasil deadlock.
- N+1: not found — operasi pasangan satu FG; picker memakai query daftar RM berpaginasi, tanpa query per baris.
- A01 Access control / API1 / API5 / API7: found — F2; izin baca RM picker belum tercakup. Tidak ada URL dari pengguna. Batas tenant n/a karena ERP tidak memiliki tenant.
- A02 Misconfiguration / API8: n/a — tidak ada perubahan konfigurasi, CORS, atau security headers yang ditargetkan.
- A03 Supply chain: n/a — tidak ada perubahan dependency.
- A04 Cryptography: n/a — tidak ada perubahan secret, token, atau kriptografi.
- A05 Injection: not found — request ditetapkan strict; tidak ada SQL bebas atau rendering HTML baru dalam desain.
- A06 Insecure design / API6: found — F1; unit RM–FG dan dampak PO/QC belum ditetapkan.
- A07 Authentication / API2: not found — desain memakai autentikasi aplikasi dan izin route; tidak mengubah login atau refresh.
- A08 Data integrity: found — F1; sync RM dijadwalkan setelah commit. Risiko antrean hilang tetap berlaku karena ERP belum memiliki transactional outbox.
- A09 Logging and alerting: not found — desain meminta activity log setelah sukses; tidak ada aturan alerting baru yang ditargetkan.
- A10 Exceptional conditions: found — F3; respons deadlock/serialization belum ditentukan.
- API3 Object properties: not found — request strict dan tidak membawa actor, status, atau total sebagai otoritas.
- API4 Resource consumption: not found — picker memakai daftar RM dengan paginasi; query RM memiliki batas `take`.
- API9 Inventory: n/a — tidak ada route publik atau integration route baru.
- API10 Third-party APIs: n/a — desain hanya menjadwalkan sync sheet yang sudah ada; tidak mengubah konsumsi API pihak ketiga.

Limitations: Review terbatas pada tahap DESIGN dan diff yang disediakan. Saya tidak menjalankan tes atau gate, serta tidak menjalankan git, sesuai instruksi.
## Dispositions

- F1 (high): accepted. Verified: QC handover posts RM −qty and FG +qty one to one (`docs/modules/qc/handover-to-fg/README.md:39-40`). P2 now requires the same unit (422 `PAIR_UNIT_MISMATCH`); findings name the PO and QC impact; AC13 and AB16 added; ui.md proposes only a same-unit RM.
- F2 (medium): accepted. Verified `builder.controller.ts:28`. Link mode and the picker also need `inventory:rm:read` (actor, api.md, ui.md, AC12, SOP S01 row).
- F3 (medium): accepted. Verified `po.service.ts:1160-1175` locks RM → paired FG. P10 and AB15 added; api.md and flow.md map deadlock or serialization failure to 409 `CONFLICT`; SOP D14 row cites L061.
- F4 (medium): accepted. Verified FG code max 100 (`fg.schema.ts:7-10`), RM barcode max 50 (`rm.schema.ts:43`). P4 refuses a code over 50 characters with 422; AC13 and the ui.md hint cover it.
