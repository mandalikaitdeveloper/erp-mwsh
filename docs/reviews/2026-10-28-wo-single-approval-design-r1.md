# Design review r1 — wo-single-approval

Reviewed commit: b29a0122 · Reviewer: codex-cli 0.163.0 · Model: gpt-6-luna · Effort: high · Mode: read-only

Verdict: REVISE  
Summary: [Certain] Lima temuan terbuka; satu menghalangi pengguna memutuskan PO yang masih `PENDING_APPROVAL`. Review hanya mencakup desain; tes dan gate tidak dijalankan sesuai instruksi.

Findings:
- id: F1
  severity: high
  rule: -
  path: docs/modules/purchase/wo-single-approval/ui.md:51
  evidence: UI menyembunyikan kontrol approve dan koreksi saat flag mati, tanpa pengecualian untuk PO pending. BR4 menetapkan PO `PENDING_APPROVAL` tetap dapat diputuskan.
  fix: Tampilkan kontrol dan inbox untuk PO pending. Sembunyikan hanya saat tidak ada PO pending.
- id: F2
  severity: medium
  rule: H01, H06
  path: docs/modules/purchase/wo-single-approval/api.md:13
  evidence: UI dan flow memerlukan pilihan `no_additional_charges` serta `vat_exempt`, tetapi API menyebut draft create/replace tetap “unchanged”. SOP H06 hanya mencatat field endpoint settings, bukan field draft. Klien lama tidak dapat mengirim pilihan yang diwajibkan gate.
  fix: Definisikan field request dan response di `@erp/shared`; jelaskan dampak kompatibilitas dan urutan deploy.
- id: F3
  severity: medium
  rule: D09
  path: docs/modules/purchase/wo-single-approval/flow.md:85
  evidence: Desain memanggil `approveWorkOrderWithClient` untuk setiap row dalam loop. Helper itu menjalankan query periode, lock WO, baca kurs, update WO, dan tulis change row (`rm-work-order.shared.ts:54-75`). Ini query per row, dilarang D09 (`backend-dev-flow/references/rules.md:114`).
  fix: Rancang batching yang memenuhi D09, atau revisi strategi partial failure agar tidak mengulang query per row.
- id: F4
  severity: medium
  rule: D12
  path: docs/modules/purchase/wo-single-approval/flow.md:69
  evidence: Syarat tanggal kirim berbunyi “tidak diset pada PO dan tidak pada setiap line”. Tidak jelas apakah tanggal header cukup, semua line wajib tanggal, atau satu line bertanggal membuat gate lolos. Skema saat ini mengizinkan tanggal PO dan tanggal line secara terpisah.
  fix: Tetapkan aturan fallback yang eksak. Contoh: tanggal header wajib, atau header boleh kosong hanya jika semua line punya tanggal.
- id: F5
  severity: medium
  rule: -
  path: docs/modules/purchase/wo-single-approval/flow.md:29
  evidence: Diagram hanya menunjukkan amend dari `ORDERED`. Legacy mengizinkan amend pada `ORDERED` dan `PARTIALLY_RECEIVED` (`business-flow.md:274`). Perubahan permission tidak menyatakan bahwa amend pada status parsial dihentikan.
  fix: Tambahkan transisi amend untuk `PARTIALLY_RECEIVED`, atau nyatakan perubahan status yang disengaja beserta kriteria penerimaannya.
- id: F6
  severity: low
  rule: J02
  path: docs/modules/purchase/wo-single-approval/README.md:123
  evidence: SOP menyebut J02 sebagai aturan bulk approval dalam request. Katalog backend mendefinisikan J02 sebagai enqueue job setelah commit (`backend-dev-flow/references/rules.md:171`).
  fix: Hapus rujukan J02 atau ganti dengan aturan yang benar-benar mengatur batching dan biaya request.
- id: F7
  severity: low
  rule: -
  path: docs/modules/purchase/wo-single-approval/flow.md:74
  evidence: Flow menyebut flag pilihan baru sebagai nullable boolean. Data menetapkan boolean dengan default `false` (`data.md:9-10`). Nilai null dan false dapat berarti keadaan pilihan berbeda.
  fix: Pilih satu representasi dan jelaskan cara gate membedakan pilihan belum dibuat dari pilihan eksplisit.

Coverage: `AGENTS.md`, `CLAUDE.md`, `docs/product-context.md`; lima file desain; `docs/modules/purchase/README.md`; legacy `business-flow.md` §§2, 4, 5, 6; backend dan frontend rule catalogs; seluruh path Codebase findings yang diminta, termasuk skema Prisma, helper WO, candidate route/service, approval/amend service, shared PO schema, dan permission registry. HEAD cocok dengan commit `b29a0122`.

Limitations: Tidak memeriksa implementasi perubahan karena target hanya dokumen desain. Tidak menjalankan tes atau gate, sesuai instruksi.

## Dispositions

- F1 accepted: `ui.md` keeps approve and correction controls for a pending PO when the flag is off (BR4).
- F2 accepted: `api.md` adds `no_additional_charges` and `vat_exempt` to draft request and response, with the H06 compatibility note.
- F3 accepted: `flow.md` bulk approval is set-based (locked reads, one `UPDATE … FROM unnest`, one `createMany`); SOP row moved to D09. Author also removed an invented `CORRECTION_OPEN` code: the single-row path has no such check (`rm-work-order.shared.ts:47-88`).
- F4 accepted: header `expected_delivery_date` required (new BR10, marked ASSUMPTION for the user).
- F5 accepted: amend stays allowed on `ORDERED` and `PARTIALLY_RECEIVED` (BR7, AC11, state diagram), matching `docs/App/purchase/business-flow.md:274`.
- F6 accepted: J02 reference replaced by D09.
- F7 accepted: flags are non-null booleans with default `false`; `false` = no explicit choice (`flow.md` completeness gate).
