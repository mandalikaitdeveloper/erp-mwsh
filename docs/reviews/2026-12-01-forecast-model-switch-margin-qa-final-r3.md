# Forecast model switch margin — final integration review

1 December 2026. Orca dispatch `ctx_8bf15a4f52db`. Antigravity, Gemini 4 Neon, high effort.

## Reviewer reply (verbatim)

Reviewed commit: e3cd1d5cb039a8e4c8cbf8169060473bc981a253 (post-approval delta ab75616d3..e3cd1d5cb039a8e4c8cbf8169060473bc981a253; test integration commit 0b552732e35d93f6964e8e3dfbb3b3c1c26b628f; base 248b982946a99e6212ee40eee97a46919e408150; git status --short clean)
Reviewer: Antigravity, Gemini 4 Neon (high effort; independent read-only fallback reviewer for Codex-authored delta and Claude-built feature)
Stage: CODE delta + QA final (round 3 / post-Q1 closure)

Verdict: APPROVED
Summary: [Certain] Delta pasca-persetujuan `ab75616d3..e3cd1d5cb039a8e4c8cbf8169060473bc981a253` valid tanpa temuan (0 high, 0 medium, 0 low). Ketiga tes migrasi di `0b552732e` memverifikasi keenam FK bernama dengan `pg_constraint.confdeltype = 'r'`, menerima hanya SQLSTATE `23001` atau `23503` secara eksak, mengisolasi peran warehouse tunggal sebelum tautan resiprokal, dan menjaga seluruh asersi lain tidak berubah. Perubahan `docs/prd/README.md` (`implemented` / `-`), penutupan laporan QA (`Result: PASS`, sign-off pemilik `kujangga` 2026-11-30), baris ledger rencana, dan seluruh log terintegrasi pada PostgreSQL 16.15 konsisten tanpa menyentuh kode produk, kontrak `@erp/shared`, atau dokumentasi modul.

Findings:
None (0 high, 0 medium, 0 low).

Coverage:
- Verifikasi git dan POLICY.md item 3:
  - `git rev-parse HEAD` = `e3cd1d5cb039a8e4c8cbf8169060473bc981a253`; `git merge-base 248b98294 HEAD` = `248b982946a99e6212ee40eee97a46919e408150` (`origin/main`); `git status --short` kosong.
  - Empat commit delta `ab75616d3..e3cd1d5cb`: `cfcdafdb1` (catatan QA r2 + ledger), `180ae2a3c` (penerimaan black box pemilik + investigasi Q1), `0b552732e` (perbaikan 3 berkas tes migrasi, verbatim patch-id `1a142511765b60eff1a2f2c418aa6faa5748db24`), `e3cd1d5cb` (penutupan QA + PRD `implemented`/`-` + ledger).
  - Verbatim `git patch-id --verbatim` atas diff `248b98294...ab75616d3` vs `248b98294...e3cd1d5cb` di luar `docs/reviews/`, `docs/qa/`, `docs/plans/2026-11-30-forecast-model-switch-margin.md`, `docs/prd/README.md`, dan 3 berkas tes migrasi identik (`b425ec5a615221ed24cc866c46e4f41b64c262b8`): nol perubahan pada kode produksi `apps/api/src/` (non-test), `apps/web/`, `packages/shared/`, `apps/api/prisma/`, atau `docs/modules/`.
  - `docs/plans/2026-11-30-forecast-model-switch-margin.md`: seluruh isi di atas `## Ledger` identik antara `ab75616d3` dan `e3cd1d5cb`; perubahan hanya menambah 7 baris tabel `## Ledger` (`:251-257`). Kelima posisi (`SA`, `ARC`, `FE`, `BE`, `QA`) memiliki baris `self-review <code>` pada commit bernama (`:200,205,225-226,236-237,248`).
  - `docs/prd/README.md:93`: berubah dari `qa | QA` menjadi `implemented | -`, sesuai aturan mode solo `branch-finish` §3 (`docs/prd/README.md:30,34-35`, `docs/team.md:7` `Mode: solo`). Karena `0b552732e` dan edit PRD di `e3cd1d5cb` berada di luar jalur pengecualian `POLICY.md` item 3 terhadap `ab75616d3`, persetujuan putaran ini mengikat langsung ke `e3cd1d5cb039a8e4c8cbf8169060473bc981a253` (catatan review ini dan baris ledger tambahannya tetap sah di bawah `POLICY.md` item 3 setelah commit).
