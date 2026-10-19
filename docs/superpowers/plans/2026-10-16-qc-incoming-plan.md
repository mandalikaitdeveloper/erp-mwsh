# QC Incoming Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development atau superpowers:executing-plans untuk menjalankan task bertahap. Langkah memakai checkbox. Executor dipilih setelah execution mode.

**Goal:** Menerima dan memeriksa RM dari PO, mencatat issue/pinjaman, lalu menyerahkan GOOD melalui approval bertahap.

**Architecture:** QC memiliki aggregate Incoming, lot, issue, dan penyerahan. Ledger kondisi Inventory menjadi fondasi. Coverage supplier tetap berada pada Purchase dan tidak berubah karena sampling atau pinjaman.

**Tech Stack:** Bun 1.3.14, Hono, Prisma/PostgreSQL, Redis, @erp/shared Zod, TanStack Start/Query, React, shadcn.

## Execution Context

- Plan approval: disetujui pengguna pada 19 Oktober 2026 (review plan r4 APPROVED pada 862cd7dc; F7 low diperbaiki pada a8c6afa4).
- Execution mode: `1`
- Executor: `orchestrated-pipeline`
- Transport: `orca`
- BE executor: `claude:claude-opus-5-5`
- FE executor: `claude:claude-haiku-4-5` (keputusan pengguna; AGY tidak dipakai sesudah hasil plan stok)
- Reviewer: `codex:gpt-6.1-sol` sampai code-be r4 dan code-fe r1. Mulai code-fe r2: `codex:gpt-6-luna`, reasoning effort medium (keputusan pengguna, 19 Oktober 2026; smoke test read-only exit 0).
- Review cap: 5
- Worktree: BE dan coordinator memakai worktree QC-Incoming. Track FE memakai worktree Orca QC-Incoming-FE (branch feature/qc-incoming-po-fe), di-reset ke commit kontrak Q02 sebelum fan-out (pola Amendment A1 plan stok).
- Base dan target PR: main, kecuali pengguna memberi instruksi eksplisit lain.
- Branch desain saat ini: feature/qc-incoming-po.
- Baseline implementasi yang diperiksa: dbf0dae1d56324fa22741b115d6a008833844747. Rebaseline R1: 005858f9 (main sesudah PR #145 dan PR #138). Lihat Amendment R1.
- Approval spec: pengguna menyatakan approve, 16 Oktober 2026 pukul 11:23 WIB.
- Status plan: disetujui; implementasi mengikuti orchestrated-pipeline setelah readiness check. Review plan r1–r3 REVISE (F1–F6 diperbaiki), r4 APPROVED.
- Runtime pemeriksaan aplikasi sesi perencanaan: Bun tidak tersedia; tidak ada test aplikasi yang diklaim lulus. Sesudah R1, Bun 1.3.14 tersedia; R1 tidak mengklaim test lulus.
- Tracking GitHub: milestone #4 QC Incoming PO; issue #123 (gate review), #124 (Q00–Q02), #125 (Q03–Q12R), #126 (Q13–Q16R), #127 (Q17–Q18).

## Test slots

| Owner | PostgreSQL | Redis db | Command scope | Handle / PID | Released |
|---|---|---|---|---|---|
| BE executor (claude, Orca) | flamboyan_stock_test (localhost) | 4 | apps/api tests, migration test, Prisma CLI dengan DATABASE_URL eksplisit | dicatat saat launch | |
| Coordinator (P4) | flamboyan_stock_test, sesudah track BE settled | 4 | root gate dan apps/api suite | | |
| Coordinator (P4, guarded Purchase migration tests) | flamboyan_test | 2 | dua file migration Purchase yang dijaga (#139) | hanya saat checkout lain tidak memakai pasangan ini | |

- Target diperiksa coordinator pada 19 Oktober 2026: 96 migration sudah diterapkan (terakhir 20261016130000); apps/api/.env.test worktree menunjuk target ini dengan REDIS_DB=4.
- Track FE (worktree QC-Incoming-FE) tidak memakai PostgreSQL/Redis.

## Pipeline ledger

| Stage | Agent | Transport | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| Plan review r1–r4 | codex:gpt-6.1-sol | cli (read-only) | 8e84ad2e → 862cd7dc | run-review.sh | 0 | docs/superpowers/reviews/2026-10-19-qc-incoming-plan-review-r1..r4.md |
| Readiness | claude:claude-opus-5-5 | orca (run_e54b598ea725) | d63fb450 → d63fb450 | worker-start smoke (create/delete file, bun --version, git status) | succeeded | dispatch ctx_369216e1f7d5 |
| Readiness | claude:claude-haiku-4-5 | orca (run_e54b598ea725), worktree QC-Incoming-FE | 005858f9 → 005858f9 | worker-start smoke (sama) | succeeded | dispatch ctx_cd71946615bc |
| P1 Q00–Q02 contract lock | claude:claude-opus-5-5 | orca | 5f21b42b → ebf5e014 (Q00 7af6912b, Q01 1c700c1f, Q02 ebf5e014) | spec .superpowers/pipeline/qc/specs/p1-contract-lock.txt | succeeded | dispatch ctx_e0ea9ae391f6; report .superpowers/pipeline/qc/reports/p1-report.md; coordinator re-run: shared qc/purchase/rbac 175 pass, web permission-scopes 8 pass, parity 0 error |

| P2 BE Q03–Q12 + Q12R Langkah 1 | claude:claude-opus-5-5 | orca | b682d580 → 49c08f7a (Q03 d510ebea … Q12 662be381) | spec .superpowers/pipeline/qc/specs/p2-be.txt | checkpoint (1 medium, 8 low) | dispatch ctx_e286b27bf6d3; docs/superpowers/reviews/2026-10-19-qc-incoming-be-security-evidence.md |
| Disposition BE security | coordinator | — | 49c08f7a → 064f421e | receiving-code-review | — | evidence §Coordinator disposition |
| P2 BE continuation (Q12R Langkah 3) | claude:claude-opus-5-5 | orca | 064f421e → f7c1722d | spec p2-be-cont.txt; final gate api 2061 pass, arch 22, test:migration (3 guarded fail) | succeeded | dispatch ctx_8a37b273f7a8; report p2-be-cont-report.md |
| P2 FE Q13 (Haiku sesi 1) | claude:claude-haiku-4-5 | orca, QC-Incoming-FE | ebf5e014 → (tanpa commit) | spec p2-fe.txt | dihentikan: hook module-parity dan 55 error F001/F004; laporan salah diagnosis | dispatch ctx_6889ce2ff5db |
| P2 FE Q13 fix (Haiku sesi 2) | claude:claude-haiku-4-5 | orca, QC-Incoming-FE | (tanpa commit) | spec p2-fe-q13-fix.txt | succeeded; coordinator menghapus 4 file shared index di luar ownership | dispatch ctx_49f8044cfb8e |
| Merge BE → FE (module parity) | coordinator | — | 5d1f836d^ : 662be381 → c2946324 | git merge --no-ff | 0 | Amendment R2 |
| P2 FE Q13 commit (Haiku sesi 3) | claude:claude-haiku-4-5 | orca, QC-Incoming-FE | c2946324 → 5d1f836d | spec p2-fe-q13-final.txt | succeeded, tetapi 57 test hanya typeof dan endpoint reject hilang | dispatch ctx_f1c21b5d8da6 |
| P2 FE Q13 koreksi | claude:claude-opus-5-5 | orca, QC-Incoming-FE | 5d1f836d → 595f86e9 | spec p2-fe-q13-opus.txt; coordinator re-run web check 0, vitest qc 131 pass | succeeded | dispatch ctx_dbd756e0eb97 |

| P2 BE fix CR-3..CR-7 | claude:claude-opus-5-5 | orca | 8c5f91b8 → 8552f157 | spec p2-be-cr.txt | succeeded | dispatch ctx_759d8003a2bc |
| code-be r1–r4 | codex:gpt-6.1-sol | cli (read-only) | 8552f157 → 4391da37 | run-review.sh | r1–r3 REVISE (F1–F6 medium), r4 APPROVED | docs/superpowers/reviews/2026-10-19-qc-incoming-code-be-review-r1..r4.md; fixes ctx_d59a7689e7d3, ctx_d6298a2a48b4, ctx_c42d6fe43cbe |
| P2 FE Q14 (Haiku) | claude:claude-haiku-4-5 | orca | 5c5d9b54 → (tanpa commit) | spec p2-fe-q14.txt | failed (17 error TS); pengguna memindahkan seluruh FE ke Opus | dispatch ctx_557dd1820496 |
| P2 FE Q13 attachment, Q14–Q16, Q16R | claude:claude-opus-5-5 | orca, QC-Incoming-FE | 595f86e9 → a869471a | spec p2-fe-q13-attach.txt, p2-fe-opus.txt, p2-fe-cont.txt | succeeded | dispatch ctx_e58298e28952, ctx_69a69ac9c60f, ctx_f5a56611ee57 |
| code-fe r1–r3 | codex:gpt-6.1-sol (r1), codex:gpt-6-luna medium (r2–r3) | cli (read-only) | a869471a → 8bcb223a | run-review.sh | r1–r2 REVISE (F1–F5 medium/low), r3 APPROVED | docs/superpowers/reviews/2026-10-19-qc-incoming-code-fe-review-r1..r3.md; fixes ctx_4e3c2d26f463, ctx_3619fc97b7f6 |
| Merge FE → branch QC | coordinator | — | 5347b3f0 + ece7c2e2 → 1bb76e39 | git merge --no-ff | 0 | parity 0, api typecheck 0, web check 0 |
| INT-A docs, Postman, UIT doc | claude:claude-opus-5-5 | orca | 1bb76e39 → 3a0908f9 | spec int-a.txt; live check 59 request, 0 mismatch | succeeded | dispatch ctx_73a25604e2a6 |
| INT-B UIT, Q18, cutover | claude:claude-opus-5-5 | orca | 3a0908f9 → 8b414958 | spec int-b.txt; UIT 32/3 (D1, D2) | failed (cacat produk) | dispatch ctx_4a005f24f3a2; sesi lanjut sendiri dan dihentikan |
| INT-C D1/D2, UIT ulang | claude:claude-opus-5-5 | orca | fe86c447 → 2ef53170 | spec int-c.txt; UIT 35/0 | succeeded | dispatch ctx_8210d46d47a7 |
| Whole-branch r1–r2 | codex:gpt-6-luna medium | cli (read-only) | 2ef53170 → b81c0269 | run-review.sh | r1 REVISE (F1 medium, keputusan pengguna GOOD/HOLD; F2 low), r2 APPROVED | docs/superpowers/reviews/2026-10-19-qc-incoming-code-branch-review-r1..r2.md; fix ctx_e12666fcaf70 |
| Guarded migration tests | coordinator | — | 1bb76e39 | bun test 3 file guarded di flamboyan_test / Redis 2 | 67 pass, 2 fail #139 | komentar #139 |

- Contract SHA: ebf5e014. Guarded migration tests yang dijalankan coordinator pada P4: purchase-database-contract, purchase-index-plans (#139), dan rbac-org-structure (guard flamboyan_test/flamboyan_rbac_test).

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

## Amendment R1 — rebaseline sesudah PR #145 dan PR #138

Alasan: plan ditulis pada dbf0dae1. Sebelum review plan, dua PR merge ke main:
- PR #145 (merge 53aa99a2): seluruh plan kondisi stok S00–S10. Ledger aktual: apps/api/src/lib/stock-ledger.ts mengekspor postStockEntries, lockStockWarehouse, lockStockItem, dan stockRequestHash.
- PR #138 (merge 005858f9): struktur organisasi RBAC. Permission disimpan pada Role (Jabatan) = Divisi × Posisi, bukan pada Position.

Perubahan R1 pada plan:
1. Baseline Q00 menjadi 005858f9. Q00 Langkah 1 memeriksa merge 53aa99a2 dan migration 20261016043000/20261016050000 di main, bukan SHA branch stok.
2. Migration Q01 memakai 20261019090000_qc_incoming. Migration terbaru di base adalah 20261016130000_position_name_index. Q01 memeriksa ulang urutan sebelum menerapkan.
3. Akses QC untuk user non-system diberikan melalui permission Role (Jabatan). Delegasi #138 berlaku: actor non-system hanya memberi key yang ia miliki. Q02 dan Q10 tidak meng-hard-code nama Divisi, Posisi, atau Jabatan.
4. Lesson A1 plan stok: hook pre-commit menjalankan turbo check dengan dependent, termasuk build @erp/api untuk @erp/web. Commit Q01/Q02 wajib compile seluruh consumer. Perubahan shared Purchase (po.schema, receipt.schema) dibuat additive. Jika perubahan breaking tidak terhindar, commit yang sama memuat compile bridge yang mempertahankan perilaku dan ledger bridge, lalu consumer task menghapus bridge. --no-verify tidak diizinkan.
5. Test slot: test migration Purchase yang dijaga hanya berjalan pada flamboyan_test. Q00 mencatat slot terpisah untuk suite tersebut. Dua test seed forecast (#113) dan dua test migration Purchase (#139) gagal di main; Q00 mencatatnya sebagai baseline, bukan regresi QC.
6. Kontrak §QC permission (baris konfigurasi akses) diperbarui ke model Role (Jabatan).
7. Review plan r1 (REVISE, 4 medium) diperbaiki: F1 permission-scopes pada Q02, F2 task Q12R dan Q16R, F3 RED rollback snapshot bulan berikutnya pada Q06 dan Q11, F4 test reader forecast pada Q03.
8. Review plan r2 (REVISE, 1 medium) diperbaiki: F5 skenario QC-21 memakai jam server tetap dan tanggal posting kontrak, tanpa backdate count.
9. Review plan r3 (REVISE, 1 medium) diperbaiki: F6 memisahkan test guard dependensi dari test rollback ledger; fixture ledger tanpa transaksi turunan aktif.
10. Review plan r4 APPROVED. F7 (low) diperbaiki: Q02 mencantumkan frontend-type-safety dan frontend-testing.

## Amendment R2 — module parity track FE dan pembagian executor FE (19 Oktober 2026)

1. Hook pre-commit check-parity --strict menolak features/qc/* tanpa module BE yang sesuai. Worktree FE tidak boleh memakai allowlist. Coordinator merge branch BE ke branch FE sesudah semua module BE QC ada (merge c2946324 dari 662be381). Review FE memakai diff path apps/web/**.
2. Keputusan pengguna sesudah Q13 Haiku memakai test placeholder: Opus menulis test dan logic FE; Haiku membangun UI presentasi. Coordinator membuka isi file test di setiap checkpoint.

## Spec dan dependency

- [Spec QC yang disetujui](../specs/2026-10-16-qc-incoming-design.md).
- [Plan prerequisite stok](2026-10-16-inventory-stock-condition-plan.md).
- [Kontrak target](../contracts/2026-10-16-qc-stock-contract.md).

Stock S01–S05 harus selesai dengan migration/shared/ledger/adapters SHA terverifikasi sebelum Q00 dinyatakan lulus. Status R1: seluruh plan stok merge ke main melalui PR #145 (merge 53aa99a2).
Deploy QC memerlukan deploy migration stok lebih dahulu. Gate deploy stok (#131) tetap berlaku.
Q01 database → Q02 shared contract merupakan prerequisite berurutan.
Setelah Q02, consumer backend Q03–Q12 dan frontend data/UI Q13–Q16 dapat berjalan dalam jalur terpisah.
Backend tidak wajib hidup untuk authoring frontend; integrasi nyata tetap menjadi gate Q17.
Task yang menyentuh schema, registry, qc.route.ts, PO service, atau test database yang sama harus diserialkan.

## File map

| Unit | Pemilik file |
| --- | --- |
| Database | apps/api/prisma/schema.prisma dan migration Q01 |
| Shared | packages/shared/src/qc/{incoming,issue,handover,attachment}/ |
| Coverage Purchase | modules/application/purchase/internal/purchase.coverage.shared.ts dan purchase.coverage.utils.ts |
| QC API | modules/application/qc/{incoming,issue,handover,attachment}/ |
| Register API | modules/application/qc/qc.route.ts dan modules/application/app.routes.ts |
| UI | features/qc/{incoming,issue,handover}/ dan app/(application)/qc/ |
| Print | features/qc/handover/components/handover-print.ts |
| Docs | apps/api/docs/application/qc/ dan docs/testing/qc-incoming-fe-uit.md |

Nama target adalah file yang akan dibuat. Schema atau route tersebut belum ada pada baseline.

## Task pelaksanaan

### TASK Q00: Verifikasi handoff fondasi dan baseline Purchase

**REQUIRED SKILL:** `using-git-worktrees`, `feature-context-load`, `backend-testing`

**Dependensi:** Plan disetujui, mode/executor tercatat, dan Stock S01–S05 terverifikasi (merge PR #145; evidence pada stock-condition-verification.md).

**Files:**
- Read: docs/superpowers/reviews/2026-10-16-stock-condition-verification.md.
- Read: apps/api/prisma/schema.prisma.
- Read: apps/api/src/lib/stock-ledger.ts.
- Read: apps/api/src/modules/application/purchase/po/receipt/receipt.service.ts.
- Create: docs/superpowers/reviews/2026-10-16-qc-incoming-verification.md.

- [ ] **Langkah 1:** Periksa merge stok 53aa99a2 pada base, migration 20261016043000 dan 20261016050000, shared contract, serta adapter consumer. Jangan memakai source yang berbeda dari evidence.

- [ ] **Langkah 2:** Siapkan checkout terisolasi dan catat branch/target main. Jangan menyalin credential atau perubahan pengguna ke report.

- [ ] **Langkah 3:** Verifikasi DB/Redis test dan reserve satu test slot. Jalankan baseline Purchase receipt, PO coverage, dan shared schema.

- [ ] **Langkah 4:** Inventarisasi seluruh sum receipt/missing dan pemanggil derivePurchaseOrderStatus melalui rg. Catat pemilik perubahan Q03/Q06 untuk setiap pembacaan.

- [ ] **Langkah 5:** Catat scope all-category PO receivable, gudang QC yang akan dipilih, serta policy serah terima langsung yang disetujui pada spec.

**Verification:**
- Cwd apps/api: bun test --serial src/test/purchase/receipt/receipt.service.test.ts src/test/purchase/po/po.service.test.ts src/test/inventory/stock-condition/stock-ledger.test.ts → baseline lulus.
- Cwd packages/shared: bun test src/purchase/receipt/receipt.schema.test.ts src/purchase/po/po.schema.test.ts → baseline lulus.
- Report memiliki SHA prerequisite dan test slot; kegagalan baseline menghentikan implementasi untuk investigasi.

**Checkpoint:** Commit report preflight hanya setelah evidence baseline lengkap.

### TASK Q01: Model QC, lot, transaksi turunan, dan koreksi coverage

**REQUIRED SKILL:** `backend-database`, `backend-type-safety`, `backend-testing`

**Dependensi:** Q00 lulus.

**Files:**
- Modify: apps/api/prisma/schema.prisma.
- Modify: apps/api/src/test/setup.ts.
- Create: apps/api/prisma/migrations/20261019090000_qc_incoming/migration.sql (nama R1; timestamp wajib sesudah migration terbaru di base).
- Create: apps/api/src/test/migration/qc-incoming.migration.test.ts.

- [ ] **Langkah 1:** Tulis RED constraint relasi PO/item/Incoming/lot, urutan receipt, qty nonnegative, attachment pemilik, serta correction yang hanya membalik satu source event.

- [ ] **Langkah 2:** Buat QCIncoming, QCIncomingItem, QCLot, QCCount, QCDecision, QCIssue, QCIssueItem, QCReturn, QCLoanSettlement, QCIssueCorrection, QCHandover, QCHandoverItem, QCApproval, QCAttachment, QCAuditEvent, dan QCIncomingCorrection sesuai kontrak.

- [ ] **Langkah 3:** Tambahkan PurchaseReceiptQuantityCorrection immutable yang terhubung receipt item dan count event. Kaitkan receipt awal dengan Incoming secara unik; jangan mengubah qty histori atau memakai missing_qty untuk kekurangan baru.

- [ ] **Langkah 4:** Simpan GOOD/HOLD/REJECT dan version pada QCLot sebagai saldo custody QC. Tambahkan allocation item aktif serta constraint/index semua FK, nomor, idempotency scope, state/date, due_date, dan revision/stage approval.

- [ ] **Langkah 5:** Validasi exactly-one source pada correction dan exactly-one owner pada attachment. Update resetDatabase sesuai FK. Terapkan migration pada target disposable dan generate Prisma.

**Verification:**
- Cwd apps/api: bun run test:migration → migration QC dan fondasi lulus.
- Cwd apps/api dengan DATABASE_URL test tervalidasi: bunx prisma validate dan bunx prisma generate → model/client valid.
- QC-02/QC-05/QC-14/QC-17/QC-21: constraint menolak relasi silang dan saldo ilegal.

**Checkpoint:** Commit: feat(qc): add incoming custody and handover models. Rekam migration SHA.

### TASK Q02: Shared DTO, enum, dan permission QC

**REQUIRED SKILL:** `backend-schema-dto`, `frontend-schema-dto`, `backend-type-safety`, `frontend-type-safety`, `backend-testing`, `frontend-testing`, `rbac-permissions`

**Dependensi:** Q01 selesai dan terverifikasi.

**Files:**
- Modify: packages/shared/src/enums.ts.
- Modify: packages/shared/src/rbac/permissions.ts.
- Create: packages/shared/src/qc/incoming/incoming.schema.ts.
- Create: packages/shared/src/qc/incoming/incoming.schema.test.ts.
- Create: packages/shared/src/qc/issue/issue.schema.ts.
- Create: packages/shared/src/qc/issue/issue.schema.test.ts.
- Create: packages/shared/src/qc/handover/handover.schema.ts.
- Create: packages/shared/src/qc/handover/handover.schema.test.ts.
- Create: packages/shared/src/qc/attachment/attachment.schema.ts.
- Create: packages/shared/src/qc/attachment/attachment.schema.test.ts.
- Modify: packages/shared/src/purchase/po/po.schema.ts.
- Modify: packages/shared/src/purchase/po/po.schema.test.ts.
- Modify: packages/shared/src/purchase/receipt/receipt.schema.ts.
- Modify: packages/shared/src/purchase/receipt/receipt.schema.test.ts.
- Modify: apps/web/src/features/rbac/permission/permission-scopes.ts (R1-F1; dimiliki Q02 karena commit kontrak wajib lulus gate web).
- Modify: apps/web/src/test/rbac/permission-scopes.test.ts.

- [ ] **Langkah 1:** Tulis RED untuk qty presisi, actual nol, lot duplikat, state/purpose invalid, actor spoofing, version/key, dan response tanpa saldo/approval revision.

- [ ] **Langkah 2:** Definisikan empat pasangan schema per scope dan DTO target pada kontrak. Export base Request saja; pilih field wajib pada route consumer.

- [ ] **Langkah 3:** Tambahkan summary kedatangan aktif, received QC, count adjustment, serta sisa supplier pada response PO yang relevan. Receipt lama tetap dapat diparse.

- [ ] **Langkah 4:** Register permission QC dan uji key, batas kategori Purchase, serta value enum yang konsisten dengan Prisma. Jangan seed Role (Jabatan) non-system dengan izin baru secara luas; seed-rbac.ts tidak berubah. Tambahkan scope QC Incoming, Issue, dan Handover pada permission-scopes.ts. Tulis RED: key qc:* tidak boleh terklasifikasi unknown.

- [ ] **Langkah 5:** Jalankan shared gate lalu commit. Catat contract SHA, command, hasil, dan daftar export sebagai handoff BE/FE.

**Verification:**
- Cwd packages/shared: bun test src/qc src/purchase/po/po.schema.test.ts src/purchase/receipt/receipt.schema.test.ts → RED lalu GREEN.
- Cwd packages/shared: bun run gate → semua kontrak lulus.
- Cwd apps/web: bunx vitest run src/test/rbac/permission-scopes.test.ts → RED lalu GREEN; tidak ada key catalog yang unknown.
- Consumer tidak mulai jika shared-contract commit dan database evidence belum tercatat.

**Checkpoint:** Commit: feat(shared): define QC incoming issue and handover contracts.

### TASK Q03: Coverage PO tunggal dan kompatibilitas query

**REQUIRED SKILL:** `backend-service`, `backend-type-safety`, `backend-testing`

**Dependensi:** Q02 shared handoff.

**Files:**
- Create: apps/api/src/modules/application/purchase/internal/purchase.coverage.shared.ts.
- Create: apps/api/src/modules/application/purchase/internal/purchase.coverage.utils.ts.
- Modify: apps/api/src/modules/application/purchase/po/po.service.ts.
- Modify: apps/api/src/modules/application/purchase/po/receipt/receipt.service.ts.
- Modify: apps/api/src/modules/application/purchase/discrepancy/discrepancy.service.ts.
- Modify: apps/api/src/modules/application/forecast/rm/internal/rm-forecast.read.shared.ts.
- Create: apps/api/src/test/purchase/po/po.coverage.test.ts.
- Modify: apps/api/src/test/purchase/discrepancy/discrepancy.service.test.ts.
- Modify: apps/api/src/test/forecast/rm/rm-forecast.read.shared.test.ts (R1-F4).

- [ ] **Langkah 1:** Tulis RED formula receipt, reversal, count correction, legacy missing, dan cancellation. Uji dua correction yang tidak menggandakan join receipt.

- [ ] **Langkah 2:** Definisikan deriveSupplierCoverage sebagai fungsi murni. loadSupplierCoverage(db, poIds) memakai interface queryRaw minimal bertipe. Reader menerima client biasa atau transaction tanpa forced cast. Query mengagregasikan receipt/correction sebelum join.

- [ ] **Langkah 3:** Alihkan derivasi status, list/detail/open lines, cancel remainder, discrepancy, serta forecast open-PO ke formula yang sama. Pertahankan harga, kurs, dan payment terms.

- [ ] **Langkah 4:** Pertahankan export legacy bila diperlukan caller, tetapi QC tidak boleh mengimpor po.service.ts. Helper Purchase tetap berada di modul Purchase; lib umum tidak mengimpor modul domain.

- [ ] **Langkah 5:** Uji PO 100/60, 100/100, count -2, susulan +2, qty menjadi nol, dan legacy missing. Goods Issue/loan/decision/handover tidak masuk coverage.

**Verification:**
- Cwd apps/api: bun test --serial src/test/purchase/po/po.coverage.test.ts src/test/purchase/discrepancy/discrepancy.service.test.ts → RED lalu GREEN.
- Cwd apps/api: bun test --serial src/test/purchase/po/po.service.test.ts src/test/purchase/receipt/receipt.service.test.ts → regresi lulus.
- Cwd apps/api: bun test --serial src/test/forecast/rm/rm-forecast.read.shared.test.ts → RED lalu GREEN. Reader agregat dan reader bulanan open-PO memberi hasil sama untuk receipt 100, count -2, susulan +2, reversal correction, dan legacy missing.
- QC-03/QC-04/QC-05/QC-06/QC-07/QC-10/QC-20: status dan sisa supplier konsisten.

**Checkpoint:** Commit: refactor(purchase): centralize supplier receipt coverage.

### TASK Q04: Incoming create/read dan alokasi kedatangan

**REQUIRED SKILL:** `backend-service`, `backend-controller-routes`, `backend-type-safety`, `backend-testing`, `rbac-permissions`

**Dependensi:** Q02/Q03 selesai.

**Files:**
- Create: apps/api/src/modules/application/qc/qc.route.ts.
- Create: apps/api/src/modules/application/qc/incoming/incoming.schema.ts.
- Create: apps/api/src/modules/application/qc/incoming/incoming.service.ts.
- Create: apps/api/src/modules/application/qc/incoming/incoming.controller.ts.
- Create: apps/api/src/modules/application/qc/incoming/incoming.route.ts.
- Modify: apps/api/src/modules/application/app.routes.ts.
- Modify: apps/api/src/modules/application/warehouse/warehouse.service.ts.
- Modify: apps/api/src/test/warehouse/warehouse.service.test.ts.
- Create: apps/api/src/test/qc/incoming/incoming.fixture.ts.
- Create: apps/api/src/test/qc/incoming/incoming.service.test.ts.
- Create: apps/api/src/test/qc/incoming/incoming.routes.test.ts.

- [ ] **Langkah 1:** Tulis RED create satu PO/SJ tanpa posting stok. Uji satu SJ untuk beberapa PO dan alokasi sisa yang bersamaan.

- [ ] **Langkah 2:** Implementasikan list/detail/create/edit-before-receive/cancel. Resolve semua item, supplier aktif, gudang QC role, dan gudang RM tujuan dari PO pada server.

- [ ] **Langkah 3:** Alokasikan sisa PO pada Incoming aktif secara atomik. Edit/cancel memperbarui atau melepas alokasi; create tidak mengubah supplier_received.

- [ ] **Langkah 4:** Blok perubahan role atau penghapusan gudang yang masih memiliki Incoming, loan, atau handover aktif. Tambahkan qc router pada app.routes.ts, bukan mount app.ts kedua. Schema lokal hanya re-export; route validate dan permission lengkap.

- [ ] **Langkah 5:** Uji category read/receive, 401/403, duplicate key, stale PO version, gudang salah, item PO lain, dan idempotent replay.

**Verification:**
- Cwd apps/api: bun test --serial src/test/qc/incoming/incoming.service.test.ts src/test/qc/incoming/incoming.routes.test.ts src/test/warehouse/warehouse.service.test.ts → RED lalu GREEN.
- QC-01/QC-14/QC-22/QC-24: jumlah aktif tidak dialokasikan dua kali dan tidak ada saldo baru.

**Checkpoint:** Commit: feat(qc): create and allocate incoming deliveries.

### TASK Q05: Terima fisik QC dan receipt PO

**REQUIRED SKILL:** `backend-service`, `backend-controller-routes`, `backend-type-safety`, `backend-testing`, `rbac-permissions`

**Dependensi:** Q04 dan S03 ledger tersedia.

**Files:**
- Modify: apps/api/src/modules/application/qc/incoming/incoming.service.ts.
- Modify: apps/api/src/modules/application/qc/incoming/incoming.controller.ts.
- Modify: apps/api/src/modules/application/qc/incoming/incoming.route.ts.
- Modify: apps/api/src/modules/application/purchase/po/receipt/receipt.service.ts.
- Create: apps/api/src/test/qc/incoming/incoming.receive.test.ts.
- Modify: apps/api/src/test/purchase/receipt/receipt.routes.test.ts.

- [ ] **Langkah 1:** Tulis RED receive 60 dari PO 100 serta receive penuh. Cakup gudang QC berbeda dari tujuan RM dan rollback stok.

- [ ] **Langkah 2:** Implementasikan receive dengan PO/Incoming/lot lock, validasi alokasi/toleransi, receipt terkait QC, lot internal, HOLD, audit, serta status PO dalam satu transaksi.

- [ ] **Langkah 3:** Setiap item receive mempunyai qty positif; item yang belum datang tetap menjadi sisa PO. Lot supplier berbeda tidak digabung. Simpan SJ asli dan jumlah awal terpisah.

- [ ] **Langkah 4:** Konsumsi alokasi Incoming bersamaan dengan receipt; replay mengembalikan hasil awal. Gudang tujuan PO tetap RM.

- [ ] **Langkah 5:** Tambahkan guard cutover agar receipt langsung baru tidak melewati QC. Histori serta reversal legacy yang sah tetap dapat dibaca/diproses sesuai guard.

**Verification:**
- Cwd apps/api: bun test --serial src/test/qc/incoming/incoming.receive.test.ts src/test/purchase/receipt/receipt.routes.test.ts → RED lalu GREEN.
- QC-02/QC-03/QC-04/QC-07/QC-22/QC-25: HOLD di QC dan coverage supplier tepat sekali.

**Checkpoint:** Commit: feat(qc): receive PO deliveries into QC hold stock.

### TASK Q06: Hitung rinci, koreksi kuantitas, dan supplier follow-up

**REQUIRED SKILL:** `backend-service`, `backend-controller-routes`, `backend-type-safety`, `backend-testing`

**Dependensi:** Q05 selesai.

**Files:**
- Modify: apps/api/src/modules/application/qc/incoming/incoming.service.ts.
- Modify: apps/api/src/modules/application/qc/incoming/incoming.controller.ts.
- Modify: apps/api/src/modules/application/qc/incoming/incoming.route.ts.
- Modify: apps/api/src/modules/application/purchase/po/po.service.ts.
- Modify: apps/api/src/modules/application/purchase/discrepancy/discrepancy.service.ts.
- Create: apps/api/src/test/qc/incoming/incoming.count.test.ts.

- [ ] **Langkah 1:** Tulis RED centang sesuai SJ, selisih 100 ke 98, actual nol, kelebihan, retry, serta correction yang mempunyai transaksi turunan. Tambahkan RED integrasi QC-21 (R1-F3, R2-F5) dengan jam server tetap melalui setSystemTime, misalnya 2026-10-05 Asia/Jakarta. Count dan correction memakai occurred_on server, jadi test tidak mem-backdate count. (a) Receive dengan received_on 2026-09-28 memposting HOLD ke September dan propagasi ke snapshot Oktober yang sudah ada. (b) Guard dependensi (R3-F6): count selesai, lalu Goods Issue aktif memakai lot. Correction COUNT ditolak oleh guard dependensi sebelum posting ledger. (c) Guard ledger (R3-F6): lot tanpa transaksi turunan aktif, lot HOLD 100 dan belum dihitung. Fixture menurunkan baris saldo HOLD ledger di gudang QC untuk RM tersebut menjadi 1 langsung pada DB test, untuk mensimulasikan drift. Count 98 lolos guard lot (delta -2 ≤ HOLD lot 100), lalu ledger menolak dengan STOCK_INSUFFICIENT. PO, lot, movement, receipt correction, count, dan audit tidak berubah.

- [ ] **Langkah 2:** Posting QCCount dan PurchaseReceiptQuantityCorrection immutable dengan delta aktual terhadap penerimaan yang sudah diakui. SJ/receipt awal tetap tersimpan.

- [ ] **Langkah 3:** Perbarui HOLD lot, ledger, supplier coverage, status PO, version, dan audit dalam satu transaksi. Delta nol hanya membuat bukti hitung, tanpa movement saldo kosong.

- [ ] **Langkah 4:** Tampilkan kekurangan pada open PO/discrepancy untuk Purchase. Jangan memakai missing_qty untuk menutup kekurangan baru.

- [ ] **Langkah 5:** Tambahkan correction RECEIVE/COUNT yang membalik source event sekali dan memeriksa ketergantungan. Tolak koreksi langsung ketika lot sudah dipakai/diserahkan sampai dokumen terkait diselesaikan.

**Verification:**
- Cwd apps/api: bun test --serial src/test/qc/incoming/incoming.count.test.ts src/test/purchase/po/po.coverage.test.ts → RED lalu GREEN.
- QC-05/QC-06/QC-07/QC-21/QC-22/QC-23: PO kembali PARTIALLY_RECEIVED dengan sisa 2 dan audit sesuai.
- QC-21: kasus (c) menolak seluruh transaksi dengan STOCK_INSUFFICIENT dari ledger; assertion membaca ulang PO (status dan sisa), lot (HOLD dan version), stock_movements, PurchaseReceiptQuantityCorrection, QCCount, dan audit dari DB. Kasus (b) menolak dengan error dependensi tanpa posting. Kasus (a) membuktikan propagasi snapshot oleh posting QC bertanggal.
- Debit QC selalu memakai tanggal server, jadi debit QC tidak membuat snapshot sesudahnya negatif melalui backdate. Guard snapshot berikutnya untuk debit backdate dibuktikan oleh test ledger PR #145 (apps/api/src/test/inventory/stock-condition/stock-ledger.test.ts, "rejects a backdated OUT that makes a later period negative"). Q00 menjalankan ulang test tersebut sebagai baseline.

**Checkpoint:** Commit: feat(qc): reconcile counts and reopen supplier shortages.

### TASK Q07: Goods Issue dan pinjaman

**REQUIRED SKILL:** `backend-service`, `backend-controller-routes`, `backend-type-safety`, `backend-testing`, `rbac-permissions`

**Dependensi:** Q06; lot yang dipakai sudah selesai hitung.

**Files:**
- Create: apps/api/src/modules/application/qc/issue/issue.schema.ts.
- Create: apps/api/src/modules/application/qc/issue/issue.service.ts.
- Create: apps/api/src/modules/application/qc/issue/issue.controller.ts.
- Create: apps/api/src/modules/application/qc/issue/issue.route.ts.
- Modify: apps/api/src/modules/application/qc/qc.route.ts.
- Create: apps/api/src/test/qc/issue/issue.service.test.ts.
- Create: apps/api/src/test/qc/issue/issue.routes.test.ts.

- [ ] **Langkah 1:** Tulis RED pengeluaran permanen, loan, stok kurang, lot belum dihitung, dan pengeluaran yang bersaing dengan reservasi handover.

- [ ] **Langkah 2:** Implementasikan create/list/detail dengan purpose dan type terpisah. Kurangi kondisi sumber serta custody QC; loan menyimpan outstanding dan penguasaan penerima.

- [ ] **Langkah 3:** Implementasikan return parsial/penuh ke HOLD, settlement tanpa debit QC kedua, serta reverse issue dan event return/settlement dengan source unik. Reverse return memerlukan HOLD yang masih bebas; reverse settlement hanya membuka outstanding.

- [ ] **Langkah 4:** Gunakan permission, audit, dan logger untuk semua mutation. Tidak menambah tahap approval wajib atau mesin approval baru.

- [ ] **Langkah 5:** Uji sampling habis 2 pada PO yang sudah menerima 100: saldo QC turun, PO tetap RECEIVED. Uji returned+settled tidak melebihi issued.

**Verification:**
- Cwd apps/api: bun test --serial src/test/qc/issue → RED lalu GREEN.
- QC-10/QC-11/QC-12/QC-13/QC-14/QC-22/QC-23: ledger dan outstanding dapat direkonsiliasi.

**Checkpoint:** Commit: feat(qc): track goods issues loans and returns.

### TASK Q08: Keputusan GOOD/REJECT per lot

**REQUIRED SKILL:** `backend-service`, `backend-controller-routes`, `backend-type-safety`, `backend-testing`

**Dependensi:** Q06; dapat berjalan sesudah shared gate tanpa menunggu Q07, tetapi serialize incoming.service.ts.

**Files:**
- Modify: apps/api/src/modules/application/qc/incoming/incoming.service.ts.
- Modify: apps/api/src/modules/application/qc/incoming/incoming.controller.ts.
- Modify: apps/api/src/modules/application/qc/incoming/incoming.route.ts.
- Create: apps/api/src/test/qc/incoming/incoming.decision.test.ts.

- [ ] **Langkah 1:** Tulis RED pengambilan sampel tidak melepas sisa lot. Uji lot selesai sendiri dan keputusan tidak melebihi HOLD bebas.

- [ ] **Langkah 2:** Implementasikan keputusan kuantitas HOLD ke GOOD/REJECT dengan ledger, version lot, event, serta audit atomik. Sisa tetap HOLD.

- [ ] **Langkah 3:** Hitung status header dari count dan keputusan setiap lot. Lot yang sudah dihitung/lolos dapat diproses walau lot lain masih QUANTITY_CHECK.

- [ ] **Langkah 4:** Implementasikan koreksi keputusan melalui event pembalik; alokasi handover atau transaksi turunan aktif memblokir pembalikan yang tidak aman.

- [ ] **Langkah 5:** Uji diterima 100, consumption 5, GOOD 80, REJECT 10, HOLD 5. Tidak membuat claim atau kewajiban penggantian supplier otomatis.

**Verification:**
- Cwd apps/api: bun test --serial src/test/qc/incoming/incoming.decision.test.ts → RED lalu GREEN.
- QC-08/QC-09/QC-20/QC-23/QC-25: seluruh saldo dan header konsisten per lot.

**Checkpoint:** Commit: feat(qc): decide lot release and rejection quantities.

### TASK Q09: Draft penyerahan dan alokasi GOOD

**REQUIRED SKILL:** `backend-service`, `backend-controller-routes`, `backend-type-safety`, `backend-testing`, `rbac-permissions`

**Dependensi:** Q08 selesai.

**Files:**
- Create: apps/api/src/modules/application/qc/handover/handover.schema.ts.
- Create: apps/api/src/modules/application/qc/handover/handover.service.ts.
- Create: apps/api/src/modules/application/qc/handover/handover.controller.ts.
- Create: apps/api/src/modules/application/qc/handover/handover.route.ts.
- Modify: apps/api/src/modules/application/qc/qc.route.ts.
- Create: apps/api/src/test/qc/handover/handover.service.test.ts.
- Create: apps/api/src/test/qc/handover/handover.routes.test.ts.

- [ ] **Langkah 1:** Tulis RED draft hanya dari GOOD, stok yang sudah dialokasikan, sumber QC salah, dan tujuan yang tidak sesuai PO.

- [ ] **Langkah 2:** Implementasikan create/list/detail/revise/submit/cancel dengan alokasi lot atomik. Satu dokumen memiliki satu asal QC dan satu tujuan RM.

- [ ] **Langkah 3:** Revisi jumlah/lot/gudang menaikkan revision, kembali DRAFT, dan membuat approval lama tidak efektif. Histori approval tidak dihapus.

- [ ] **Langkah 4:** Lepas alokasi saat REJECTED/CANCELLED; konsumsi alokasi hanya saat RECEIVED. Tolak transaksi stok lain yang memakai jumlah teralokasi.

- [ ] **Langkah 5:** Uji dua draft bersamaan dan race issue-versus-handover. Total fisik tetap sama sebelum receive.

**Verification:**
- Cwd apps/api: bun test --serial src/test/qc/handover/handover.service.test.ts src/test/qc/handover/handover.routes.test.ts → RED lalu GREEN.
- QC-14/QC-17/QC-22/QC-24: reservasi dan revision aman.

**Checkpoint:** Commit: feat(qc): allocate released lots to RM handovers.

### TASK Q10: Approval dua tahap dan penolakan

**REQUIRED SKILL:** `backend-service`, `backend-controller-routes`, `backend-type-safety`, `backend-testing`, `rbac-permissions`

**Dependensi:** Q09 selesai.

**Files:**
- Modify: apps/api/src/modules/application/qc/handover/handover.service.ts.
- Modify: apps/api/src/modules/application/qc/handover/handover.controller.ts.
- Modify: apps/api/src/modules/application/qc/handover/handover.route.ts.
- Create: apps/api/src/test/qc/handover/handover.approval.test.ts.

- [ ] **Langkah 1:** Tulis RED RM mendahului QC, pembuat menyetujui sendiri, actor dua tahap sama, wrong revision, dan replay keputusan.

- [ ] **Langkah 2:** Implementasikan approve-qc, approve-rm, serta reject tahap aktif. Permission dipetakan melalui registry, bukan nama role yang di-hard-code.

- [ ] **Langkah 3:** Simpan actor snapshot, stage, revision, decision, reason, dan server time pada record approval immutable.

- [ ] **Langkah 4:** Pastikan is_system hanya melewati permission key, bukan business guard actor/urutan. Revisi membatalkan efektivitas kedua tahap.

- [ ] **Langkah 5:** Uji approval tidak menambah atau mengurangi saldo. Penolakan melepas alokasi dan pengajuan ulang melalui dua tahap lagi.

**Verification:**
- Cwd apps/api: bun test --serial src/test/qc/handover/handover.approval.test.ts → RED lalu GREEN.
- QC-15/QC-16/QC-17/QC-18: urutan, maker-checker, dan history benar.

**Checkpoint:** Commit: feat(qc): enforce sequential handover approvals.

### TASK Q11: Penerimaan RM, pembalik transfer, dan print-data

**REQUIRED SKILL:** `backend-service`, `backend-controller-routes`, `backend-type-safety`, `backend-testing`, `rbac-permissions`

**Dependensi:** Q10 selesai.

**Files:**
- Modify: apps/api/src/modules/application/qc/handover/handover.service.ts.
- Modify: apps/api/src/modules/application/qc/handover/handover.controller.ts.
- Modify: apps/api/src/modules/application/qc/handover/handover.route.ts.
- Create: apps/api/src/test/qc/handover/handover.receive.test.ts.
- Create: apps/api/src/test/qc/handover/handover.print.test.ts.

- [ ] **Langkah 1:** Tulis RED receive sebelum approved, receipt ganda, qty fisik tidak sesuai, dan kegagalan sisi stok RM. Tambahkan RED transfer dan reverse dua sisi (R1-F3, R2-F5) dengan jam server tetap: satu sisi gagal guard saldo ledger pada periode server, misalnya RM GOOD tujuan sudah dipakai sebelum reverse. Sisi lain, alokasi, status handover, dan audit tidak berubah.

- [ ] **Langkah 2:** Implementasikan konfirmasi penuh sesuai revision dalam satu transaksi. Debit QC GOOD/lot, credit RM GOOD, konsumsi alokasi, serta simpan pelaksana, movement, dan audit.

- [ ] **Langkah 3:** Jika fisik berbeda, tolak konfirmasi. Dokumen direvisi dan disetujui ulang; penyerahan parsial memakai dokumen berbeda.

- [ ] **Langkah 4:** Implementasikan reverse transfer penuh setelah petugas mengonfirmasi pengembalian fisik lot terkait, dengan saldo serta dependensi RM yang cukup. Reverse tidak membuka sisa supplier PO.

- [ ] **Langkah 5:** Implementasikan GET print-data sesuai read+print permission dengan seluruh referensi dan actor server. Jangan mengklaim GET sebagai bukti cetak fisik.

**Verification:**
- Cwd apps/api: bun test --serial src/test/qc/handover/handover.receive.test.ts src/test/qc/handover/handover.print.test.ts → RED lalu GREEN.
- QC-18/QC-19/QC-21/QC-22/QC-23/QC-25: transfer dua sisi tepat sekali dan print sesuai revision.

**Checkpoint:** Commit: feat(qc): receive approved handovers into RM stock.

### TASK Q12: Attachment QC dan keamanan akses dokumen

**REQUIRED SKILL:** `backend-service`, `backend-controller-routes`, `backend-type-safety`, `backend-testing`, `rbac-permissions`

**Dependensi:** Q04/Q07/Q09 mempunyai model pemilik; reuse S03 document-file.

**Files:**
- Create: apps/api/src/modules/application/qc/attachment/attachment.schema.ts.
- Create: apps/api/src/modules/application/qc/attachment/attachment.service.ts.
- Create: apps/api/src/modules/application/qc/attachment/attachment.controller.ts.
- Create: apps/api/src/modules/application/qc/attachment/attachment.route.ts.
- Modify: apps/api/src/modules/application/qc/qc.route.ts.
- Create: apps/api/src/test/qc/attachment/attachment.service.test.ts.
- Create: apps/api/src/test/qc/attachment/attachment.routes.test.ts.

- [ ] **Langkah 1:** Tulis RED owner whitelist, pemilik berbeda, MIME palsu, kosong/oversize, batas 30, serta akses tanpa permission kategori.

- [ ] **Langkah 2:** Implementasikan upload/download/delete berdasarkan owner dengan FK terverifikasi dan permission dokumen. File optional tidak menghalangi posting bisnis.

- [ ] **Langkah 3:** Reuse helper MIME dan S3. Upload di luar lock panjang; re-check owner/version/limit sebelum metadata commit; hapus orphan saat gagal.

- [ ] **Langkah 4:** Simpan tombstone dan audit pada penghapusan. Attachment tidak mengubah approval revision kuantitas, tetapi version aggregate bertambah.

- [ ] **Langkah 5:** Uji signed URL hanya untuk pengguna yang boleh membaca dokumen. Jangan mengekspos file_key internal atau menerima owner_id bebas.

**Verification:**
- Cwd apps/api: bun test --serial src/test/qc/attachment → RED lalu GREEN.
- QC-23/QC-24: event attachment tercatat dan dokumen lintas scope tidak bocor.

**Checkpoint:** Commit: feat(qc): attach evidence to QC documents.

### TASK Q12R: Penutupan track BE — security checkpoint, continuation, dan review lintas agent

**REQUIRED SKILL:** `backend-security-review`, `backend-testing`, `backend-code-review`, `receiving-code-review`

**Dependensi:** Q03–Q12 selesai pada track BE. Task ini wajib jika executor orchestrated-pipeline (R1-F2).

**Files:**
- Create: docs/superpowers/reviews/2026-10-19-qc-incoming-be-security-evidence.md (satu-satunya path docs/superpowers milik worker BE).
- Create oleh coordinator: docs/superpowers/reviews/2026-10-19-qc-incoming-code-be-review-r<n>.md.

- [ ] **Langkah 1:** Worker BE menjalankan backend-security-review pada Q03–Q12. Worker menulis setiap finding dan usulan fix ke evidence file, commit, lalu berhenti dengan Outcome: checkpoint. Worker tidak memperbaiki finding pada launch ini.

- [ ] **Langkah 2:** Coordinator mendisposisi setiap finding melalui receiving-code-review dan mencatat disposition pada evidence file.

- [ ] **Langkah 3:** Continuation launch: worker BE menerapkan fix yang diterima, menjalankan final testing gate BE, lalu backend-code-review. Launch berakhir dengan Outcome: succeeded.

- [ ] **Langkah 4:** Coordinator menjalankan review lintas agent code-be pada git diff <contract SHA>..<HEAD track BE> sampai APPROVED atau cap. Fix review dikirim ke worker BE dengan ownership terbatas pada file temuan.

**Verification:**
- Cwd apps/api: bun run gate; bun test --serial src/test/qc src/test/purchase src/test/forecast/rm src/test/warehouse src/test/inventory → lulus pada HEAD track BE, kecuali baseline #113/#139 yang tercatat di Q00.
- Evidence file berisi finding, disposition, dan status fix. Review code-be APPROVED, atau sisa temuan hanya low dan tercatat sebagai risiko diterima.

**Checkpoint:** Track BE settled. Catat HEAD track BE dan file review pada plan.

### TASK Q13: Frontend transport, queryOptions, dan action hooks QC

**REQUIRED SKILL:** `frontend-schema-dto`, `frontend-service`, `frontend-query-hooks`, `frontend-type-safety`, `frontend-testing`, `frontend-ui-design`

**Dependensi:** Q02 shared handoff; tidak menunggu Q04–Q12 hidup.

**Files:**
- Create: apps/web/src/features/qc/incoming/incoming.service.ts.
- Create: apps/web/src/features/qc/incoming/incoming.queries.ts.
- Create: apps/web/src/features/qc/incoming/use.incoming.ts.
- Create: apps/web/src/features/qc/issue/issue.service.ts.
- Create: apps/web/src/features/qc/issue/issue.queries.ts.
- Create: apps/web/src/features/qc/issue/use.issue.ts.
- Create: apps/web/src/features/qc/handover/handover.service.ts.
- Create: apps/web/src/features/qc/handover/handover.queries.ts.
- Create: apps/web/src/features/qc/handover/use.handover.ts.
- Create: apps/web/src/features/qc/attachment/attachment.service.ts.
- Create: apps/web/src/features/qc/attachment/use.attachment.ts.
- Create: apps/web/src/test/qc/incoming/incoming.service.test.ts.
- Create: apps/web/src/test/qc/incoming/use.incoming.test.tsx.
- Create: apps/web/src/test/qc/issue/issue.service.test.ts.
- Create: apps/web/src/test/qc/issue/use.issue.test.tsx.
- Create: apps/web/src/test/qc/handover/handover.service.test.ts.
- Create: apps/web/src/test/qc/handover/use.handover.test.tsx.
- Create: apps/web/src/test/qc/attachment/attachment.service.test.ts.
- Create: apps/web/src/features/qc/attachment/components/attachment-list.tsx.
- Create: apps/web/src/features/qc/attachment/components/attachment-upload-dialog.tsx.
- Create: apps/web/src/features/qc/attachment/components/attachment-delete-dialog.tsx.

- [ ] **Langkah 1:** Tulis RED method/path/body untuk seluruh operation matrix, version, idempotency, multipart, error, dan inactive detail query.

- [ ] **Langkah 2:** Implementasikan exported apiFetch services dengan return DTO eksplisit. Jangan memakai axios, createServerFn CRUD, atau schema lokal wire.

- [ ] **Langkah 3:** Definisikan queryOptions dan hook concern READ/WRITE/ACTION/TableState/QueryWrapper. Factory dipakai loader dan hook.

- [ ] **Langkah 4:** Tambahkan invalidasi sesuai mutation. Bangun komponen attachment shadcn yang memakai hook scope ini untuk reuse Incoming/issue/handover; komponen tidak membuat request ad-hoc.

- [ ] **Langkah 5:** Uji key tetap pada retry payload sama dan key baru untuk aksi baru. Uji reload saat 409 serta konversi angka.

**Verification:**
- Cwd apps/web: bunx vitest run src/test/qc → RED lalu GREEN untuk service/hook.
- Cwd apps/web: bun run typecheck → semua DTO sesuai shared Q02.
- QC-22/QC-24: tidak ada duplicate query atau retry yang menghasilkan aksi baru.

**Checkpoint:** Commit: feat(web): add QC data and mutation flows.

### TASK Q14: UI Incoming, count, keputusan, dan PO Open

**REQUIRED SKILL:** `frontend-ui-design`, `frontend-type-safety`, `rbac-permissions`

**Dependensi:** Q13; Q04–Q08 dibutuhkan untuk integration proof.

**Files:**
- Create: apps/web/src/app/(application)/qc/incoming/index.tsx.
- Create: apps/web/src/app/(application)/qc/incoming/$slug/index.tsx.
- Create: apps/web/src/features/qc/incoming/components/index.tsx.
- Create: apps/web/src/features/qc/incoming/components/incoming-detail.tsx.
- Create: apps/web/src/features/qc/incoming/components/incoming-create-dialog.tsx.
- Create: apps/web/src/features/qc/incoming/components/incoming-receive-dialog.tsx.
- Create: apps/web/src/features/qc/incoming/components/incoming-count-dialog.tsx.
- Create: apps/web/src/features/qc/incoming/components/incoming-decision-dialog.tsx.
- Modify: apps/web/src/features/purchase/po/components/po-detail.tsx.
- Modify: apps/web/src/features/purchase/po/components/po-receipt-history.tsx.
- Modify: apps/web/src/features/purchase/po/components/po-item-view-table.tsx.
- Modify: apps/web/src/features/purchase/po/components/po-list-table.tsx.
- Modify: apps/web/src/features/purchase/po/components/index.tsx.
- Modify: apps/web/src/features/purchase/po/po-permissions.ts.
- Modify: apps/web/src/components/layout/sidebar.config.ts.

- [ ] **Langkah 1:** Bangun daftar/detail per lot dengan PO/SJ, kondisi, status pemeriksaan, jumlah issue, pinjaman, dan penyerahan yang terpisah.

- [ ] **Langkah 2:** Ganti aksi operasional baru Catat Penerimaan langsung dengan Catat Kedatangan. Tampilkan sisa supplier dan jumlah dalam QC pada PO Open.

- [ ] **Langkah 3:** Bangun centang sesuai SJ untuk count dan input aktual/alasan untuk selisih. Form keputusan cukup jumlah GOOD/REJECT serta sisa HOLD.

- [ ] **Langkah 4:** Gunakan route loader, validateSearch, guard, Can, dan sidebar registry. User tanpa permission kategori tidak melihat data terkait.

- [ ] **Langkah 5:** Verifikasi 100/60 parsial, 100 ke 98, lot lain tetap berjalan, state conflict, serta responsive/keyboard. Hindari master parameter uji atau QC FG.

**Verification:**
- Cwd apps/web: bun run check → lulus.
- QC-01–QC-09/QC-20/QC-24/QC-25 melalui UIT Q17 dengan Network proof.
- Existing PO component tests dipertahankan; hanya ubah assertion yang memang berubah akibat alur baru.

**Checkpoint:** Commit: feat(web): add QC incoming and supplier shortage screens.

### TASK Q15: UI Goods Issue dan peminjaman

**REQUIRED SKILL:** `frontend-ui-design`, `frontend-type-safety`, `rbac-permissions`

**Dependensi:** Q13; Q07/Q12 tersedia untuk integrasi.

**Files:**
- Create: apps/web/src/app/(application)/qc/issue/index.tsx.
- Create: apps/web/src/app/(application)/qc/issue/$slug/index.tsx.
- Create: apps/web/src/features/qc/issue/components/index.tsx.
- Create: apps/web/src/features/qc/issue/components/issue-detail.tsx.
- Create: apps/web/src/features/qc/issue/components/issue-dialog.tsx.
- Create: apps/web/src/features/qc/issue/components/issue-return-dialog.tsx.
- Create: apps/web/src/features/qc/issue/components/issue-settlement-dialog.tsx.
- Modify: apps/web/src/components/layout/sidebar.config.ts.

- [ ] **Langkah 1:** Bangun pilihan tujuan dan type permanen/pinjaman terpisah. Tampilkan penerima, penguasaan barang, jumlah, serta due date pinjaman.

- [ ] **Langkah 2:** Tampilkan issued/returned/settled/outstanding per lot dan event log. Pengembalian dapat bertahap.

- [ ] **Langkah 3:** Bangun aksi return, settlement beralasan, dan reverse sesuai permission serta dependency dari server.

- [ ] **Langkah 4:** Gunakan attachment helper UI yang sama bila dipakai pada beberapa form. Hindari komponen yang menggandakan logic service.

- [ ] **Langkah 5:** Verifikasi saldo QC turun tanpa sisa supplier baru; settlement tidak mendebit dua kali. Approval tidak menjadi langkah wajib.

**Verification:**
- Cwd apps/web: bun run check → lulus.
- QC-10/QC-11/QC-12/QC-13/QC-23/QC-24 melalui UIT Q17.

**Checkpoint:** Commit: feat(web): track QC consumption and loan custody.

### TASK Q16: UI approval, penyerahan, penerimaan, dan print

**REQUIRED SKILL:** `frontend-ui-design`, `frontend-type-safety`, `rbac-permissions`, `frontend-testing`

**Dependensi:** Q13; Q09–Q12 tersedia untuk integrasi.

**Files:**
- Create: apps/web/src/app/(application)/qc/handover/index.tsx.
- Create: apps/web/src/app/(application)/qc/handover/$slug/index.tsx.
- Create: apps/web/src/features/qc/handover/components/index.tsx.
- Create: apps/web/src/features/qc/handover/components/handover-detail.tsx.
- Create: apps/web/src/features/qc/handover/components/handover-editor.tsx.
- Create: apps/web/src/features/qc/handover/components/handover-approval-dialog.tsx.
- Create: apps/web/src/features/qc/handover/components/handover-receive-dialog.tsx.
- Create: apps/web/src/features/qc/handover/components/handover-print.ts.
- Modify: apps/web/src/lib/utils/print-report.ts.
- Modify: apps/web/src/test/lib/print-report.test.ts.
- Create: apps/web/src/test/qc/handover/handover-print.test.ts.
- Modify: apps/web/src/components/layout/sidebar.config.ts.

- [ ] **Langkah 1:** Bangun draft pemilihan lot GOOD dan tujuan sesuai PO. Tampilkan jumlah bebas serta alokasi dokumen.

- [ ] **Langkah 2:** Tampilkan antrean approval tahap QC/RM dan histori revision; hide tombol tidak berwenang tetapi tetap tangani penolakan server.

- [ ] **Langkah 3:** Pisahkan aksi approval dan penerimaan fisik. Jika jumlah berbeda, arahkan revisi dokumen dan approval ulang.

- [ ] **Langkah 4:** Tambahkan renderDocumentPrintHtml bertipe pada util print kanonis tanpa mengubah renderCanonicalPrintHtml lama. Adapter handover-print mengirim metadata, item, watermark, serta lima posisi TTD; CSS grayscale tetap pada util yang diizinkan DS-P01.

- [ ] **Langkah 5:** Uji helper print untuk escaping dan revision/status; verifikasi pagination serta TTD secara visual, termasuk dokumen beberapa halaman.

**Verification:**
- Cwd apps/web: bunx vitest run src/test/qc/handover/handover-print.test.ts src/test/lib/print-report.test.ts → RED lalu GREEN untuk escaping/data dan kompatibilitas print lama.
- Cwd apps/web: bun run check → lulus.
- QC-15–QC-19/QC-24 dibuktikan pada UIT Q17; print tidak menampilkan TTD otomatis.

**Checkpoint:** Commit: feat(web): approve receive and print QC handovers.

### TASK Q16R: Penutupan track FE — security checkpoint, continuation, dan review lintas agent

**REQUIRED SKILL:** `frontend-security-review`, `frontend-testing`, `frontend-code-review`, `receiving-code-review`

**Dependensi:** Q13–Q16 selesai pada track FE. Task ini wajib jika executor orchestrated-pipeline (R1-F2).

**Files:**
- Create: docs/superpowers/reviews/2026-10-19-qc-incoming-fe-security-evidence.md (satu-satunya path docs/superpowers milik worker FE).
- Create oleh coordinator: docs/superpowers/reviews/2026-10-19-qc-incoming-code-fe-review-r<n>.md.

- [ ] **Langkah 1:** Worker FE menjalankan frontend-security-review pada Q13–Q16. Worker menulis finding dan usulan fix ke evidence file, commit, lalu berhenti dengan Outcome: checkpoint.

- [ ] **Langkah 2:** Coordinator mendisposisi setiap finding melalui receiving-code-review.

- [ ] **Langkah 3:** Continuation launch: worker FE menerapkan fix yang diterima, menjalankan logic gate FE dan test komponen yang ada, lalu frontend-code-review. Launch berakhir dengan Outcome: succeeded.

- [ ] **Langkah 4:** Coordinator menjalankan review lintas agent code-fe pada diff track FE sampai APPROVED atau cap.

**Verification:**
- Cwd apps/web: bun run gate; bun run test:ui → lulus pada HEAD track FE.
- Evidence file lengkap. Review code-fe APPROVED, atau sisa temuan hanya low dan tercatat sebagai risiko diterima.

**Checkpoint:** Track FE settled. Catat HEAD track FE dan file review pada plan.

### TASK Q17: Dokumentasi actual, UIT, integrasi, dan review

**REQUIRED SKILL:** `module-documentation`, `backend-security-review`, `frontend-security-review`, `backend-code-review`, `frontend-code-review`, `requesting-code-review`

**Dependensi:** Q12R dan Q16R settled, lalu jalur backend dan frontend terintegrasi. Untuk mode lain, ikuti checkpoint review pada mode.

**Files:**
- Create: apps/api/docs/application/qc/incoming/README.md.
- Create: apps/api/docs/application/qc/incoming/frontend-integration.md.
- Create: apps/api/docs/application/qc/issue/README.md.
- Create: apps/api/docs/application/qc/issue/frontend-integration.md.
- Create: apps/api/docs/application/qc/handover/README.md.
- Create: apps/api/docs/application/qc/handover/frontend-integration.md.
- Create: apps/api/docs/application/qc/attachment/README.md.
- Create: apps/api/docs/application/qc/attachment/frontend-integration.md.
- Create: docs/testing/qc-incoming-fe-uit.md.
- Modify: apps/api/docs/postman/erp-flamboyan.postman_collection.json.
- Modify: apps/api/docs/DATABASE.md.
- Modify: docs/App/purchase/PRD.md.
- Modify: docs/App/purchase/business-flow.md.
- Modify: docs/product-context.md.
- Modify: docs/superpowers/reviews/2026-10-16-qc-incoming-verification.md.

- [ ] **Langkah 1:** Lengkapi API README dan frontend-integration dari Zod/model/controller/service/hook aktual. Jangan mengutip target kontrak sebagai source implementasi.

- [ ] **Langkah 2:** Upsert collection QC dan uji real response terhadap ResponseSchema.safeParse. Update domain docs untuk penerimaan QC, count correction, legacy missing, dan batas supplier reject.

- [ ] **Langkah 3:** Siapkan UIT dengan actor/permission/fixture, tindakan, expected UI/API, Network, viewport, cleanup, dan risiko mutasi. Cakup QC-01–QC-25 dalam satu matriks.

- [ ] **Langkah 4:** Jalankan review lintas agent whole-branch sesudah integrasi sampai APPROVED atau cap. Review per track sudah selesai di Q12R/Q16R. Catat finding, disposition, fixes, serta evidence marker check:security.

- [ ] **Langkah 5:** Jalankan verifikasi browser hanya sesuai otorisasi dan skill pada waktu eksekusi. Jika tidak tersedia, catat kasus yang belum terbukti dan jangan klaim UAT selesai.

**Verification:**
- Cwd apps/api: bun run postman:validate → collection valid.
- Cwd apps/api: bun test --serial src/test/qc → seluruh service/route QC lulus.
- Cwd root: bun run check:security → scan dan evidence marker lulus.
- Semua acceptance mempunyai hasil, evidence, dan owner; blocker review tidak dibiarkan terbuka.

**Checkpoint:** Commit: docs(qc): document incoming custody and handover integration.

### TASK Q18: Gate akhir, cutover PO, dan serah terima implementasi

**REQUIRED SKILL:** `verification-before-completion`, `finishing-a-development-branch`

**Dependensi:** Q17 selesai; seluruh perbaikan terverifikasi.

**Files:**
- Create: docs/superpowers/reviews/2026-10-16-qc-incoming-cutover.md.
- Modify: docs/superpowers/reviews/2026-10-16-qc-incoming-verification.md.

- [ ] **Langkah 1:** Uji skenario PO 100, receive awal 100, count 98, dan susulan 2. Lanjutkan dengan sampling, pinjaman/return, keputusan lot, approval, dan penerimaan RM.

- [ ] **Langkah 2:** Rekonsiliasi accepted_actual terhadap saldo QC, pemakaian permanen, outstanding loan, serta handover RM. Cocokkan supplier coverage secara terpisah.

- [ ] **Langkah 3:** Susun cutover semua kategori PO: histori tetap terbaca, receipt baru melalui QC, role gudang benar, dan saldo lama sudah diverifikasi.

- [ ] **Langkah 4:** Jalankan broad gate sekali setelah kode stabil. Simpan SHA, command, exit, target test, visual evidence, dan runner yang sudah dilepas.

- [ ] **Langkah 5:** Siapkan PR ke main atau target eksplisit yang diverifikasi. Rekam CI aktual dan batas kesiapan; jangan menganggap plan approval sebagai izin deploy.

**Verification:**
- Cwd packages/shared: bun run gate → lulus.
- Cwd apps/api: bun run gate; bun run test; bun run test:migration → masing-masing lulus.
- Cwd apps/web: bun run gate; bun run test:ui; bun run build → masing-masing lulus.
- Cwd root: bun run check:workflow; bun run check:parity; bun run check:security; git diff --check → lulus.
- CI current commit, review closure, dan UIT yang diwajibkan repository menjadi syarat delivery.

**Checkpoint:** Commit final setelah evidence lengkap. Jalankan finishing-a-development-branch pada range fondasi dan QC yang benar.

## Matriks cakupan acceptance

| Acceptance | Task utama |
| --- | --- |
| QC-01 | Q04, Q14 |
| QC-02/QC-03/QC-04 | Q05, Q14 |
| QC-05/QC-06/QC-07 | Q03, Q06 |
| QC-08/QC-09 | Q08, Q14 |
| QC-10 | Q07 |
| QC-11/QC-12/QC-13 | Q07, Q15 |
| QC-14 | Q04, Q07, Q09 |
| QC-15/QC-16 | Q10 |
| QC-17 | Q09, Q10 |
| QC-18 | Q11, Q16 |
| QC-19 | Q11, Q16 |
| QC-20 | Q03, Q08 |
| QC-21 | Q06, Q11, Stock S03 |
| QC-22/QC-23/QC-24 | Seluruh mutation terkait; integrasi Q17 |
| QC-25 | Stock S04, Q05, Q08, Q11 |
| Bukti end-to-end | Q17, Q18 |

## Risiko dan batas yang harus dipertahankan

- Gudang QC GOOD tetap bukan stok operasional tersedia.
- Sampel yang habis berbeda dari kekurangan supplier.
- Loan yang keluar tetap mempunyai kewajiban kembali atau penyelesaian.
- Penolakan kualitas tidak otomatis membuat penggantian supplier.
- FG reject memakai plan stok; tidak ada QC FG.
- Histori missing legacy tidak ditulis ulang.
- Tidak ada IN_TRANSIT baseline; handover mengasumsikan serah terima langsung.
- Forecast tidak diberi algoritme baru yang menghitung HOLD sebagai stok tersedia.
- Tidak ada gambar TTD otomatis, Manufacture, Prodev, atau integrasi Bea Cukai.

## Status evidence saat plan ditulis

Spec telah disetujui. Kontrak target dan plan tersedia untuk review.
Tidak ada kode aplikasi atau database yang diubah oleh pekerjaan perencanaan ini.
Semua command runtime di atas merupakan gate eksekusi, bukan hasil test sesi perencanaan.
