# DESIGN review r1 — warehouse ux-flow

- Reviewed commit: 962817b88
- Reviewer: codex:gpt-6-luna, effort high (Orca worker, detached review worktree
  `/Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/review-warehouse-ui-flow`, run `run_58e2b421b1c9`,
  dispatch `ctx_8344e40bfd2f`, message `msg_192f25ca36f9`)
- Author: claude:claude-opus-5-5
- Round: 1 of cap 5 (Full)

## Reply (verbatim)

Verdict: REVISE
Summary: [Certain] Desain mencakup layar, API, alur, dan data, tetapi satu keputusan locking tidak cocok dengan kode Outlet yang ada. Penguncian Warehouse lebih dahulu memungkinkan deadlock pada dua penyimpanan paralel untuk Outlet yang sama.

Findings:
- id: F1
  severity: high
  rule: D14
  path: docs/modules/warehouse/ux-flow/flow.md
  evidence: Flow.md langkah 1 mengunci baris Warehouse, lalu langkah 4 mengunci Outlet; keputusan D12/D14 di README.md menyatakan urutan sama. Outlet update yang ada mengunci Outlet terlebih dahulu dalam transaksi, lalu mengubah relasi di outlet.service.ts:180-205. Skenario: transaksi A mengunci Warehouse A lalu Outlet O; transaksi B mengunci Warehouse B lalu Outlet O; jika langkah berikutnya masing-masing meminta Warehouse yang dikunci transaksi lain (misalnya penguncian partner/foreign-key saat menulis relasi), urutan lock berlawanan berisiko deadlock. Lebih mendasar, kedua flow tidak benar-benar berbagi urutan lock global.
  fix: Sepakati satu urutan lock global yang dipakai kedua endpoint. Ubah Outlet update agar mengambil lock yang sama sebelum menulis pasokan, atau susun transaksi Detail Gudang agar tidak membalik urutan; revisi AC14/D14 untuk menguji kedua penyimpanan.
- id: F2
  severity: medium
  rule: -
  path: docs/modules/warehouse/ux-flow/README.md:184
  evidence: AC14 menyebut uji service dengan held-lock race. Endpoint Outlet yang ada mengambil Outlet FOR UPDATE sebelum mengganti semua baris outlet_warehouses (outlet.service.ts:180-205), sedangkan flow baru mengunci Warehouse dahulu, lalu Outlet. Klaim “run one after the other” pada flow.md langkah 4 hanya menjelaskan lock Outlet bersama, bukan siklus urutan lock pada setiap transaksi.
  fix: Tambahkan skenario dua transaksi yang eksplisit memverifikasi tidak ada deadlock dan hasil priorities 1..n, lalu selaraskan urutan lock atau nyatakan retry yang ditangani bila deadlock terjadi.

Coverage: HEAD 962817b88; AGENTS.md, CLAUDE.md, docs/product-context.md; seluruh lima dokumen docs/modules/warehouse/ux-flow/; revision notes supply/transfer/stock-opname/access-scope; rules backend/frontend dan docs/DESIGN.md dibaca; diperiksa schema Warehouse/OutletWarehouse dan Outlet supply update, permission registry, model Prisma, SOP decisions, alur transfer/opname serta AC14 dan migrasi constraint. Tidak menjalankan tests atau gates sesuai instruksi.
Limitations: Belum memeriksa setiap komponen frontend dan setiap sumber kode yang dicantumkan secara mendalam; temuan di atas didukung oleh urutan transaksi eksplisit dalam dokumen dan kode outlet.service.ts.

## Dispositions

- F1 (high, D14): **accepted**. The Outlet update locks the Outlet row first (`apps/api/src/modules/application/outlet/outlet.service.ts:180`)
  and its `createMany` into `outlet_warehouses` takes `FOR KEY SHARE` on each named Warehouse (foreign key).
  The design locked the Warehouse `FOR UPDATE` before the Outlet, which conflicts with `FOR KEY SHARE`, so
  T1 (W then O) and T2 (O then KEY SHARE W) can deadlock. Fix: the Detail Gudang save locks the Warehouse
  `FOR SHARE` (compatible with `FOR KEY SHARE`, still blocks the soft delete and the type change that take
  `FOR UPDATE`, `warehouse.service.ts:330`, `:561`); `flow.md` → Lock order states the global order and the
  three cases; README SOP D12/D14 updated.
- F2 (medium): **accepted**. AC14 now has two held-lock cases (Outlet form vs Detail Gudang; Detail Gudang
  vs Detail Gudang) with the expected final priorities and "no deadlock"; AB4 names the lock wait.

Business rules touched: none changed (BR10, BR12 wording unchanged; AC14 and AB4 examples extended).

Candidate lessons: a design that adds a second writer of a link table must name the lock order of the
existing writer, foreign key lock modes included (`FOR KEY SHARE` on insert). Write it as a lesson with
the fix commit if the pattern repeats.