- Audit 3 berkas tes migrasi (`0b552732e`, checklist `backend-code-review` T04/T05/T06/G01/D04):
  - `apps/api/src/test/migration/forecast-discontinue.test.ts:273-289`: memeriksa katalog `pg_constraint` (`conrelid = 'public.discontinue_anchors'::regclass`, `contype = 'f'`, `confdeltype = 'r'`) dan penolakan `DELETE` dengan `/^(23001|23503)$/` + nama constraint eksak untuk kedua FK (`discontinue_anchors_fg_id_fkey` → `20261111080000_forecast_discontinue/migration.sql:77`; `discontinue_anchors_anchor_rm_id_fkey` → `:80`), dengan `SAVEPOINT restricted` / `ROLLBACK TO SAVEPOINT restricted` di dalam `inRolledBackTransaction`. Seluruh asersi lain (`23505`, `23514`, backfill, partial uniques, batch idempotency) tidak berubah.
  - `apps/api/src/test/migration/rm-planning-notes.test.ts:26,48-57,90-99`: menyempitkan `Refusal` ke `"23505" | "23514"`; helper `expectRmDeleteRestricted` memeriksa katalog `pg_constraint` (`conrelid = $1::regclass`, `confrelid = 'public.raw_materials'::regclass`, `contype = 'f'`, `confdeltype = 'r'`) dan penolakan `DELETE` dengan `/^(23001|23503)$/` + nama constraint eksak untuk kedua FK (`rm_planning_notes_rm_id_fkey` → `20261111160000_rm_planning_notes/migration.sql:42`; `rm_planning_note_revisions_rm_id_fkey` → `:45`), masing-masing dalam `inRolledBackTransaction` terpisah. Seluruh asersi lain (`23505`, `23514`, indeks riwayat, urutan `seq`) tidak berubah.
  - `apps/api/src/test/migration/warehouse-transfer-scope-supply.migration.test.ts:149-150,173-182,195-208`: memeriksa katalog kedua FK pada `public.warehouse_supplies` dengan `ORDER BY c.conname` (`warehouse_supplies_supplier_warehouse_id_fkey` → `20261122150500_warehouse_supplies_resolution_fk/migration.sql:23`; `warehouse_supplies_warehouse_id_fkey` → `:20`, keduanya `confdeltype = 'r'`, target `warehouses`). Mengisolasi tautan tunggal `(b, a)` terlebih dahulu (`DELETE a` → `supplierFk`; `DELETE b` → `receivingFk`, keduanya `/^(23001|23503)$/`), kemudian menambahkan tautan resiprokal `(a, b)` dan memverifikasi `DELETE` atas `a` dan `b` ditolak dengan `/^(23001|23503)$/` serta constraint anggota `[receivingFk, supplierFk]`. Asersi duplikat `23505`, self-pair `23514`, composite FK INSERT `23503` (`:267`), rename slug, dan indeks trigram tetap tidak berubah.
  - Kepatuhan tes: memakai PostgreSQL uji nyata dalam transaksi rollback (T04), tidak ada `.skip`/`.only`/`.todo` baru maupun pelonggaran asersi (T05; pola setara `purchase-approval-policy.test.ts:68-82`), query berparameter `$1`/`$2` tanpa `any` (G01, D04).
- Konsistensi laporan QA, sign-off, dan log lokal (`.design-board/qa/forecast-model-switch-margin/integrated/`):
  - `docs/qa/2026-11-30-forecast-model-switch-margin.md`: 34 kasus BB (`BB1–BB34`, mencakup `AC1–AC29` dan `AB1–AB5`) seluruhnya PASS; 13 baris WB (`WB1–WB13`, mencakup `BR1–BR13`) seluruhnya PASS; `Result: PASS · Sign-off: kujangga, 2026-11-30`; penerimaan black box pemilik (`"Black box OK: ya."`) dan persetujuan penutupan QA lokal (berhenti sebelum push) tercatat eksplisit; `Q1` ditutup pada `0b552732e`; `Q2–Q5` tetap tercatat sebagai tindak lanjut low; rujukan baris base `248b98294` dan `.github/workflows/sop-gate.yml#L301` terverifikasi cocok.
  - `branch.log`: `feature/forecast-model-switch-margin` pada `0b552732e35d93f6964e8e3dfbb3b3c1c26b628f`.
  - `server.log` + `deploy.log`: `PostgreSQL 16.15 (Debian 16.15-1.pgdg13+2)`, `version_num 160015`, DB `purchase_hardening_test`, user `purchase_test`, `127.0.0.1:55439`, `initial_public_tables = 0`, `Migration guard accepted the dedicated CI target.`, `157` migrasi diterapkan.
  - `focused.log`: `27 pass, 0 fail, 117 expect() calls` di 3 berkas.
  - `test-migration.log` + `test-migration.exit`: exit `0`, `443 pass, 3 skip, 0 fail, 1211 expect() calls` di 51 berkas (3 skip terverifikasi sudah ada sebelumnya di `purchase-index-plans.test.ts:300,323,357`).
  - `api-gate.log`: `check:conventions` (`0 error, 0 warn`), `check:arch` (`74 pass, 0 fail, 118 expect() calls` di 11 berkas), `tsc --noEmit` bersih.
  - Log closeout lain (`pin.log`, `closeout-parity.log`, `closeout-security.log`, `closeout-workflow.log`, `closeout-plan.log`, `closeout-golden.log`, `postman.log`, `closeout-commits.log`, `lessons.log`, `main-fetch.log`, `reused-evidence.log`) cocok dengan 64 commit dan 84 berkas berubah pada `248b98294..e3cd1d5cb`.

