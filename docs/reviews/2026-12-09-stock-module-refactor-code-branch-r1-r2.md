# CODE review r1–r2 — whole branch (stock module refactor, O7)

Stage: CODE · Branch: `bugfix/sop-gate-gaps` · Reviewer: codex:gpt-6-luna, effort medium · Transport: `cli` row, detached review worktree; no file changed
Scope: the integration that no track review could see — cross-track contract (frontend calls vs backend routes), web routes and links, records and Postman, end state of the gates. Track scopes were reviewed and APPROVED earlier (contract r1, fe r1–r2, be r1–r2; slice 1 r3).

| Round | Reviewed commit | Verdict | Findings |
|---|---|---|---|
| r1 | `422b52fc4` | REVISE | BR-F1 (medium) |
| r2 | `cdc9d3b0e` (delta `422b52fc4..cdc9d3b0e`) | APPROVED | none |

## Findings and dispositions

- **BR-F1 (medium, cross-track contract)** `apps/api/docs/postman/erp-flamboyan.postman_collection.json:3505`: the request "Stock of one Warehouse" documented the legacy endpoint that T9 removed; its path now serves the item stock tab with another query shape. **Accepted**, fixed in `cdc9d3b0e` by the doc author (request removed; the tab request stays; `postman:validate` exit 0).

## Reviewer replies (verbatim)

### r1
Verdict: REVISE  
Summary: **[Certain]** Semua layanan frontend item stock mengarah ke route backend yang tersedia, dan route outlet tetap menggunakan URL yang diputuskan. Satu request Postman lama memakai parameter sort yang ditolak oleh route tab yang kini menempati URL tersebut.  
Findings: list of {id BR-Fn, severity high|medium|low, rule, path:line, evidence, fix}

- id: BR-F1
  severity: medium
  rule: Cross-track contract; Postman collection must match the active route contract
  path: apps/api/docs/postman/erp-flamboyan.postman_collection.json:3505
  evidence: Request “Stock of one Warehouse” calls `/api/app/warehouse/gudang-jakarta-pusat/stock` with `sortBy=code`. That path now serves the item stock tab, whose `QueryItemStockTabSchema` accepts sort keys from `ITEM_STOCK_TAB_SORT_KEYS`; `code` is not one of them, so validation rejects the request. A separate “Item Stock of one Warehouse (tab Stok)” request at line 5277 uses the tab query shape.
  fix: Remove the obsolete request or update it to the item stock tab request shape and supported sort key.

Coverage: Layanan item stock, tab, dan outlet; mount serta route backend; route dan tautan web; sidebar; URL dalam Postman; path dan keputusan dalam dokumentasi perubahan; entry parity `features/dashboard`; baseline arch backend dan frontend; baseline F002. **[Certain]** `S1_BASELINE`, `SHARED_BASELINE`, serta baseline FA01/FA02/FA05/FA06/FD04 kosong; lima edge ADR 0030 tercatat; F002 berisi 22 hook QC dan 24 hook langsung.  
Limitations: Tidak menjalankan test atau gate sesuai instruksi review. Tidak memeriksa perilaku runtime atau setiap file di luar cakupan integrasi yang diminta.
### r2
Verdict: APPROVED
Summary: BR-F1 ditutup: permintaan “Stock of one Warehouse” sudah dihapus. Delta tidak menambah masalah.
Findings: none
Coverage: Memeriksa `/tmp/sop-audit/br-rev/r2.diff` dan permintaan stok gudang di koleksi Postman. Satu permintaan gudang yang tersisa adalah “Item Stock of one Warehouse (tab Stok)”, sesuai instruksi untuk mempertahankannya.
Limitations: Tidak menjalankan validasi koleksi atau memeriksa bagian branch di luar delta.
Candidate lessons: BR-F1 — when a removed endpoint's path is reused by a moved route, grep the Postman collection for the old request by path, not only by the old prefix. Same class as L327 (list each old behavior); no new lesson.

## Round 3 (delta after the O7 baseline)

frontend-verify found 4 failing tests in `apps/web/src/test/outlet/outlet-list-loaders.test.ts`: the fe r1 fix `7bd0851eb` moved the outlet detail loader to `queryClient.query` (FD05), and the test double recorded only `ensureQueryData` (the worker's full-suite claim was wrong). Fix `c826f688f` (merged `8fcdf5874`); full test:logic 612 files, 6297 tests pass; web gate exit 0. Reviewed delta `27ba8052c..8fcdf5874`:

Verdict: APPROVED  
Summary: [Certain] Keempat perilaku tetap diuji, dan perubahan tidak melemahkan assertion. Test double menjalankan fungsi query outlet info, merekam pembacaan itu, lalu merekam query stock yang terpisah; loader mengikuti FD05.  
Findings: none  
Coverage: Delta `27ba8052c..8fcdf5874`; empat perilaku outlet detail; implementasi loader; FD05; implementasi `recordingQueryClient`.  
Limitations: Tidak menjalankan tes atau gate, sesuai instruksi review. Tidak memeriksa bagian branch di luar delta yang diberikan.