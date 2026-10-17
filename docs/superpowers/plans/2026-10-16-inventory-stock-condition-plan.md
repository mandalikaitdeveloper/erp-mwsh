# Kondisi Stok dan Reject FG Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development atau superpowers:executing-plans untuk menjalankan task bertahap. Langkah memakai checkbox. Executor dipilih setelah execution mode.

**Goal:** Memisahkan kondisi stok RM/FG dan mencatat reject FG tanpa proses QC.

**Architecture:** Saldo tetap per lokasi fisik, ditambah kondisi. Helper posting digunakan bersama oleh reject FG dan QC, dengan consumer stok diperbarui sebelum aktivasi.

**Tech Stack:** Bun 1.3.14, Hono, Prisma/PostgreSQL, Redis, @erp/shared Zod, TanStack Start/Query, React, shadcn.

## Execution Context

- Plan approval: disetujui pengguna pada 16 Oktober 2026 (review plan r4 APPROVED pada efeac73d). Amendment A1 disetujui pengguna; review r6 APPROVED pada 53609709.
- Execution mode: `1`
- Executor: `orchestrated-pipeline`
- Transport: `orca`
- BE executor: `claude:claude-opus-5-5`
- FE executor: `agy:gemini-3.8-flash-high`
- Reviewer: `codex:gpt-6.1-sol`
- Review cap: 5
- Worktree: BE dan coordinator memakai worktree ini. Track FE memakai worktree Orca terpisah yang dibuat dari commit S02B (lihat Amendment A1).
- AGY permission decision (pengguna, 16 Oktober 2026): `--dangerously-skip-permissions` disetujui per launch untuk feature ini. Flag hanya berlaku pada baris `cli`; worker TUI Orca tidak menerima flag CLI. Jika smoke test Orca AGY gagal menulis, pipeline berhenti sebelum P1.
- Base dan target PR: main, kecuali pengguna memberi instruksi eksplisit lain.
- Branch desain saat ini: feature/qc-incoming-po.
- Baseline implementasi yang diperiksa: dbf0dae1d56324fa22741b115d6a008833844747.
- Approval spec: pengguna menyatakan approve, 16 Oktober 2026 pukul 11:23 WIB.
- Approval revisi spec: pengguna menyatakan approve pada snapshot fe743a4e (review spec r3 APPROVED); dicatat pada f115573e.
- Status plan: disetujui; implementasi mengikuti orchestrated-pipeline setelah readiness check.
- Tracking GitHub: milestone #3 Inventory Stock Condition; issue #118 (gate review), #119 (S00–S02), #120 (S03–S06), #121 (S07–S08), #122 (S09–S10).
- Scope PR: plan ini menjadi PR tersendiri ke main. Plan QC dimulai setelah PR ini merge.
- Runtime pemeriksaan aplikasi sesi perencanaan: Bun tidak tersedia; tidak ada test aplikasi yang diklaim lulus.

## Status jeda (16 Oktober 2026, 18:10 WIB) — dilanjutkan dan selesai 17 Oktober 2026 (lihat ledger)

Pipeline dijeda atas permintaan pengguna karena reviewer Codex mencapai batas pemakaian. Lanjutan:
1. Jalankan code-fe r3 (Codex) atas 248fab61..d8bd89f3 di worktree QC-Incoming-FE; ronde 3 dari cap 5.
2. Sesudah APPROVED: merge feature/qc-incoming-po-fe ke feature/qc-incoming-po (worktree ini), gate root.
3. Dispatch S09 (dokumentasi API aktual, Postman, UIT, verifikasi browser) dan S10 (cutover, gate akhir) ke worker.
4. Review whole-branch (Codex) sampai APPROVED, lalu verification-before-completion, push, dan PR ke main.
Branch feature/qc-incoming-po dan feature/qc-incoming-po-fe belum di-push.

## Amendment A1 — commit kontrak dengan compile bridge dan worktree FE

Alasan (bukti P1, dispatch ctx_5449fde19ed1, .superpowers/pipeline/reports/p1-report.md):
- Hook pre-commit menjalankan turbo check dengan filter ...[HEAD]. Rantai ini memasukkan @erp/web#check, dan dependsOn ^build menjalankan @erp/api#build (tsc penuh).
- apps/web bergantung pada @erp/api (apps/web/package.json, src/lib/api-client.ts). Setiap commit api, shared, atau web memerlukan apps/api dan apps/web compile.
- Kontrak S01/S02 bersifat breaking. Tanpa bridge, commit S01/S02 gagal pada 15 error source api; typecheck penuh menunjukkan 69 error api dan 8 error web.
- Keputusan pengguna (16 Oktober 2026): commit kontrak memakai compile bridge yang mempertahankan perilaku; track FE memakai worktree terpisah. Hook tetap aktif; --no-verify tidak diizinkan.

Perubahan alur:
- P1 = S00, S01, S02, dan S02B. S01, S02, dan S02B boleh menjadi satu commit kontrak bila hook menolak commit terpisah. Contract SHA = commit terakhir S02B.
- Sesudah S02B, coordinator membuat worktree Orca baru untuk track FE dari contract SHA (branch lokal feature/qc-incoming-po-fe). Track BE tetap di worktree ini.
- Integrasi P4: coordinator menggabungkan branch FE ke feature/qc-incoming-po sesudah kedua track settled, lalu menjalankan gate root dan review seluruh branch.
- Setiap bridge diganti oleh task pemiliknya (S04, S05, S07, S08). Review track memeriksa bahwa tidak ada bridge yang tersisa.