### Coverage (owasp.md)
- Idempotency: n/a pada delta `ab75616d3..e3cd1d5cb` (tidak ada perubahan kode aplikasi/endpoint/mutasi; cakupan fitur utama telah disetujui pada CODE/QA sebelumnya dan `discontinue_work_order_batches` idempotency test di `forecast-discontinue.test.ts:294-309` tidak berubah).
- Race conditions: n/a pada delta `ab75616d3..e3cd1d5cb` (tidak ada perubahan jalur konkurensi/lock; AB5 sudah terverifikasi sebelumnya).
- N+1: n/a pada delta `ab75616d3..e3cd1d5cb` (hanya 3 tes migrasi dan dokumen; tidak ada query layanan aplikasi yang diubah).
- A01 Access control / API1 / API5 / API7: n/a pada delta (tidak ada route, permission key, atau outbound fetch baru; tenant isolation n/a sesuai S09).
- A02 Misconfiguration / API8: not found — dicek bahwa tidak ada perubahan konfigurasi server, CORS, `secureHeaders`, atau file `.env*` (`env-after.log` OK).
- A03 Supply chain: n/a pada delta (tidak ada perubahan `package.json` atau `bun.lock`; `pin.log` mengonfirmasi Bun 1.4.5).
- A04 Cryptography: n/a pada delta (tidak ada perubahan auth/token/password/secret).
- A05 Injection: not found — dicek seluruh query baru pada 3 berkas tes migrasi menggunakan parameter terikat `$1`/`$2` (`pg` `Client.query`) tanpa interpolasi input luar atau `$queryRawUnsafe`.
- A06 Insecure design / API6: not found — dicek bahwa penyesuaian tes migrasi tetap menegakkan `confdeltype = 'r'` di katalog `pg_constraint` dan nama FK eksak sehingga penghapusan yang seharusnya ditolak tidak dapat lolos diam-diam.
- A07 Authentication / API2: n/a pada delta (tidak menyentuh auth/session/token).
- A08 Data integrity: not found — dicek integritas keenam constraint `ON DELETE RESTRICT` terhadap berkas `migration.sql` masing-masing serta konsistensi catatan audit/ledger/QA/PRD dan `closeout-security.log` PASS.
- A09 Logging and alerting: n/a pada delta (tidak menyentuh logging aplikasi atau metadata sensitif).
- A10 Exceptional conditions: not found — dicek penanganan kegagalan SQL pada 3 berkas tes memakai `SAVEPOINT`/`ROLLBACK TO SAVEPOINT` atau transaksi rollback terisolasi dan memeriksa `code` + `constraint` eksak.
- API3 Object properties: n/a pada delta (tidak ada perubahan schema `@erp/shared` atau DTO).
- API4 Resource consumption: n/a pada delta (tidak ada perubahan batas query/body/rate limit).
- API9 Inventory: not found — dicek tidak ada route baru dan `postman.log` lulus validasi (`✓ JSON valid`).
- API10 Third-party APIs: n/a pada delta (tidak ada integrasi pihak ketiga yang disentuh).

Limitations:
- Tinjauan bersifat read-only pada delta pasca-persetujuan `ab75616d3..e3cd1d5cb039a8e4c8cbf8169060473bc981a253`; tidak menjalankan ulang tes, gate, migrasi, atau pratinjau.
- Bukti penuh API (8.518/8.518), shared (2.115/2.115), web logic (4.123/4.123), web UI (3.108/3.108), build, serta 34 BB / 13 WB mengandalkan bukti terverifikasi sebelumnya pada `ab75616d3` (sah digunakan ulang karena nol berkas kode produksi, `@erp/shared`, `apps/web`, atau dependensi berubah setelah `ab75616d3`) ditambah log eksekusi terintegrasi lokal pada `0b552732e`/`e3cd1d5cb`.
- Belum ada push ke remote dan belum ada eksekusi GitHub Actions CI (`ci-ok` belum berjalan; wajib hijau sebelum merge ke `main` sesuai `POLICY.md` item 2).
- Commit sumber patch baseline `788d96b9c` yang disebut dalam laporan QA berada di luar graf commit worktree ini sehingga kesamaan patch-id diverifikasi pada `0b552732e` (`1a142511765b60eff1a2f2c418aa6faa5748db24`) dan `reused-evidence.log`, bukan dengan inspeksi worktree lain.
- `bun run team:whoami` tidak menyelesaikan fetch SSH karena meminta passphrase kunci SSH; kecocokan `origin/main` = `248b98294` diverifikasi dari ref lokal dan `main-fetch.log`, serta `docs/team.md` berstatus `Mode: solo`.

## Disposition

Accepted. The reviewer approved the integrated tests, QA sign-off and PRD status at `e3cd1d5cb`. No review findings remain.

QA directly compared the three-file diff with source commit `788d96b9c`. Both commits produced verbatim patch ID `1a142511765b60eff1a2f2c418aa6faa5748db24`.
