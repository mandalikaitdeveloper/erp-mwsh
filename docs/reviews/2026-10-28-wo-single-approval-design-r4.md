# Design review r4 — wo-single-approval

Reviewed commit: b2549bc5 · Reviewer: codex-cli 0.163.0 · Model: gpt-6-luna · Effort: high · Mode: read-only

Verdict: REVISE  
Summary: [Certain] Tiga temuan medium masih terbuka. R1–R3 dispositions utama sudah tercermin di dokumen target.

Findings:
- id: F1
  severity: medium
  rule: D14
  path: docs/modules/purchase/wo-single-approval/flow.md:64-69
  evidence: Flow menyatakan perubahan reservasi PO lain memakai lock WO yang sama. Jalur cancel saat ini mengunci PO dan item, lalu mengubah `po_work_order_allocations.cancelled_qty` tanpa lock WO (`apps/api/src/modules/application/purchase/po/po.service.ts:1507-1520,1632-1642`). Skenario: gate membaca reservasi 30 dan open quantity 70; cancel melepas 30 setelah pembacaan; PO berjumlah 70 lolos tanpa alasan walau open quantity saat commit menjadi 100.
  fix: Kunci semua WO terdampak saat cancel mengubah alokasi, dengan urutan lock tetap. Atau rancang serialisasi reservasi lain. Pastikan AC15 menguji lock yang benar.
- id: F2
  severity: medium
  rule: D12
  path: docs/modules/purchase/wo-single-approval/README.md:82; docs/modules/purchase/wo-single-approval/flow.md:51-55
  evidence: Auto-publish menetapkan `auto_published` dan `decided_by`, tetapi tidak menetapkan `decision` atau `decided_at`. `PurchaseApproval.decision` default ke `PENDING` (`apps/api/prisma/schema.prisma:1415-1417`); submit biasa membuat row tanpa keputusan (`approval.service.ts:93-100`). Keadaan row setelah publish langsung ke `ORDERED` belum ditentukan.
  fix: Tetapkan nilai `decision` dan `decided_at` untuk auto-publish; tambah pemeriksaan AC4 untuk keputusan row dan pastikan inbox mengecualikannya.
- id: F3
  severity: medium
  rule: H01
  path: docs/modules/purchase/wo-single-approval/README.md:98; docs/modules/purchase/wo-single-approval/api.md:7,20-24
  evidence: AC3 meminta row luar kategori “gagal dengan 403”, tetapi kontrak menetapkan bulk selalu merespons 200 setelah schema valid dan tiap row hanya punya `status`, `code`, `message`, serta `work_order`. Tidak ada status HTTP per row; acceptance criteria bertentangan dengan kontrak yang dapat diuji.
  fix: Ubah AC3 agar mengharuskan `FAILED` dengan `NOT_IN_SCOPE`, atau tambahkan dan definisikan field status per row.

Coverage: Commit `b2549bc5`; `AGENTS.md`, `CLAUDE.md`, `docs/product-context.md`; lima dokumen target; approval hierarchy README; legacy business-flow §§2, 4, 5, 6; laporan review r1–r3; katalog aturan backend dan frontend; klaim Codebase findings pada Prisma schema, RM Work Order helper, candidate route/service, approval service, PO service, amend route, shared PO schema, dan permission registry.  
Limitations: Tidak menjalankan test atau gate sesuai instruksi. CodeGraph MCP tidak tersedia dan CLI menolak `explore`; path bukti yang diminta diperiksa langsung.

## Dispositions

- F1 accepted, wider than reported: remainder cancel (`po.service.ts:1507-1642`), draft replace (`:1834-1840`), and draft delete (`deleted-draft.service.ts:150`) change allocations without a WO lock. New BR12: every allocation writer locks the WO rows `FOR UPDATE` in id order after the PO row; AC15 has one held-lock race test per writer.
- F2 accepted: auto-publish writes `decision = APPROVED` and `decided_at`; AC4 checks them and that the inbox excludes the row.
- F3 accepted: AC3 expects `status = FAILED`, `code = NOT_IN_SCOPE`.
