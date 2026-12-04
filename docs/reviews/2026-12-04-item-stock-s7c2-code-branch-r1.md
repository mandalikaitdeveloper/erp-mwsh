# CODE review whole branch r1 — item stock S7c2

Reviewed commit: b1f798387 (feature/item-stock-s7c2, both tracks merged; diff a997d53ae..b1f798387 -- apps packages, 106 files)
Reviewer: Codex CLI gpt-6-luna, effort high, `codex exec -s read-only`, 5 integration slices in parallel (W1 contract, W2 opname routes ↔ web, W3 transfer hold and freeze ↔ web, W4 Warehouse detail, item Trash, my-tasks, W5 fe delta after r4), detached worktree item-stock-s7c2-review-be (`git status` clean after)
Coordinated by: QA (Mikael; QA in this session, user 2026-12-04)
Verdict: REVISE (1 medium). W1, W2, W3, W5 APPROVED.

## Dispositions (QA, 2026-12-04)

| Finding | Sev | Disposition |
|---|---|---|
| W4-F1 item Trash on the RM and FG screens hides 409 `ITEM_HAS_ACTIVE_OPNAME` and `ITEM_HAS_ACTIVE_TRANSFER` behind a generic retry text | medium | accepted: show the server reason for both codes without "Coba lagi"; the transfer code is from S7c1, fixed here too (user: fix pre-existing items on this branch) |

## Raw replies


### W1

Verdict: APPROVED  
Summary: [Certain] HEAD cocok dengan `b1f798387`. Migrasi, skema bersama, dokumentasi S7c2, serta pemetaan backend dan pemanggilan frontend yang diperiksa selaras; tidak ada temuan.

Findings:
- None

Coverage: Memeriksa migrasi S7c2, model Prisma opname dan movement, skema bersama stock-opname/transfer/next-step/warehouse, dokumentasi `data.md` dan `api.md`, serta route dan pemetaan backend yang terkait. Mencocokkan metode dan endpoint frontend stock-opname dengan kontrak dan route backend.

Limitations: Tidak menjalankan tes atau gate sesuai instruksi; mengandalkan laporan bahwa pemeriksaan penulis lulus.

### W2

Verdict: APPROVED  
Summary: **[Certain]** HEAD cocok dengan `b1f798387`. Tidak ditemukan mismatch antara rute/controller Stock Opname, service/hook frontend, dan kontrak respons yang dipakai layar.

Findings:
- None.

Coverage: Rute plan, count, dan decision; controller terkait; method, path, validator, permission, `forbidActAs`, dan body limit; pemanggilan service/hook frontend, query/body, serta field respons yang dipakai layar.  
Limitations: Tidak menjalankan gate atau test, sesuai instruksi.

### W3

Verdict: APPROVED  
Summary: **[Certain]** HEAD cocok dengan `b1f798387`. Tidak ditemukan mismatch pada alur hold/freeze transfer atau penanganan `STOCK_WAREHOUSE_FROZEN` di UI item stock.

Findings: None

Coverage: Membandingkan kontrak respons, logika backend transfer, badge dan alert detail, filter langkah dan tombol per bagian; memeriksa route method, `validate(...)`, permission key, serta penanganan error adjust, reject, reversal, dan import.

Limitations: Pemeriksaan statis saja. Tidak menjalankan tes atau gate, sesuai instruksi.

### W4

Verdict: REVISE  
Summary: **[Certain]** Detail Gudang, kontrak `active_opname`, rute, hitungan `my_tasks`, badge, dan invalidasinya cocok. Guard Trash mengembalikan alasan spesifik, tetapi layar item menggantinya dengan pesan umum yang menyarankan pengguna mencoba lagi.

Findings:
- id: F1
  severity: medium
  rule: -
  path: apps/web/src/features/item/rm/use.rm.ts:110
  evidence: Backend mengirim 409 `ITEM_HAS_ACTIVE_TRANSFER` atau `ITEM_HAS_ACTIVE_OPNAME` beserta alasan di [item-trash.shared.ts](/Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/item-stock-s7c2-review-be/apps/api/src/modules/application/item/shared/item-trash.shared.ts:38) dan [baris 64](/Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/item-stock-s7c2-review-be/apps/api/src/modules/application/item/shared/item-trash.shared.ts:64). FE RM selalu menampilkan “Bahan baku belum dipindah ke Sampah. Coba lagi.”; FE FG juga mengganti alasan itu dengan pesan umum di [use.fg.ts:119](/Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/item-stock-s7c2-review-be/apps/web/src/features/item/fg/use.fg.ts:119). Akibatnya, pengguna tidak tahu bahwa transfer atau opname aktif menghalangi pemindahan item ke Sampah.
  fix: Tangani kedua kode guard pada aksi Trash RM dan FG, lalu tampilkan alasan yang sesuai tanpa pesan “Coba lagi”.

Coverage: Memeriksa target diff dan bukti terkait `active_opname`, route dan respons detail Gudang, guard Trash, filter hitungan opname dan transfer, layanan count FE, badge sidebar, serta invalidasi mutasi. Tidak menemukan mismatch pada area integrasi tersebut.
Limitations: Tidak menjalankan tes atau gate sesuai instruksi. Verifikasi runtime terhadap database tidak dilakukan; review ini berbasis kode dan bukti author bahwa gate serta tes lulus.

### W5

Verdict: APPROVED
Summary: [Certain] Tidak ditemukan mismatch integrasi pada kontrak stock opname, route backend, dan pemanggil frontend yang diperiksa. Delta FE setelah review r4 hanya memindahkan tampilan loading/not-found dan memperkuat fixture invalidasi; perilakunya tetap sama.

Findings: None

Coverage: Memastikan HEAD `b1f798387`; meninjau tiga file pada delta FE r4→HEAD; mencocokkan kontrak, method, validasi, permission, dan field respons endpoint stock opname; memeriksa field transfer `held`, `frozen_sides`, dan `shortage_qty` terhadap pemetaan backend.
Limitations: Tidak menjalankan tes atau gate sesuai instruksi. Review ini berfokus pada integrasi lintas track dan delta W5, bukan mengulang seluruh review tiap track.