Hasil A1 (16 Oktober 2026):
- Contract SHA: cdbb4d5a (S01 + S02 + S02B dalam satu commit melalui hook normal). Commit docs 75d528a7 mencatat SHA pada verification report.
- Perluasan ownership S02B yang disetujui coordinator, semuanya hanya bentuk kontrak atau perilaku yang dilarang spec: apps/api/src/test/warehouse/warehouse.schema.test.ts, apps/web/src/test/warehouse/warehouse.schema.test.ts, apps/api/src/test/forecast/recipe/materials.service.test.ts (fixture qty -2 menjadi 0; pengganti S04), serta bridge idempotency_key pada kedua adjust-dialog.tsx RM/FG (pengganti S07 Langkah 6 dan S08 Langkah 5b).
- Klarifikasi import (keputusan pengguna setelah code-be r1 F1): import opname hanya menetapkan saldo bulan target; snapshot bulan sesudahnya tidak dipropagasi (perilaku baseline). Spec §7.1 diperbarui.
- Perluasan ownership selama P2 (keputusan coordinator): S04 apps/api/src/test/forecast/rm/rm-forecast.read.shared.test.ts (jumlah query 4 menjadi 5, konstan per halaman); S08 lanjutan apps/web/src/features/rbac/permission/permission-scopes.ts (klasifikasi key permission baru, temuan C1); S06R lanjutan migration index 20261016050000_stock_condition_indexes (SEC-BE-08/09).
- Kegagalan lingkungan pada slot, bukan regresi: forecast-growth.seed.test.ts (issue #113) dan charge-category.seed.test.ts (DB slot belum di-seed). Coordinator menanganinya sebelum P4.

## Test slots

| Owner | PostgreSQL | Redis db | Command scope | Handle / PID | Released |
|---|---|---|---|---|---|
| BE executor (claude, Orca) | flamboyan_stock_test (localhost) | 4 | apps/api tests, migration test, Prisma CLI dengan DATABASE_URL eksplisit | dicatat saat launch | |
| Coordinator (P4) | flamboyan_stock_test, sesudah track BE settled | 4 | root gate dan apps/api suite | | |

- Target disiapkan coordinator pada 16 Oktober 2026: database dibuat, semua migration baseline diterapkan (terakhir 20261015110000), apps/api/.env.test worktree menunjuk target ini.
- Checkout lain memakai flamboyan_test/Redis 2 dan flamboyan_rbac_test/Redis 3; jangan memakai pasangan tersebut.
- Script test:setup meng-hardcode flamboyan_test. Jangan memakainya; jalankan Prisma CLI dengan DATABASE_URL eksplisit yang sudah divalidasi.
- FE executor tidak memakai PostgreSQL/Redis.

## Pipeline ledger

| Stage | Agent | Transport | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| Readiness | claude:claude-opus-5-5 | orca | 28ceb70a → 28ceb70a | worker-start smoke (create/delete file, bun --version, git status) | succeeded | dispatch ctx_e02451f90443 |
| Readiness | agy:gemini-3.8-flash-high | orca (agent antigravity) | 28ceb70a → 28ceb70a | worker-start smoke (sama) | succeeded; transcript menunjukkan file diedit tanpa penolakan izin | dispatch ctx_527644c9f743 |
| Spec review | codex:gpt-6.1-sol | cli read-only | f00cf4c2 → fe743a4e | 3 ronde per spec | APPROVED r3 | docs/superpowers/reviews/2026-10-16-stock-condition-spec-review-r1..r3.md |
| Plan review | codex:gpt-6.1-sol | cli read-only | c8f18110 → efeac73d | 4 ronde | APPROVED r4 | docs/superpowers/reviews/2026-10-16-stock-condition-plan-review-r1..r4.md |
| P1 (S00–S02) | claude:claude-opus-5-5 | orca | 75f14462 → 9bd53c2a (S00); S01/S02 belum di-commit | worker-start, opsi A untuk dua test migrasi Purchase, opsi C untuk hook | failed: commit kontrak ditolak hook dependents typecheck | .superpowers/pipeline/reports/p1-report.md; dispatch ctx_5449fde19ed1 |
| Plan review A1 | codex:gpt-6.1-sol | cli read-only | 2076219f → 53609709 | r5 (cap) REVISE, r6 ekstra atas persetujuan pengguna | APPROVED r6 | docs/superpowers/reviews/2026-10-16-stock-condition-plan-review-r5.md, -r6.md |
| P1b (S02B + kontrak) | claude:claude-opus-5-5 | orca (terminal sama) | fb4151ac → cdbb4d5a (kontrak S01+S02+S02B), 75d528a7 (docs) | worker-start --terminal; tiga perluasan ownership disetujui coordinator (lihat di bawah) | succeeded | .superpowers/pipeline/reports/p1b-report.md; docs/superpowers/reviews/2026-10-16-stock-condition-bridge-ledger.md; dispatch ctx_47efbd8561a6 |
| Verifikasi kontrak | coordinator | lokal | 75d528a7 | api typecheck; web typecheck; check-parity --strict; shared bun test; api bun test inventory/outlet stock/receipt/warehouse; migration tanpa 2 file guard; web vitest inventory/warehouse | 0; 0; 0 error; 778/778; 1031/1031; 41/41; 450/450 | sesi coordinator 16 Oktober 2026 |
| P2 BE unit 1 (S03–S06 + S06R L1) | claude:claude-opus-5-5 | orca | 248fab61 → 75d6cd0f, 89710d92, 10694f35, a38ce4fa, 950560d3 | worker-start; bridge baris 1–52 diganti | checkpoint: 9 temuan low (SEC-BE-01..09) | .superpowers/pipeline/reports/p2-be-report.md; dispatch ctx_aced41120e46 |
| P2 FE unit 1 (S07–S08 + S08R L1) | agy:gemini-3.8-flash-high | orca, worktree QC-Incoming-FE | 248fab61 → 1f947ae7, f95fd4ca, 1b3775c4 (branch feature/qc-incoming-po-fe) | worker-start; bridge baris 53–56 diganti | checkpoint: 2 low + 2 informational; verifikasi coordinator: apps/web gate exit 1 (permission-scopes.test.ts, temuan C1) | QC-Incoming-FE/.superpowers/pipeline/reports/p2-fe-report.md; dispatch ctx_43b888decaa2 |
| Disposisi security | coordinator | — | 950560d3 / 1b3775c4 | receiving-code-review | BE: 01,02,03,05,07,08,09 diterima; 04,06 risiko diterima. FE: F1 diterima, F2 diterima dengan koreksi 50 MiB, F3 diterima diperluas, F4 ditolak, C1 wajib | evidence file per track |
| P2 continuation BE | claude:claude-opus-5-5 | orca | c948b6e9 → 87487ac1..68b825ad | fix SEC-BE-01/02/03/05/07/08/09, final gate, backend-code-review | succeeded; verifikasi coordinator: api gate 0, web typecheck 0, check:security PASS, regresi 2555/3 fail (#113 x2, #137 flaky) | p2-be-cont-report.md; dispatch ctx_40f96201bce6 |
| P2 continuation FE | agy:gemini-3.8-flash-high | orca, worktree FE | 1b3775c4 → b8df470d | fix F1–F3, C1, final gate, frontend-code-review | succeeded; verifikasi coordinator: web gate 0 (1356/1356) | p2-fe-cont-report.md; dispatch ctx_bbeae823cbe9 |
| code-be r1–r4 | codex:gpt-6.1-sol | cli read-only | 68b825ad → b1082d17 → ffaf74fd → 317181ec | 4 ronde; fix oleh claude (138b9852, b1082d17, ffaf74fd) | APPROVED r4 pada 317181ec; r1 F1 dan r3 F1 ditolak dengan bukti/keputusan pengguna | docs/superpowers/reviews/2026-10-16-stock-condition-code-be-review-r1..r4.md |
| code-fe r1–r2 | codex:gpt-6.1-sol | cli read-only, worktree FE | b8df470d → 3a6925e7 → d8bd89f3 | 2 ronde REVISE; fix oleh agy (3a6925e7, d8bd89f3); verifikasi coordinator d8bd89f3: web gate 0 (1365/1365), test:ui 1050/1050, check:security PASS | r3 BELUM: Codex mencapai batas pemakaian (18:08 WIB); bukan approval | docs/superpowers/reviews/2026-10-16-stock-condition-code-fe-review-r1..r2.md |
| Test migrasi Purchase yang dijaga guard | coordinator | lokal flamboyan_test (0 sesi lain, schema sendiri) | 317181ec | bun test purchase-index-plans + purchase-database-contract | 65 pass / 2 fail pre-existing (#139) | issue #131 |
| code-fe r3–r6 | codex:gpt-6.1-sol | cli read-only, worktree FE | d8bd89f3 → 159eabb5 → 7caee011 → 6095f39c | r3–r5 fix oleh agy; r5 fix oleh claude-haiku-4-5 (keputusan pengguna); r6 ronde ekstra | loop ditutup: kode produksi bersih, F19 (test) diperbaiki di integrasi | code-fe-review-r3..r6.md |
| Merge FE | coordinator | lokal | 54a989a0 + 6095f39c → 632fb21d | git merge --no-ff | tanpa konflik; root gate exit 0 | commit 632fb21d |
| S09 dokumentasi | claude:claude-opus-5-5 | orca | 56bfcb7e → a25fada0 | docs API, Postman, UIT doc, DATABASE.md | 62 request live, 0 mismatch safeParse | s09-report.md |
| Integrasi A–E | claude:claude-opus-5-5 | orca | 632fb21d → 2d9242d3 | F19, whitespace, docs lama, perbaikan FE kecil, UIT browser, S10, fix review branch r1/r2 | UIT 30 Pass / 0 Fail / 0 Not run; gate S10 lulus kecuali #113 dan 2 file guard Purchase (#139) | int-a..int-e-report.md |
| code-branch r1–r3 | codex:gpt-6.1-sol | cli read-only | 0f75b547 → 77e3cf08 → 2d9242d3 | 3 ronde | APPROVED r3 pada 2d9242d3 | code-branch-review-r1..r3.md |

## Sumber wajib

- [Approval spec](../reviews/2026-10-16-qc-stock-design-approval.md).
- [Kontrak target](../contracts/2026-10-16-qc-stock-contract.md).
- [Workflow](../../ai-development-flow.md).
- [Testing policy](../../conventions/testing-policy.md).
- [Backend SOP](../../conventions/sop-design-rules.md).
- [Frontend SOP](../../conventions/frontend-sop-design-rules.md).
- [Design system](../../DESIGN.md).

## Global Constraints

- Jangan memilih mode atau executor dari persetujuan spec.
- Gunakan worktree/checkout terisolasi yang aktif pada feature branch sebelum menulis kode.
- Pertahankan hook, Conventional Commits, PR ke main, dan gate CI.
- Prisma schema, registry permission, setup test, sidebar, Postman, dan DATABASE.md memiliki satu pemilik perubahan; serialkan edit lintas plan pada file tersebut.
- Database prerequisite selesai dahulu; shared contract diuji dan di-commit sebelum consumer fork.
- Frontend dapat berjalan setelah shared handoff; tidak menunggu backend hidup.
- Semua shared schema hanya di @erp/shared; empat pasangan base sesuai CRUD; tanpa derived DTO export.
- Terapkan R001–R009, D1, L1–L3, N1/N2, B1, S1, C1/C2 sesuai SOP.
- Terapkan F001–F007, FS1, FL1–FL3, FN1; F003 tetap advisory.
- Strict JSON, zDate/zQueryNumber/zQueryBool; tanpa z.coerce, any, atau forced cast pada feature.
- Hanya service mengimpor config/prisma; helper menerima Prisma.TransactionClient.
- Gunakan transaksi, lock terurut, guard saldo, idempotency, dan audit pada setiap posting.
- Semua mutation handler memakai activity logger dan sendSuccess; route memiliki validator serta permission.
- Backend tetap otoritatif; route guard, Can, dan sidebar bukan pengganti service guard.
- RED/GREEN untuk backend/shared/FE logic; presentasi memakai visual/browser verification yang relevan.
- Security review dan code review mengikuti checkpoint execution mode repository.
- Satu runner memiliki satu pasangan database/Redis; jangan menjalankan reset/flush bersamaan.
- Verifikasi DATABASE_URL dan Redis test sebelum runner; jangan cetak credential.
- Prisma CLI menerima target test yang telah divalidasi secara eksplisit.
- Referensi conventions/reference-features.md dan conventions/gotchas.md tidak ditemukan pada baseline.
- Gunakan neighbor aktual yang disebut task; jangan mengarang isi kedua file yang tidak tersedia.
- Nama migration dicadangkan pada plan; periksa urutan terhadap migration terbaru sebelum diterapkan.
- Dokumen per-scope final berasal dari schema dan kode aktual; jangan mengarang kutipan Zod sebelum source tersedia.

## Scope dan file map

Spec: [kondisi stok](../specs/2026-10-16-inventory-stock-condition-design.md).

| Unit | Lokasi |
| --- | --- |
| Model dan migration | apps/api/prisma/schema.prisma dan migration S01 |
| Shared kondisi dan DTO | packages/shared/src/inventory/stock-condition/; inventory/fg/stock/reject/ |
| Primitive posting | apps/api/src/lib/stock-ledger.ts |
| Primitive file | apps/api/src/lib/document-file.ts dan lib/s3.ts yang sudah ada |
| Stock read/write | modules/application/inventory/{rm,fg}/stock/ dan outlet/stock/ |
| Reject FG | modules/application/inventory/fg/stock/reject/ |
| Dokumen kondisi read-only | modules/application/inventory/stock-condition/ |
| UI | features/inventory/{rm,fg}/stock/, inventory/fg/stock/reject/, outlet/stock/ |
| Test | packages/shared/src/, apps/api/src/test/, apps/web/src/test/ sesuai unit |

Kurung kurawal pada peta hanya orientasi. Task di bawah mencantumkan file konkret.

## Dependency dan handoff

Urutan prerequisite: S00 → S01 → S02.
Setelah shared commit S02: jalur backend S03 → S04/S05 → S06 dan jalur frontend S07 → S08 dapat dikerjakan terpisah.
S04 dan S05 mengubah service stok yang sama; serialkan perubahan pada file tersebut.
Track BE (S03–S06) ditutup oleh S06R; track FE (S07–S08) ditutup oleh S08R. Keduanya berjalan sebelum S09.
S09 mengintegrasikan kedua jalur dan menjalankan review seluruh branch. S10 menutup gate dan rencana cutover.

QC Q00 hanya dapat lulus setelah S01–S05 terverifikasi dan commit fondasi tersedia.
QC tidak perlu menunggu UI reject FG, tetapi consumer stok harus aman.
Plan ini tetap menghasilkan stok kondisi dan reject FG yang dapat diverifikasi sendiri.

Catat handoff: base SHA, migration SHA, shared-contract SHA, ledger/adapters SHA, command, hasil, dan pemilik runner.
Consumer tidak boleh dimulai jika shared-contract SHA belum tercatat dengan bukti lulus.

## Task pelaksanaan

### TASK S00: Preflight, baseline, dan inventarisasi stok

**REQUIRED SKILL:** `using-git-worktrees`, `feature-context-load`, `backend-testing`

**Dependensi:** Plan disetujui, mode dan executor tercatat.

**Files:**
- Read: apps/api/prisma/schema.prisma.
- Read: package.json.
- Read: apps/api/package.json.
- Read: packages/shared/package.json.
- Read: apps/web/package.json.
- Read: apps/api/src/modules/application/inventory/rm/stock/stock.service.ts.
- Read: apps/api/src/modules/application/inventory/fg/stock/stock.service.ts.
- Create: docs/superpowers/reviews/2026-10-16-stock-condition-verification.md.

- [ ] **Langkah 1:** Verifikasi checkout/branch, git status, runtime Bun 1.3.14, serta base main. Simpan perubahan pengguna tanpa overwrite.

- [ ] **Langkah 2:** Jalankan rg -n 'rm_stocks|fg_stocks|rMStock|fGStock|rm_stock_period_unique|fg_stock_period_unique' apps/api packages/shared apps/web. Catat setiap reader/writer, target kondisi, dan pemilik task pada verification report.

- [ ] **Langkah 3:** Verifikasi DB/Redis test terisolasi dan backup yang dibutuhkan. Baca saldo historis tanpa menulis; catat apakah saldo mencakup HOLD/REJECT.

- [ ] **Langkah 4:** Jalankan baseline terarah stok RM/FG, stock outlet, dan shared schema. Investigasi kegagalan sebelum implementasi.

- [ ] **Langkah 5:** Pastikan migration terakhir tidak melampaui nama S01 yang dicadangkan. Jika berubah, revisi dependency migration pada plan sebelum menjalankan SQL.

**Verification:**
- Cwd root: bun run check:bun → runtime memenuhi packageManager.
- Cwd apps/api: bun test --serial src/test/inventory/rm/stock/stock.service.test.ts src/test/inventory/fg/stock/stock.service.test.ts src/test/outlet/stock/stock.service.test.ts → baseline lulus.
- Cwd packages/shared: bun test src/outlet/stock/stock.schema.test.ts src/purchase/receipt/receipt.schema.test.ts → baseline lulus. Test schema stok RM/FG belum ada dan dibuat S02.

**Checkpoint:** Commit hanya report baseline setelah evidence lengkap; jangan menyatakan baseline lulus jika service test tidak dapat dijangkau.

### TASK S01: Database kondisi dan dokumen stok

**REQUIRED SKILL:** `backend-database`, `backend-type-safety`, `backend-testing`

**Dependensi:** S00 lulus; komposisi saldo untuk target migration terverifikasi.

**Files:**
- Modify: apps/api/prisma/schema.prisma.
- Create: apps/api/prisma/migrations/20261016043000_inventory_stock_condition/migration.sql.
- Modify: apps/api/src/test/setup.ts.
- Create: apps/api/src/test/migration/stock-condition.migration.test.ts.

- [ ] **Langkah 1:** Tulis fixture migration dengan RM GOOD/HOLD/REJECT target, FG GOOD/REJECT, dua lokasi, beberapa periode, dan data legacy.

- [ ] **Langkah 2:** Jalankan migration test pada DB disposable yang telah diverifikasi; amati kegagalan karena kondisi/constraint belum tersedia.

- [ ] **Langkah 3:** Tambahkan condition, unique key baru, StockConditionDocument, StockDocumentAttachment, Warehouse.stock_role STANDARD/QC_INCOMING, serta version dan referensi movement UUID sesuai kontrak. Tambahkan constraint nonnegative dan larangan FG HOLD.

- [ ] **Langkah 3b:** Tambahkan kolom nullable idempotency_scope (VarChar 64), idempotency_key (Uuid), dan request_hash (VarChar 64) pada StockMovement. Tambahkan unique (idempotency_scope, idempotency_key); movement legacy tetap null. Kolom ini menyimpan idempotency adjustment RM/FG yang tidak memiliki dokumen header. RED: dua movement dengan scope/key sama ditolak database.

- [ ] **Langkah 4:** Backfill kondisi sesuai hasil verifikasi saldo; pertahankan qty, qty_before, movement legacy, dan referensinya. Tambahkan index pada filter/FK/urutan list. Perbarui resetDatabase sesuai urutan FK.

- [ ] **Langkah 5:** Jalankan migrate deploy pada DB test terisolasi dan generate Prisma. Bandingkan total per barang/lokasi/periode sebelum/sesudah; uji migration rollback/recovery melalui backup pada target disposable.

**Verification:**
- Cwd apps/api: bun run test:migration → migration baru dan suite terkait lulus.
- Cwd apps/api, DATABASE_URL test tervalidasi: bunx prisma validate dan bunx prisma generate → schema/client valid.
- ST-01 dan ST-11: FG HOLD ditolak database; total historis tidak berubah.

**Checkpoint:** Commit: feat(inventory): add stock conditions and posting documents. Rekam migration SHA dan bukti rekonsiliasi.

### TASK S02: Shared contract, kondisi, dan permission registry

**REQUIRED SKILL:** `backend-schema-dto`, `frontend-schema-dto`, `backend-type-safety`, `rbac-permissions`, `backend-testing`

**Dependensi:** S01 selesai dan client Prisma terverifikasi.

**Files:**
- Modify: packages/shared/src/enums.ts.
- Modify: packages/shared/src/rbac/permissions.ts.
- Modify: packages/shared/src/warehouse/warehouse.schema.ts.
- Create: packages/shared/src/warehouse/warehouse.stock-role.schema.test.ts.
- Create: packages/shared/src/inventory/stock-condition/stock-condition.schema.ts.
- Create: packages/shared/src/inventory/stock-condition/stock-condition.schema.test.ts.
- Create: packages/shared/src/inventory/fg/stock/reject/reject.schema.ts.
- Create: packages/shared/src/inventory/fg/stock/reject/reject.schema.test.ts.
- Create: packages/shared/src/inventory/document-attachment/document-attachment.schema.ts.
- Create: packages/shared/src/inventory/document-attachment/document-attachment.schema.test.ts.
- Modify: packages/shared/src/inventory/rm/stock/stock.schema.ts.
- Create: packages/shared/src/inventory/rm/stock/stock.schema.test.ts.
- Modify: packages/shared/src/inventory/fg/stock/stock.schema.ts.
- Create: packages/shared/src/inventory/fg/stock/stock.schema.test.ts.
- Modify: packages/shared/src/outlet/stock/stock.schema.ts.
- Modify: packages/shared/src/outlet/stock/stock.schema.test.ts.
- Modify: packages/shared/src/inventory/rm/stock/import/import.schema.ts.
- Create: packages/shared/src/inventory/rm/stock/import/import.schema.test.ts.
- Modify: packages/shared/src/inventory/fg/stock/import/import.schema.ts.
- Create: packages/shared/src/inventory/fg/stock/import/import.schema.test.ts.

- [ ] **Langkah 1:** Tulis RED kondisi dan kuantitas invalid. Cakup FG HOLD/pecahan, RM melebihi dua desimal, version/key, lokasi, dan response tanpa field kondisi.

- [ ] **Langkah 2:** Definisikan enum, Request/Response/Query/Param sesuai CRUD dan field kontrak. Dokumen kondisi read-only tidak mengekspor Request yang tidak digunakan.

- [ ] **Langkah 3:** Tambahkan good_qty/hold_qty/reject_qty/physical_qty/available_qty sesuai entitas pada response. Pertahankan total/qty lama sebagai fisik. Jangan menambah wrapper list baru.

- [ ] **Langkah 4:** Tambahkan stock_role pada request/response/query Warehouse. Pertahankan DTO ketat dan validasi QC_INCOMING memerlukan tipe RAW_MATERIAL. Register tiga permission stok pada kontrak. Uji key tersedia, tidak duplikat, dan tidak memberi reject melalui read outlet saja.

- [ ] **Langkah 4b:** Tambahkan idempotency_key (UUID wajib) pada RequestAdjustRMStockSchema dan RequestAdjustFGStockSchema. Adjustment tetap menargetkan kondisi GOOD yang ditentukan server; request tidak menerima stock_condition. Response adjustment menyertakan replayed boolean. RED: adjustment tanpa idempotency_key ditolak; key bukan UUID ditolak.

- [ ] **Langkah 5:** Tambahkan header CONDITION pada RM_STOCK_IMPORT_HEADERS dan FG_STOCK_IMPORT_HEADERS. Row schema RM menerima GOOD/HOLD/REJECT; row schema FG menerima GOOD/REJECT. CONDITION kosong atau tidak dikenal ditolak dengan pesan per baris. QTY tetap minimal 0; RM maksimal dua desimal, FG integer. Uji RED: CONDITION hilang, FG HOLD, QTY 0 diterima, QTY negatif ditolak.

- [ ] **Langkah 6:** Jalankan shared gate; commit kontrak. Catat SHA dan field response yang dikonsumsi BE/FE sebelum fork.

**Verification:**
- Cwd packages/shared: bun test src/inventory/stock-condition src/inventory/fg/stock/reject src/inventory/document-attachment src/inventory/rm/stock src/inventory/fg/stock src/outlet/stock src/warehouse/warehouse.stock-role.schema.test.ts → RED lalu GREEN; folder rm/stock dan fg/stock mencakup test import CONDITION.
- Cwd packages/shared: bun run gate → conventions, typecheck, dan shared tests lulus.

**Checkpoint:** Commit: feat(shared): define stock condition and reject contracts, bila hook mengizinkan; jika tidak, gabungkan dengan S02B (Amendment A1). Fork gate berada pada S02B.

### TASK S02B: Compile bridge untuk commit kontrak

**REQUIRED SKILL:** `backend-service`, `backend-import-pipeline`, `backend-type-safety`, `backend-testing`, `frontend-type-safety`, `frontend-testing`

**Dependensi:** S01 dan S02 terimplementasi dan lulus gate masing-masing. Task ini bagian dari P1 dan selesai sebelum fork BE ‖ FE.

**Files:**
- Modify: apps/api/src/modules/application/inventory/rm/stock/stock.service.ts.
- Modify: apps/api/src/modules/application/inventory/fg/stock/stock.service.ts.
- Modify: apps/api/src/modules/application/inventory/rm/stock/import/bulk/bulk.upsert.ts.
- Modify: apps/api/src/modules/application/inventory/fg/stock/import/bulk/bulk.upsert.ts.
- Modify: apps/api/src/modules/application/inventory/rm/stock/import/import.service.ts.
- Modify: apps/api/src/modules/application/inventory/fg/stock/import/import.service.ts.
- Modify: apps/api/src/modules/application/outlet/stock/stock.service.ts.
- Modify: apps/api/src/modules/application/purchase/po/receipt/receipt.service.ts.
- Modify: apps/api/src/modules/application/warehouse/warehouse.service.ts.
- Modify: apps/api/src/test/inventory/rm/stock/stock.service.test.ts.
- Modify: apps/api/src/test/inventory/fg/stock/stock.service.test.ts.
- Modify: apps/api/src/test/inventory/rm/stock/import/bulk.test.ts.
- Modify: apps/api/src/test/inventory/fg/stock/import/bulk.test.ts.
- Modify: apps/api/src/test/inventory/rm/stock/import/service.test.ts.
- Modify: apps/api/src/test/inventory/fg/stock/import/service.test.ts.
- Modify: apps/api/src/test/outlet/stock/stock.service.test.ts.
- Modify: apps/api/src/test/purchase/receipt/receipt.service.test.ts.
- Modify: apps/api/src/test/inventory/rm/stock/stock.routes.test.ts.
- Modify: apps/api/src/test/inventory/fg/stock/stock.routes.test.ts.
- Modify: apps/web/src/features/inventory/rm/stock/__tests__/components/stock-summary.test.tsx.
- Modify: apps/web/src/features/inventory/fg/stock/__tests__/components/stock-summary.test.tsx.
- Modify: apps/web/src/test/inventory/rm/stock/use.stock.test.tsx.
- Modify: apps/web/src/test/inventory/fg/stock/use.stock.test.tsx.
- Modify: apps/web/src/test/warehouse/components/detail.test.tsx.
- Modify: apps/web/src/test/warehouse/components/warehouse-card-grid.test.tsx.
- Create: docs/superpowers/reviews/2026-10-16-stock-condition-bridge-ledger.md.

Bridge hanya membuat api dan web compile serta mempertahankan perilaku baseline. Bridge tidak mengimplementasikan logika S03–S08.

- [ ] **Langkah 1:** Writer dan reader yang memakai compound unique saldo menambahkan stock_condition GOOD. Semua row baseline sudah GOOD melalui migration S01; perilaku tidak berubah.

- [ ] **Langkah 2:** Response stok RM/FG/outlet mengisi field kondisi dari saldo baseline: good_qty = qty, hold_qty = 0, reject_qty = 0, physical_qty = qty, available_qty = qty. Nilai ini benar pada commit kontrak karena belum ada writer HOLD/REJECT dan belum ada gudang QC_INCOMING. S04 mengganti mapping ini dengan pembacaan per kondisi.

- [ ] **Langkah 3:** Response adjustment mengisi replayed false. Service menerima idempotency_key dari request tanpa logika replay; S05 Langkah 2c mengimplementasikan replay.

- [ ] **Langkah 4:** Preview import RM/FG meneruskan condition dari row. Baris dengan condition selain GOOD diberi error preview "CONDITION <nilai> belum didukung" sampai S05 mengalirkan kondisi ke worker. Dengan bridge ini baris REJECT/HOLD tidak pernah diposting sebagai GOOD.

- [ ] **Langkah 5:** Warehouse service membaca dan mengembalikan stock_role dari kolom database (default STANDARD). Validasi role milik S05.

- [ ] **Langkah 6:** Perbarui fixture dan pemanggilan test yang ada hanya untuk bentuk kontrak baru: stock_condition pada where, idempotency_key UUID pada payload adjust (termasuk payload sukses di kedua stock.routes.test.ts; test replay tetap milik S05), condition pada preview row, field kondisi pada fixture response, stock_role pada fixture warehouse. Jika test baseline mengharapkan perilaku yang dilarang spec (misalnya saldo negatif yang kini ditolak CHECK qty >= 0), ubah test ke perilaku spec dan catat di bridge ledger.

- [ ] **Langkah 7:** Tulis bridge ledger: setiap file:baris bridge, nilai sementara, dan task pengganti (S04, S05, S07, atau S08).

**Verification:**
- Cwd apps/api: bun run typecheck → 0 error.
- Cwd apps/web: bun run typecheck → 0 error.
- Cwd apps/api: bun test --serial src/test/inventory src/test/outlet/stock src/test/purchase/receipt src/test/warehouse → lulus pada test slot flamboyan_stock_test.
- Cwd apps/web: bunx vitest run src/test/inventory src/test/warehouse; bun run test:ui → lulus.
- Cwd root: commit melalui hook normal (tanpa --no-verify) → pre-commit lulus.

**Checkpoint:** Commit: feat(inventory): add compile bridge for stock condition contract (atau satu commit kontrak S01+S02+S02B). Rekam contract SHA. Ini shared-contract fork gate.

### TASK S03: Primitive ledger dan file dokumen

**REQUIRED SKILL:** `backend-service`, `backend-type-safety`, `backend-testing`

**Dependensi:** S02B contract SHA tercatat.

**Files:**
- Create: apps/api/src/lib/stock-ledger.ts.
- Create: apps/api/src/lib/document-file.ts.
- Create: apps/api/src/test/inventory/stock-condition/stock-ledger.test.ts.
- Create: apps/api/src/test/inventory/document-attachment/document-file.test.ts.
- Read: apps/api/src/lib/s3.ts.
- Modify: apps/api/src/modules/application/purchase/po/term-document/term-document.utils.ts.
- Read: apps/api/src/test/purchase/po/term-document/term-document.utils.test.ts.

- [ ] **Langkah 1:** Tulis RED row pertama bersamaan dan reclass GOOD 50 menjadi 47/REJECT 3. Cakup transfer dua sisi, backdate, dan saldo negatif periode berikutnya.

- [ ] **Langkah 2:** Definisikan postStockEntries(tx, entries, context) sebagai helper bertipe yang menerima entity, lokasi, kondisi, periode, signed delta, dan posting group. Caller memiliki transaksi dan audit bisnis.

- [ ] **Langkah 3:** Implementasikan lock entity/row terurut, latest-as-of per kondisi, carry-forward, guard saldo, serta movement sebelum/sesudah. Tidak ada import config/prisma atau module service dari lib.

- [ ] **Langkah 4:** Definisikan detectDocumentFile(buffer, declaredMime) dan validasi 50 MiB/format sesuai kontrak. Pindahkan deteksi magic bytes yang sudah ada ke helper netral; term-document.utils tetap menyediakan adapter yang kompatibel tanpa mengimpor service Purchase.

- [ ] **Langkah 5:** Verifikasi rollback bila sisi kedua gagal dan toleransi presisi RM. File helper diuji sebagai fungsi murni; S3 tetap boundary eksternal.

**Verification:**
- Cwd apps/api: bun test --serial src/test/inventory/stock-condition/stock-ledger.test.ts src/test/inventory/document-attachment/document-file.test.ts src/test/purchase/po/term-document/term-document.utils.test.ts → RED lalu GREEN.
- ST-02/ST-04/ST-05/ST-06/ST-07/ST-09: tidak ada saldo negatif, kehilangan delta, atau posting parsial.
- Cwd apps/api: bun run typecheck → tipe helper dan Prisma valid.

**Checkpoint:** Commit: feat(inventory): add condition-aware stock posting primitives.

### TASK S04: Reader stok, outlet, dan forecast

**REQUIRED SKILL:** `backend-service`, `backend-type-safety`, `backend-testing`

**Dependensi:** S03 selesai; serialkan file service yang juga diubah S05.

**Files:**
- Modify: apps/api/src/modules/application/inventory/rm/stock/stock.service.ts.
- Modify: apps/api/src/modules/application/inventory/fg/stock/stock.service.ts.
- Modify: apps/api/src/modules/application/outlet/stock/stock.service.ts.
- Modify: apps/api/src/modules/application/forecast/internal/forecast.stock.shared.ts.
- Modify: apps/api/src/modules/application/forecast/rm/internal/rm-forecast.read.shared.ts.
- Modify: apps/api/src/modules/application/forecast/internal/forecast.mutation.shared.ts (pembacaan DISTINCT ON fg_stocks sekitar baris 531).
- Modify: apps/api/src/modules/application/forecast/rm/internal/rm-forecast.run.shared.ts (groupBy rMStock sekitar baris 612).
- Modify: apps/api/src/modules/application/forecast/rm/internal/rm-forecast.mutation.shared.ts (aggregate rMStock sekitar baris 206 dan 350).
- Modify: apps/api/src/modules/application/forecast/recipe/materials/materials.service.ts (aggregate rMStock sekitar baris 77).
- Modify: apps/api/src/test/forecast/forecast.service.test.ts.
- Modify: apps/api/src/test/forecast/rm/rm-forecast.run.shared.test.ts.
- Modify: apps/api/src/test/forecast/rm/rm-forecast.mutation.shared.test.ts.
- Modify: apps/api/src/test/forecast/recipe/materials.service.test.ts.
- Modify: apps/api/src/test/inventory/rm/stock/stock.service.test.ts.
- Modify: apps/api/src/test/inventory/fg/stock/stock.service.test.ts.
- Modify: apps/api/src/test/outlet/stock/stock.service.test.ts.
- Modify: apps/api/src/test/forecast/forecast.stock.shared.test.ts.
- Create: apps/api/src/test/forecast/stock-condition-availability.test.ts.

- [ ] **Langkah 1:** Tulis RED dengan GOOD/HOLD/REJECT pada lokasi sama, dua gudang, satu QC role, dan bulan tanpa row baru.

- [ ] **Langkah 2:** Ubah latest-as-of agar memisahkan kondisi. Response fisik menjumlah kondisi; response tersedia hanya GOOD pada lokasi operasional yang sah.

- [ ] **Langkah 3:** Ubah pembacaan opening FG dan current RM agar HOLD/REJECT serta GOOD di QC tidak masuk stok operasional. Pertahankan scope lokasi dan periode consumer.

- [ ] **Langkah 4:** Alihkan kelima pembacaan forecast/material di atas ke saldo operasional. Aturan lokasi RM dan FG berbeda:
  - RM: kondisi GOOD pada gudang STANDARD. Aggregate RM memfilter stock_condition GOOD dan stock_role STANDARD. RED: GOOD 50, HOLD 10, REJECT 5, dan GOOD 20 di gudang QC menghasilkan 50.
  - FG: kondisi GOOD pada semua lokasi yang sudah termasuk scope baseline, yaitu gudang dan outlet. Query DISTINCT ON memilih snapshot terakhir per lokasi dan kondisi, lalu menjumlah GOOD saja. RED: GOOD gudang 50, GOOD outlet 20, dan REJECT outlet 5 menghasilkan 70. Jangan mengubah algoritme forecast di luar pemilihan stok.

- [ ] **Langkah 4b:** Jika inventarisasi S00 menemukan pembaca lain di luar daftar ini, hentikan task dan laporkan path tersebut ke coordinator. Coordinator merevisi plan sebelum file tersebut diedit.

- [ ] **Langkah 5:** Uji planning open-PO terpisah dari available stock. Pastikan total fisik tidak hilang saat filter kondisi dipakai.

**Verification:**
- Cwd apps/api: bun test --serial src/test/inventory/rm/stock/stock.service.test.ts src/test/inventory/fg/stock/stock.service.test.ts src/test/outlet/stock/stock.service.test.ts src/test/forecast/forecast.stock.shared.test.ts src/test/forecast/stock-condition-availability.test.ts src/test/forecast/forecast.service.test.ts src/test/forecast/rm/rm-forecast.run.shared.test.ts src/test/forecast/rm/rm-forecast.mutation.shared.test.ts src/test/forecast/recipe/materials.service.test.ts → RED lalu GREEN.
- ST-03/ST-08/ST-09/ST-14: hasil kondisi dan pembukaan periode konsisten.

**Checkpoint:** Commit: fix(inventory): separate physical and available stock readers.

### TASK S05: Writer stok, import, dan receipt legacy

**REQUIRED SKILL:** `backend-service`, `backend-controller-routes`, `backend-import-pipeline`, `backend-type-safety`, `backend-testing`

**Dependensi:** S04 selesai pada file bersama; stock reader telah aman.

**Files:**
- Modify: apps/api/src/modules/application/inventory/rm/stock/stock.service.ts.
- Modify: apps/api/src/modules/application/inventory/fg/stock/stock.service.ts.
- Modify: apps/api/src/modules/application/inventory/rm/stock/import/bulk/bulk.upsert.ts.
- Modify: apps/api/src/modules/application/inventory/fg/stock/import/bulk/bulk.upsert.ts.
- Modify: apps/api/src/modules/application/inventory/rm/stock/import/import.service.ts.
- Modify: apps/api/src/modules/application/inventory/fg/stock/import/import.service.ts.
- Modify: apps/api/src/test/inventory/rm/stock/import/service.test.ts.
- Modify: apps/api/src/test/inventory/fg/stock/import/service.test.ts.
- Modify: apps/api/src/modules/application/inventory/rm/stock/import/queue/rm-stock-import.worker.ts.
- Modify: apps/api/src/modules/application/inventory/fg/stock/import/queue/fg-stock-import.worker.ts.
- Create: apps/api/src/test/inventory/rm/stock/import/worker.test.ts.
- Create: apps/api/src/test/inventory/fg/stock/import/worker.test.ts.
- Modify: apps/api/src/test/inventory/rm/stock/stock.service.test.ts.
- Modify: apps/api/src/test/inventory/fg/stock/stock.service.test.ts.
- Modify: apps/api/src/modules/application/inventory/rm/stock/stock.controller.ts.
- Modify: apps/api/src/modules/application/inventory/fg/stock/stock.controller.ts.
- Modify: apps/api/src/test/inventory/rm/stock/stock.routes.test.ts.
- Modify: apps/api/src/test/inventory/fg/stock/stock.routes.test.ts.
- Modify: apps/api/src/modules/application/purchase/po/receipt/receipt.service.ts.
- Modify: apps/api/src/modules/application/purchase/po/po.service.ts.
- Modify: apps/api/src/modules/application/warehouse/warehouse.service.ts.
- Modify: apps/api/src/test/warehouse/warehouse.service.test.ts.
- Create: apps/api/src/test/purchase/po/po.destination-warehouse.test.ts.
- Modify: apps/api/src/test/inventory/rm/stock/import/bulk.test.ts.
- Modify: apps/api/src/test/inventory/fg/stock/import/bulk.test.ts.
- Modify: apps/api/src/test/purchase/receipt/receipt.service.test.ts.

- [ ] **Langkah 1:** Tulis RED: adjust GOOD tidak menimpa HOLD/REJECT; receipt legacy masuk kondisi GOOD. Untuk import (spec §7.1, ST-15): GOOD 90 + REJECT 10 lalu baris GOOD 100 menghasilkan GOOD 100 + REJECT 10; baris REJECT 0 menetapkan REJECT 0 tanpa menyentuh GOOD; file tanpa header CONDITION ditolak pada preview; pasangan CODE/LOCATION/CONDITION duplikat ditolak; lokasi QC_INCOMING ditolak.

- [ ] **Langkah 2:** Tambahkan kondisi eksplisit pada semua unique/upsert/raw SQL writer. Preview import membaca CONDITION dari file dan menolak format lama dengan pesan yang menyebut format baru (RM BARCODE/LOCATION/CONDITION/QTY, FG CODE/LOCATION/CONDITION/QTY). Bulk upsert menetapkan saldo absolut hanya untuk kondisi pada baris; qty_before dan movement memakai saldo kondisi yang sama. Zero-row no-op memakai key kondisi.

- [ ] **Langkah 2b:** Teruskan CONDITION dari cache preview melalui processRMStockImportJob dan processFGStockImportJob sampai bulk writer. Tipe baris bulk mewajibkan stock_condition tanpa default. RED pada worker.test.ts: alur preview → worker → saldo untuk baris GOOD, baris REJECT, dan baris QTY 0; baris REJECT tidak boleh menambah GOOD.

- [ ] **Langkah 2c:** Implementasikan idempotency adjustment RM/FG. Scope = RM_STOCK_ADJUST atau FG_STOCK_ADJUST ditambah ID actor server. request_hash = SHA-256 payload kanonis. Cari key sebelum memeriksa saldo. Replay identik mengembalikan hasil awal dengan replayed true, tanpa movement atau activity log kedua. Key sama dengan payload berbeda menghasilkan 409 IDEMPOTENCY_CONFLICT. Race key sama diselesaikan oleh unique constraint lalu dibaca ulang sebagai replay. RED pada stock.service.test.ts: retry IN 5 identik memposting sekali; payload berbeda 409.

- [ ] **Langkah 2d:** Controller adjust RM/FG meneruskan RequestUser (id dan email) ke service untuk scope idempotency. Service mengembalikan data dan replayed. Controller memanggil logActivity hanya jika replayed false. Status 201 untuk posting pertama dan 200 untuk replay. Perbarui payload test route yang ada dengan idempotency_key. RED pada stock.routes.test.ts: retry HTTP identik menghasilkan satu movement dan satu activity log; payload berbeda dengan key sama 409; request tanpa key 422 (default validator proyek; koreksi coordinator 16 Oktober 2026).

- [ ] **Langkah 3:** Adaptasikan receipt/reversal legacy ke ledger kondisi. Histori, jendela enam bulan, serta larangan snapshot negatif tetap dipertahankan.

- [ ] **Langkah 4:** Blok generic adjust/import ke gudang QC_INCOMING. Persist dan filter stock_role pada Warehouse; role tidak dapat berubah setelah ada histori stok atau referensi PO. Tujuan PO harus STANDARD dan RAW_MATERIAL. Jalur QC memakai primitive transaksi dengan dokumen pemilik.

- [ ] **Langkah 5:** Uji bulk chunking, key zero-row, propagasi periode, rollback, dan idempotency receipt yang lama. Jangan mengubah worker/queue lifecycle yang tidak diperlukan.

**Verification:**
- Cwd apps/api: bun test --serial src/test/inventory/rm/stock/import/bulk.test.ts src/test/inventory/fg/stock/import/bulk.test.ts src/test/purchase/receipt/receipt.service.test.ts src/test/warehouse/warehouse.service.test.ts src/test/purchase/po/po.destination-warehouse.test.ts → RED lalu GREEN.
- Cwd apps/api: bun test --serial src/test/inventory/rm/stock/stock.routes.test.ts src/test/inventory/fg/stock/stock.routes.test.ts → reader/writer route tetap sesuai kontrak.
- Cwd apps/api: bun test --serial src/test/inventory/rm/stock/import src/test/inventory/fg/stock/import → preview, worker, route, dan bulk import CONDITION lulus.
- Cwd apps/api: bun test --serial src/test/inventory/rm/stock/stock.service.test.ts src/test/inventory/fg/stock/stock.service.test.ts src/test/inventory/rm/stock/stock.routes.test.ts src/test/inventory/fg/stock/stock.routes.test.ts → idempotency adjustment service dan HTTP lulus (ST-05).
- ST-10/ST-15: saldo kondisi lain tetap utuh; rekam foundation handoff S01–S05 untuk QC Q00.

**Checkpoint:** Commit: fix(inventory): preserve condition balances across stock writers.

### TASK S06: API reject FG, dokumen kondisi, dan attachment

**REQUIRED SKILL:** `backend-service`, `backend-controller-routes`, `backend-type-safety`, `backend-testing`, `rbac-permissions`

**Dependensi:** S03/S05 selesai; memakai shared S02.

**Files:**
- Create: apps/api/src/modules/application/inventory/fg/stock/reject/reject.schema.ts.
- Create: apps/api/src/modules/application/inventory/fg/stock/reject/reject.service.ts.
- Create: apps/api/src/modules/application/inventory/fg/stock/reject/reject.controller.ts.
- Create: apps/api/src/modules/application/inventory/fg/stock/reject/reject.route.ts.
- Create: apps/api/src/modules/application/inventory/stock-condition/stock-condition.schema.ts.
- Create: apps/api/src/modules/application/inventory/stock-condition/stock-condition.service.ts.
- Create: apps/api/src/modules/application/inventory/stock-condition/stock-condition.controller.ts.
- Create: apps/api/src/modules/application/inventory/stock-condition/stock-condition.route.ts.
- Modify: apps/api/src/modules/application/inventory/fg/stock/stock.route.ts.
- Modify: apps/api/src/modules/application/inventory/inventory.route.ts.
- Create: apps/api/src/test/inventory/fg/stock/reject/reject.service.test.ts.
- Create: apps/api/src/test/inventory/fg/stock/reject/reject.routes.test.ts.
- Create: apps/api/src/test/inventory/stock-condition/stock-condition.routes.test.ts.

- [ ] **Langkah 1:** Tulis RED untuk reject gudang/outlet, penuh/kelebihan saldo, reverse sekali, stale version, replay, 401/403, serta attachment pemilik berbeda.

- [ ] **Langkah 2:** Implementasikan create/list/detail/reverse pada service dengan satu posting atomik, idempotency, audit bisnis, dan projection inventory-only.

- [ ] **Langkah 3:** Implementasikan upload/download/delete attachment sesuai batas/MIME kontrak. Simpan tombstone dan bersihkan object yatim ketika metadata gagal.

- [ ] **Langkah 4:** Tambahkan controller tipis, validate, sendSuccess, activity logger, serta permission setiap route. Mount /rejects sebelum path dinamis stock dan /stock-condition pada inventory router.

- [ ] **Langkah 5:** Uji saldo GOOD 50 menjadi 47/REJECT 3 tanpa transfer fisik atau retur otomatis. User read-only outlet harus mendapat 403 untuk reject.

**Verification:**
- Cwd apps/api: bun test --serial src/test/inventory/fg/stock/reject src/test/inventory/stock-condition → RED lalu GREEN.
- ST-02/ST-04/ST-05/ST-06/ST-07/ST-12/ST-13: perubahan serta koreksi terdokumentasi tepat sekali.
- Cwd apps/api: bun run gate → conventions, architecture, typecheck lulus.

**Checkpoint:** Commit: feat(inventory): record and reverse FG rejects by location.

### TASK S06R: Penutupan track BE — security checkpoint, continuation, dan review lintas agent

**REQUIRED SKILL:** `backend-security-review`, `backend-testing`, `backend-code-review`, `receiving-code-review`

**Dependensi:** S03–S06 selesai pada track BE.

**Files:**
- Create: docs/superpowers/reviews/2026-10-16-stock-condition-be-security-evidence.md (satu-satunya path docs/superpowers yang dimiliki worker BE).
- Create oleh coordinator: docs/superpowers/reviews/2026-10-16-stock-condition-code-be-review-r<n>.md.

- [ ] **Langkah 1:** Worker BE menjalankan backend-security-review pada S03–S06, menulis setiap finding dengan usulan fix ke evidence file, commit, lalu mengakhiri launch dengan Outcome: checkpoint. Worker tidak memperbaiki finding pada launch ini.

- [ ] **Langkah 2:** Coordinator mendisposisi setiap finding melalui receiving-code-review dan mencatat disposition pada evidence file.

- [ ] **Langkah 3:** Continuation launch: worker BE menerapkan fix yang diterima, menjalankan final testing gate BE, lalu backend-code-review. Launch berakhir dengan Outcome: succeeded.

- [ ] **Langkah 4:** Coordinator menjalankan review lintas agent code-be pada git diff <contract SHA>..<HEAD track BE> sampai APPROVED atau cap 5. Fix review dikirim ke worker BE dengan ownership terbatas pada file temuan.

**Verification:**
- Cwd apps/api: bun run gate; bun test --serial src/test/inventory src/test/forecast src/test/outlet/stock src/test/purchase/receipt src/test/warehouse → lulus pada HEAD track BE.
- Evidence file berisi finding, disposition, dan status fix; review code-be APPROVED atau hanya low yang dicatat sebagai risiko diterima.

**Checkpoint:** Track BE settled. Catat HEAD track BE dan file review pada plan.

### TASK S07: Frontend service, query, dan state stok

**REQUIRED SKILL:** `frontend-schema-dto`, `frontend-service`, `frontend-query-hooks`, `frontend-type-safety`, `frontend-testing`

**Dependensi:** S02B contract SHA; berjalan di worktree FE terpisah (Amendment A1); dapat dimulai tanpa backend S06 hidup.

**Files:**
- Modify: apps/web/src/features/inventory/rm/stock/stock.service.ts.
- Modify: apps/web/src/features/inventory/rm/stock/stock.queries.ts.
- Modify: apps/web/src/features/inventory/rm/stock/use.stock.ts.
- Modify: apps/web/src/features/inventory/fg/stock/stock.service.ts.
- Modify: apps/web/src/features/inventory/fg/stock/stock.queries.ts.
- Modify: apps/web/src/features/inventory/fg/stock/use.stock.ts.
- Modify: apps/web/src/features/outlet/stock/stock.service.ts.
- Modify: apps/web/src/features/outlet/stock/stock.queries.ts.
- Modify: apps/web/src/features/outlet/stock/use.stock.ts.
- Create: apps/web/src/features/inventory/fg/stock/reject/reject.service.ts.
- Create: apps/web/src/features/inventory/fg/stock/reject/reject.queries.ts.
- Create: apps/web/src/features/inventory/fg/stock/reject/use.reject.ts.
- Create: apps/web/src/test/inventory/fg/stock/reject/reject.service.test.ts.
- Create: apps/web/src/test/inventory/fg/stock/reject/use.reject.test.tsx.
- Create: apps/web/src/test/inventory/stock-condition/stock-contract.test.ts.
- Create: apps/web/src/test/inventory/stock-condition/use.stock-adjust.test.tsx.
- Modify: apps/web/src/features/warehouse/warehouse.service.ts.
- Modify: apps/web/src/features/warehouse/warehouse.queries.ts.
- Modify: apps/web/src/features/warehouse/use.warehouse.ts.
- Modify: apps/web/src/test/warehouse/warehouse.service.test.ts.
- Modify: apps/web/src/test/outlet/stock/stock.service.test.ts.
- Modify: apps/web/src/test/outlet/stock/stock.queries.test.ts.
- Modify: apps/web/src/test/outlet/stock/use.stock.test.tsx.
- Modify: apps/web/src/test/inventory/rm/stock/use.stock.test.tsx.
- Modify: apps/web/src/test/inventory/fg/stock/use.stock.test.tsx.

- [ ] **Langkah 1:** Tulis RED request reject/reverse/upload yang tepat, response kondisi, ApiClientError, serta invalidasi lokasi yang berubah.

- [ ] **Langkah 2:** Tambahkan exported service via apiFetch dan DTO shared. Gunakan queryOptions tunggal serta lima concern hook sesuai SOP.

- [ ] **Langkah 3:** Lewatkan stock_role pada transport dan query Warehouse. Pertahankan total lama sebagai fisik dan gunakan field available untuk label tersedia. Jangan membuat mirror response atau cross-feature service import.

- [ ] **Langkah 4:** Tambahkan key inventory.fg.stock.reject dan invalidasi stock FG/outlet/forecast terkait. Query inactive memakai skipToken.

- [ ] **Langkah 5:** Uji konversi angka FG integer dan RM dua desimal pada form boundary; jangan memakai z.coerce.

- [ ] **Langkah 5b:** Perbarui fixture sukses pada test service/queries/hook outlet, RM, dan FG yang ada agar memuat field kondisi, physical_qty, dan available_qty sesuai kontrak S02. Pertahankan test penolakan response invalid (502). Ubah assertion hanya jika kontrak mengubah perilaku tersebut.

- [ ] **Langkah 6:** Hook adjust RM/FG membuat idempotency_key UUID satu kali per pembukaan dialog dan memakai key yang sama pada retry payload identik. Key baru dibuat sesudah sukses atau sesudah payload berubah. RED pada use.stock-adjust.test.tsx.

**Verification:**
- Cwd apps/web: bunx vitest run src/test/inventory/fg/stock/reject/reject.service.test.ts src/test/inventory/fg/stock/reject/use.reject.test.tsx src/test/inventory/stock-condition/stock-contract.test.ts src/test/inventory/stock-condition/use.stock-adjust.test.tsx src/test/warehouse/warehouse.service.test.ts → RED lalu GREEN.
- Cwd apps/web: bunx vitest run src/test/outlet/stock src/test/inventory/rm/stock/use.stock.test.tsx src/test/inventory/fg/stock/use.stock.test.tsx → test yang ada lulus dengan fixture kontrak baru.
- Cwd apps/web: bun run typecheck → DTO dan service sesuai shared.

**Checkpoint:** Commit: feat(web): add stock condition and reject data flows.

### TASK S08: UI kondisi stok dan reject FG

**REQUIRED SKILL:** `frontend-ui-design`, `frontend-type-safety`, `rbac-permissions`

**Dependensi:** S07 selesai; S06 dibutuhkan untuk verifikasi integrasi, bukan untuk authoring UI.

**Files:**
- Modify: apps/web/src/features/inventory/rm/stock/components/index.tsx.
- Modify: apps/web/src/features/inventory/rm/stock/components/table/columns.tsx.
- Modify: apps/web/src/features/inventory/rm/stock/components/stock-summary.tsx.
- Modify: apps/web/src/features/inventory/rm/stock/components/summary-table/columns.tsx.
- Modify: apps/web/src/features/inventory/rm/stock/components/stock-filter-dialog.tsx.
- Modify: apps/web/src/features/inventory/fg/stock/components/index.tsx.
- Modify: apps/web/src/features/inventory/fg/stock/components/table/columns.tsx.
- Modify: apps/web/src/features/inventory/fg/stock/components/stock-summary.tsx.
- Modify: apps/web/src/features/inventory/fg/stock/components/summary-table/columns.tsx.
- Modify: apps/web/src/features/inventory/fg/stock/components/stock-filter-dialog.tsx.
- Modify: apps/web/src/features/outlet/stock/components/detail-columns.tsx.
- Modify: apps/web/src/features/outlet/stock/components/summary-columns.tsx.
- Modify: apps/web/src/features/outlet/stock/components/stock-card.tsx.
- Modify: apps/web/src/features/warehouse/components/warehouse-form-dialog.tsx.
- Modify: apps/web/src/features/warehouse/components/detail.tsx.
- Modify: apps/web/src/features/warehouse/warehouse.constants.ts.
- Create: apps/web/src/features/inventory/fg/stock/reject/components/reject-dialog.tsx.
- Create: apps/web/src/features/inventory/fg/stock/reject/components/reject-detail.tsx.
- Modify: apps/web/src/app/(application)/inventory/fg/stock/index.tsx.
- Modify: apps/web/src/app/(application)/outlet/$slug/index.tsx.
- Modify: apps/web/src/features/inventory/rm/stock/import/components/steps/upload.tsx.
- Modify: apps/web/src/features/inventory/rm/stock/import/components/steps/preview.tsx.
- Modify: apps/web/src/features/inventory/fg/stock/import/components/steps/upload.tsx.
- Modify: apps/web/src/features/inventory/fg/stock/import/components/steps/preview.tsx.
- Modify: apps/web/src/features/inventory/rm/stock/components/adjust-dialog.tsx.
- Modify: apps/web/src/features/inventory/fg/stock/components/adjust-dialog.tsx.
- Modify: apps/web/src/features/inventory/rm/stock/components/__tests__/adjust-dialog.test.tsx.
- Modify: apps/web/src/features/inventory/fg/stock/components/__tests__/adjust-dialog.test.tsx.
- Modify: apps/web/src/features/inventory/rm/stock/components/__tests__/index.test.tsx.
- Modify: apps/web/src/features/inventory/fg/stock/components/__tests__/index.test.tsx.
- Modify: apps/web/src/features/inventory/rm/stock/__tests__/components/stock-summary.test.tsx.
- Modify: apps/web/src/features/inventory/fg/stock/__tests__/components/stock-summary.test.tsx.
- Modify: apps/web/src/test/inventory/rm/stock/import/components.test.tsx.
- Modify: apps/web/src/test/inventory/fg/stock/import/components.test.tsx.
- Modify: apps/web/src/test/warehouse/components/detail.test.tsx.
- Modify: apps/web/src/test/warehouse/components/warehouse-card-grid.test.tsx.

- [ ] **Langkah 1:** Tampilkan GOOD/HOLD/REJECT untuk RM dan GOOD/REJECT untuk FG. Tambahkan pilihan peran STANDARD/QC_INCOMING pada form Warehouse dengan permission write yang sudah ada; tampilkan peran pada detail.

- [ ] **Langkah 2:** Tambahkan aksi Reject pada stok gudang FG dan detail outlet. Form berisi jumlah, tanggal, alasan, dan attachment opsional.

- [ ] **Langkah 3:** Tampilkan detail dokumen, histori, dan aksi pembalik sesuai permission. Gunakan shadcn dan konfirmasi proyek, bukan kontrol native.

- [ ] **Langkah 4:** Tangani pending, 400, 403, 409, loading, empty, keyboard, dan layout mobile. Mutasi selesai memuat ulang saldo dari server.

- [ ] **Langkah 5:** Ubah petunjuk upload import RM/FG ke format RM BARCODE/LOCATION/CONDITION/QTY dan FG CODE/LOCATION/CONDITION/QTY dengan nilai CONDITION per entitas. Preview menampilkan kolom CONDITION dan pesan penolakan format lama dari server.

- [ ] **Langkah 5b:** Adjust dialog RM/FG memakai key dari hook S07 dan menampilkan label bahwa adjustment mengubah saldo GOOD. Perbarui assertion adjust-dialog test hanya untuk payload yang berubah.

- [ ] **Langkah 6:** Verifikasi visual dan kasus risiko pada UIT S09. Pertahankan existing component tests; jangan menambah test warna atau label yang meniru markup.

**Verification:**
- Cwd apps/web: bun run check → conventions, architecture, typecheck lulus.
- ST-14 dan ST-12: bukti desktop/mobile serta permission pada UIT.
- Cwd apps/web: bun run test:ui → component test yang ada lulus; fixture diperbarui hanya untuk field kontrak baru, format import CONDITION, dan stock_role.
- Jika test lain di luar daftar Files gagal karena kontrak S02, worker berhenti dengan Outcome: failed dan menyebut path tersebut. Coordinator merevisi ownership plan sebelum file itu diedit.

**Checkpoint:** Commit: feat(web): show condition balances and FG reject actions.

### TASK S08R: Penutupan track FE — security checkpoint, continuation, dan review lintas agent

**REQUIRED SKILL:** `frontend-security-review`, `frontend-testing`, `frontend-code-review`, `receiving-code-review`

**Dependensi:** S07–S08 selesai pada track FE.

**Files:**
- Create: docs/superpowers/reviews/2026-10-16-stock-condition-fe-security-evidence.md (satu-satunya path docs/superpowers yang dimiliki worker FE).
- Create oleh coordinator: docs/superpowers/reviews/2026-10-16-stock-condition-code-fe-review-r<n>.md.

- [ ] **Langkah 1:** Worker FE menjalankan frontend-security-review pada S07–S08, menulis setiap finding dengan usulan fix ke evidence file, commit, lalu mengakhiri launch dengan Outcome: checkpoint.

- [ ] **Langkah 2:** Coordinator mendisposisi setiap finding melalui receiving-code-review.

- [ ] **Langkah 3:** Continuation launch: worker FE menerapkan fix yang diterima, menjalankan logic gate FE dan test komponen yang ada, lalu frontend-code-review. Launch berakhir dengan Outcome: succeeded.

- [ ] **Langkah 4:** Coordinator menjalankan review lintas agent code-fe pada diff track FE sampai APPROVED atau cap 5.

**Verification:**
- Cwd apps/web: bun run gate; bun run test:ui → lulus pada HEAD track FE.
- Evidence file lengkap; review code-fe APPROVED atau hanya low yang dicatat sebagai risiko diterima.

**Checkpoint:** Track FE settled. Catat HEAD track FE dan file review pada plan.

### TASK S09: Dokumentasi aktual, integrasi, dan review

**REQUIRED SKILL:** `module-documentation`, `backend-security-review`, `frontend-security-review`, `backend-code-review`, `frontend-code-review`, `requesting-code-review`

**Dependensi:** S06R dan S08R settled; review seluruh branch mengikuti checkpoint mode.

**Files:**
- Create: apps/api/docs/application/inventory/stock-condition/README.md.
- Create: apps/api/docs/application/inventory/stock-condition/frontend-integration.md.
- Create: apps/api/docs/application/inventory/fg/stock/reject/README.md.
- Create: apps/api/docs/application/inventory/fg/stock/reject/frontend-integration.md.
- Create: docs/testing/inventory-stock-condition-fe-uit.md.
- Modify: apps/api/docs/postman/erp-flamboyan.postman_collection.json.
- Modify: apps/api/docs/DATABASE.md.
- Modify: docs/superpowers/reviews/2026-10-16-stock-condition-verification.md.

- [ ] **Langkah 1:** Ambil schema Zod, endpoint, status, service, hook, dan error dari source aktual. Isi dokumentasi module sesuai module-documentation; jangan mengklaim target kontrak sebagai kode yang sudah ada.

- [ ] **Langkah 2:** Upsert folder stock-condition/reject pada collection Postman tanpa mengganti root. Tambahkan request yang response nyatanya diparse shared schema.

- [ ] **Langkah 3:** Siapkan UIT lengkap: multi-lokasi, GOOD/REJECT, FG tanpa HOLD, koreksi, 401/403, conflict, attachment, import CONDITION (format lama ditolak, QTY 0), responsive, serta Network proof.

- [ ] **Langkah 4:** Coordinator menjalankan root gate lalu review lintas agent code-branch pada merge-base..HEAD sampai APPROVED atau cap 5. Security review per track sudah ditutup di S06R/S08R; buka kembali hanya bila fix integrasi menyentuh file track tersebut.

- [ ] **Langkah 5:** Catat evidence marker sesuai check:security. Reviewer tidak menyatakan aman hanya dari status tool atau build.

**Verification:**
- Cwd apps/api: bun run postman:validate → collection valid.
- Cwd root: bun run check:security → scan serta evidence gate lulus setelah review marker sah.
- Semua ST-01–ST-15 memiliki pemilik dan evidence pada report; tidak ada finding blocker terbuka.

**Checkpoint:** Commit: docs(inventory): document stock condition and reject integration.

### TASK S10: Gate akhir, cutover, dan handoff QC

**REQUIRED SKILL:** `verification-before-completion`, `finishing-a-development-branch`

**Dependensi:** S09 selesai; semua perbaikan review telah diverifikasi.

**Files:**
- Modify: docs/superpowers/reviews/2026-10-16-stock-condition-verification.md.
- Create: docs/superpowers/reviews/2026-10-16-stock-condition-cutover.md.

- [ ] **Langkah 1:** Rekonsiliasi total historis dan saldo kondisi pada target test. Catat verifikasi komposisi saldo, backup, recovery, dan urutan deploy consumer.

- [ ] **Langkah 1b:** Gate deploy dari P1: (a) pemilik stok memverifikasi komposisi saldo lama sebelum backfill GOOD; (b) query read-only produksi menghitung row rm_stocks/fg_stocks dengan qty < 0, karena CHECK qty >= 0 pada migration S01 gagal bila row tersebut ada. Rencana koreksi row negatif disetujui pengguna sebelum deploy.

- [ ] **Langkah 1c:** Jalankan apps/api/src/test/migration/purchase-index-plans.test.ts dan purchase-database-contract.test.ts. Guard keduanya hanya menerima flamboyan_test lokal atau purchase_hardening_test CI. Coordinator memilih target bersama pengguna dan mencatat slot eksklusifnya sebelum runner dimulai.

- [ ] **Langkah 2:** Jalankan broad gates sekali setelah kode stabil. Ulangi hanya scope yang evidence-nya menjadi tidak sah akibat perubahan.

- [ ] **Langkah 3:** Catat data yang diuji, command, hasil, SHA migration/shared/ledger/adapters, serta test slot yang sudah dilepas.

- [ ] **Langkah 4:** Susun cutover yang mencegah writer lama berjalan dengan unique key baru. Jangan deploy perubahan saldo tanpa reader/writer yang kompatibel.

- [ ] **Langkah 5:** Siapkan PR ke main sesuai branch yang diverifikasi. Ready-to-merge memerlukan CI aktual; handoff fondasi ke QC Q00 memakai SHA yang sama dengan evidence.

**Verification:**
- Cwd packages/shared: bun run gate → lulus.
- Cwd apps/api: bun run gate; bun run test; bun run test:migration → tiap command lulus dan target test aman.
- Cwd apps/web: bun run gate; bun run test:ui; bun run build → lulus.
- Cwd root: bun run check:workflow; bun run check:parity; bun run check:security; git diff --check → lulus.
- CI SOP Gate, frontend-ui, integration/migration, dan security quality wajib lulus pada commit PR aktual.

**Checkpoint:** Commit final hanya setelah evidence lengkap. Gunakan finishing-a-development-branch; jangan merge atau deploy tanpa otorisasi yang berlaku.

## Matriks cakupan spec

| Acceptance | Task pemilik |
| --- | --- |
| ST-01, ST-11 | S01, S02 |
| ST-02, ST-04, ST-05, ST-06, ST-07 | S03, S05 (adjustment), S06 |
| ST-03, ST-08, ST-09 | S04 |
| ST-10 | S05 |
| ST-12, ST-13 | S06, S08 |
| ST-14 | S07, S08 |
| ST-15 | S02, S02B (bridge aman), S05, S08 |
| Security dan code review per track | S06R, S08R |
| Bukti seluruh scope | S09, S10 |

## Status evidence saat plan ditulis

Spec telah disetujui; kontrak target dan plan masih berada pada fase review.
Tidak ada source aplikasi, schema, migration, test fixture, atau environment yang diubah pada fase ini.
Review format dan referensi plan bukan pengganti baseline test aplikasi.
