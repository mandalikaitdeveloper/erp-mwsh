# CODE review r2 — forecast and PO Draft audit fixes (branch bugfix/forecast-guards)

Reviewer: Codex CLI `gpt-6.1-sol`, effort low, `codex exec -s read-only`. Reviewed commit: `885321c1` (fix diff `3101f15e..885321c1`). Round 2 of cap 2.

Verdict: REVISE
Summary: [Certain] Perbaikan utama cap RECEIVED, horizon member, total presisi, dan pembulatan pack sesuai skenario ronde 1. Masih ada kebocoran metadata PO lintas kategori, tujuan draft belum selaras, dan bukti concurrency belum lengkap.

Findings:
- id: F1
  severity: medium
  rule: S05, H04
  where: apps/api/src/modules/application/purchase/po/candidates/candidates.service.ts:222
  evidence: Diff mengembalikan `active_po: activePoByRm.get(row.rm_id) ?? null` tanpa filter permission kategori PO. User hanya memiliki read IMPORT; RM preferred IMPORT juga berada pada PO LOCAL aktif. Response membocorkan slug, nomor, status, dan supplier PO LOCAL tersebut.
  fix: Periksa permission kategori PO sebelum mengembalikan metadata; tampilkan penghalang generik bila akses ditolak.

- id: F2
  severity: medium
  rule: "-"
  where: apps/web/src/features/purchase/po/candidates/components/rm-supplier-compare-dialog.tsx:125
  evidence: DRAFT A bulan berjalan memegang RM, lalu supplier sama memiliki DRAFT B lebih baru tanpa RM. `blockedByActivePo` mengizinkan tombol karena supplier cocok, tetapi `addCandidateToDraft` memilih draft terbaru B. Replace B ditolak BR-1 karena RM masih berada pada A. Pesan “Add to PO hanya ke supplier draft tersebut” belum menjamin tujuan benar.
  fix: Pilih draft pemegang RM secara eksplisit pada server; tambahkan tes list → add-to-draft dengan dua draft supplier sama.

- id: F3
  severity: medium
  rule: T01, T07
  where: apps/api/src/test/forecast/rm/rm-planning.mutation.test.ts:173
  evidence: Kedua tes baru hanya menguji finalize memegang lock terlebih dahulu. Tidak ada arah writer → finalize atau variasi urutan ID yang diminta BE F6. Poll menerima sembarang waiter database; assertion hanya `outcome.status === "rejected"`, sehingga timeout/deadlock juga memenuhi hasil.
  fix: Identifikasi waiter yang diblokir koneksi finalizer, assert error FINALIZED, dan tambah arah sebaliknya serta variasi urutan ID.

- id: F4
  severity: medium
  rule: D10, S22
  where: apps/api/src/modules/application/purchase/po/candidates/candidates.service.ts:149
  evidence: Query `SELECT wo.id` mengambil seluruh WO terbuka periode, tanpa scope supplier atau limit. Semua ID diteruskan ke `id: { in: ... }` sebelum `take: MAX_CANDIDATES`. Banyak WO kategori lain tetap membebani request bucket kecil; batas 500 tidak membatasi materialisasi ID.
  fix: Gabungkan scope supplier, filter remainder, urutan stabil, dan limit dalam query database sebelum mengembalikan ID.

- id: F5
  severity: low
  rule: G12
  where: packages/shared/src/purchase/po/candidates/candidates.schema.ts:41
  evidence: Field baru mendefinisikan `status: z.string()`; return type helper juga `status: string`. Status PO kehilangan validasi enum meski menentukan izin tombol.
  fix: Gunakan enum PurchaseOrderStatus dari kontrak bersama pada schema dan tipe helper.

Round 1 dispositions:
- BE F1: confirmed fixed — remainder difilter sebelum limit; regresi 500 WO tertutup tersedia. Biaya query baru dicatat F4.
- BE F2: confirmed fixed — RECEIVED dihitung; create, replace, submit, approve memakai helper sama dengan pengecualian PO sendiri.
- BE F3: not fixed — tujuan draft masih dapat berbeda dari PO pemegang RM; lihat F2.
- BE F4: confirmed fixed — coverage memakai horizon member sendiri; cover order tetap dibatasi anchor.
- BE F5: confirmed fixed — `monthlyExact` dipakai untuk total; override tetap menang per bulan.
- BE F6: not fixed — tes satu arah tersedia, tetapi cakupan dan assertion belum memenuhi permintaan; lihat F3.
- FE F1: confirmed fixed — 71.43 tetap 2 pack; regresi pembulatan berulang tersedia.
- FE F2: confirmed fixed — dokumentasi cap sesuai predicate server baru.
- FE F3: confirmed fixed — arahan menaikkan WO teralokasi dihapus.
- FE F4: confirmed fixed — dokumentasi round-once sesuai jalur total baru.
- FE F5: confirmed fixed — disposition dan referensi bukti #8 serta #18 tercantum.

Coverage: Catatan ronde 1, seluruh fix diff, daftar file, plan, dokumen target, katalog aturan BE/FE, dan konteks caller diperiksa. SQL memakai parameter bertag; pengurangan cancelled_qty, pengecualian PO sendiri, override nol, horizon, dan stabilitas pack tidak menunjukkan masalah tambahan. Working tree memiliki perubahan sesudah diff; temuan mengacu pada diff 885321c1. RTK.md tidak tersedia. Tidak menjalankan git, tes, gate, atau perubahan file.
## Dispositions

| Finding | Disposition | Fix |
|---|---|---|
| F1 cross-category PO metadata | fixed | `active_po` shows slug, number, and supplier only when the actor can read that PO category; otherwise `{ slug: null, po_number: null, status, supplier_slug: null }`. Also raised by the automated commit security review. Test: fragrance-only actor sees a redacted LOCAL PO |
| F2 draft target | fixed | add to draft prefers the supplier draft of this month that already holds the RM; test with a newer empty draft (RED on `885321c1`) |
| F3 race tests one-directional | fixed | both directions (finalize first, override first) × both id orders; waiter identified with `pg_blocking_pids`; assertion is a 409 with a named message. The override path under Serializable can answer a 40001 conflict: `isPrismaSerializationError` now maps raw-query P2010 with SQLSTATE 40001/40P01 to the existing 409 (unit test RED first) |
| F4 unbounded id query | fixed | bucket scope, remainder filter, order, and `LIMIT 500` in one SQL query |
| F5 status not an enum | fixed | `z.enum(PurchaseOrderStatus)` in the contract and the helper type; schema test rejects an unknown status |

Cap 2 is reached. The fixes above were not re-reviewed by Codex; they ran through the gates and full suites below and are listed in the PR for the user.
