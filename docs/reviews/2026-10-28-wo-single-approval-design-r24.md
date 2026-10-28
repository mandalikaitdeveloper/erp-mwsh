# Design review r24 — wo-single-approval

Reviewed commit: 46a7a2d0 · Reviewer: codex-cli 0.163.0 · Model: gpt-6.1-sol · Effort: high · Mode: read-only (reviewer changed by the user; exhaustive prompt)

Verdict: REVISE
Summary: [Certain] Lima temuan medium dan enam low masih terbuka pada commit `46a7a2d0`. Perbaikan rollout r23 tertutup; keputusan pengguna dan penolakan r6 tetap dihormati.

Findings:

- id: F1
  severity: medium
  rule: H01, E01
  path: docs/modules/purchase/wo-single-approval/flow.md:66
  evidence: Gate berjalan setelah `assertCommitmentPreconditions`. Helper tersebut sudah melempar 422 `VALIDATION_ERROR` untuk supplier nonaktif (`po.service.ts:1127–1132`). Akibatnya, kondisi `supplier` pada flow:84 tidak mencapai gate dan tidak menghasilkan `PO_INCOMPLETE` beserta missing fields seperti BR5.
  fix: Pisahkan pengambilan lock/data dari validasi kelengkapan. Pertahankan lock WO, lalu kumpulkan kegagalan kelengkapan melalui gate. Tetapkan prioritas error dan AC supplier nonaktif.

- id: F2
  severity: medium
  rule: H01, FD01
  path: docs/modules/purchase/wo-single-approval/ui.md:30
  evidence: UI membutuhkan open WO quantity, tetapi API hanya menambah dua boolean. Response alokasi menyediakan jumlah WO dan alokasi PO ini, tanpa reservasi PO lain (`packages/shared/src/purchase/po/po.schema.ts:310–319`). Pada AC12, WO 100, PO lain 30, PO ini 70: UI tidak dapat membedakannya dari kasus tanpa reservasi lain. Endpoint candidates juga menghilangkan WO yang sudah teralokasi penuh (`candidates.service.ts:199–205`).
  fix: Tetapkan sumber data checklist dan pembanding BR6. Contoh: field open WO quantity atau hasil completeness pada detail, dihitung secara batch. Tambahkan tes UI AC12.

- id: F3
  severity: medium
  rule: H01, H06
  path: docs/modules/purchase/wo-single-approval/api.md:24
  evidence: BR3 dan data.md:48 membutuhkan marker `auto_published` untuk timeline. Perubahan response hanya menyebut `no_additional_charges` dan `vat_exempt`. Kontrak approval sekarang tidak mempunyai marker tersebut dan memakai `.strict()` (`packages/shared/src/purchase/approval/approval.schema.ts:124–136`).
  fix: Definisikan marker wire, sumber datanya, dan mapping timeline. Pilih lokasi yang kompatibel dengan H06; hindari menambah properti pada nested response strict milik klien lama.

- id: F4
  severity: medium
  rule: H04, T02
  path: docs/modules/purchase/wo-single-approval/data.md:16
  evidence: Pernyataan “Only its rule changes” melewatkan jalur baca `manual_reason`. `resolveDetail` tidak memasukkannya ke payload (`po.service.ts:207–215`); mapper juga tidak mengirimnya (`purchase-order.mapper.shared.ts:220–236`). Rekonstruksi item candidate add-to-draft turut menghilangkannya (`candidates.service.ts:443–457`). Alasan tersimpan tidak sampai ke detail/print dan dapat hilang saat draft dibangun ulang.
  fix: Catat gap tersebut dalam Codebase findings dan scope. Wajibkan mapping serta pelestarian alasan pada semua rekonstruksi item. Tambahkan AC save → GET → edit/add candidate → GET → print.

- id: F5
  severity: medium
  rule: H01
  path: docs/modules/purchase/wo-single-approval/api.md:46
  evidence: Tabel menyatakan submit/approve saat ini mengembalikan 400 `PURCHASE_EXCHANGE_RATE_UNAVAILABLE` tanpa snapshot valid. Approval memakai `findMasterRate` dan menerima `null` (`approval.service.ts:196–199`); helper memang mengembalikan `null` (`purchase-order.shared.ts:663–671`). Error tersebut berasal dari `resolveApprovalRate`, yang digunakan pada amend tertentu. Kontrak ini dapat mengubah penerbitan dengan kurs kesepakatan valid menjadi penolakan baru.
  fix: Koreksi baris submit/approve. Tegaskan bahwa snapshot master merupakan pembanding, sesuai lifecycle yang dipertahankan. Tambahkan AC kurs kesepakatan valid tanpa snapshot master.

- id: F6
  severity: low
  rule: T01, H01
  path: docs/modules/purchase/wo-single-approval/README.md:122
  evidence: AC26 dimulai dengan PO DRAFT dan meminta “Same for replace and amend”. Amend menolak DRAFT; status yang diizinkan hanya ORDERED/PARTIALLY_RECEIVED. Replace juga memerlukan payload lengkap, bukan hanya charge atau payment terms (`po.route.ts:57–70`).
  fix: Pisahkan skenario per endpoint. Gunakan status dan payload wajib masing-masing; pertahankan pengujian omission flag yang sama.

- id: F7
  severity: low
  rule: H01
  path: docs/modules/purchase/wo-single-approval/api.md:36
  evidence: Tabel error masih melewatkan kasus existing: amend dapat mengembalikan 404 `NOT_FOUND` melalui `lockPurchaseOrder` (`purchase-order.shared.ts:533`); create dapat mengembalikan 404 supplier (`po.service.ts:1395–1396`); submit dapat mengembalikan 422 `PO_FG_DESTINATION_ITEM` (`approval.service.ts:40`, `po.service.ts:1369–1373`). Ketiganya tidak tercakup pada baris endpoint terkait.
  fix: Lengkapi tabel berdasarkan jalur service dan helper tersebut. Bedakan error existing yang dipertahankan dari error completeness baru.

- id: F8
  severity: low
  rule: -
  path: docs/modules/purchase/wo-single-approval/README.md:40
  evidence: Codebase findings menyatakan PO bisa disubmit tanpa warehouse. Kode sudah menolak warehouse kosong sebelum commitment checks (`approval.service.ts:37–38`). SubmitDialog juga menonaktifkan submit tanpa warehouse (`submit-dialog.tsx:76`).
  fix: Koreksi klaim: warehouse sudah wajib saat submit; gate baru menyeragamkan respons dan menambah pemeriksaan kelengkapan lainnya.

- id: F9
  severity: low
  rule: H01, D13
  path: docs/modules/purchase/wo-single-approval/flow.md:100
  evidence: Flow mengaitkan konflik flag dengan charge dalam request. API:89–94 dan BR14 memeriksa hasil akhir, termasuk charge tersimpan ketika payload menghilangkan `charges`. Contoh: charge INPUT_VAT sudah tersimpan, lalu PATCH hanya mengirim `vat_exempt=true`.
  fix: Ganti pemeriksaan “request has” dengan resolved charge set. Cantumkan kasus flag-only yang bertentangan dengan charge tersimpan.

- id: F10
  severity: low
  rule: D12
  path: docs/modules/purchase/wo-single-approval/README.md:139
  evidence: AB7 mewajibkan version conflict untuk dua submit dengan key berbeda. Setelah request pertama selesai, status dan versi sama-sama berubah. Flow:52 serta kode existing (`approval.service.ts:27–31`) memeriksa status dahulu, sehingga kontrak barunya menghasilkan `PURCHASE_ORDER_INVALID_STATUS`.
  fix: Tetapkan prioritas status/version guard. Samakan AB7 dan assertion kode error dengan prioritas tersebut.

- id: F11
  severity: low
  rule: S01, FS01
  path: docs/modules/purchase/wo-single-approval/README.md:53
  evidence: Baris Purchasing staff menyebut submit sebagai publish saat flag off, tetapi hanya mencantumkan `write` dan `order`. BR16 serta baris Publisher mewajibkan tambahan `publish`.
  fix: Batasi baris tersebut pada submit flag-on, atau tambahkan syarat `publish` secara eksplisit.

Coverage: Kelima dokumen target dibaca penuh. Diperiksa: AGENTS.md, CLAUDE.md, product context, approval hierarchy, legacy business-flow §§2/4/5/6, disposisi r1–r23, katalog BE/FE, SOP decisions, seluruh klaim Codebase findings, serta source terkait. Semua endpoint pada tabel API dicocokkan dengan daftar AC20 dan tabel error. Flag, permission, status, kode error, omission, serta rollout dicari lintas folder.

- Idempotency: scope actor, unique constraint, response tersimpan, replay, dan siklus key diperiksa.
- Race conditions: lock order, BR12, trigger, serta AC14–AC16 diperiksa.
- N+1: bulk set-based diperiksa; sumber data UI masih bermasalah pada F2.
- A01 / API1 / API5 / API7: permission dan scope diperiksa; F11. Tidak ada URL outbound baru.
- A02 / API8: env flag dan rollout diperiksa; r23 tertutup.
- A03: n/a, tanpa perubahan dependency.
- A04: n/a, tanpa perubahan kriptografi.
- A05: pola SQL dan escaping print diperiksa; tanpa temuan desain tambahan.
- A06 / API6: gate dan abuse cases diperiksa; F1–F5. Risiko self-publish tetap keputusan pengguna.
- A07 / API2: n/a, autentikasi tidak berubah.
- A08: transaksi dan history diperiksa; F3–F4.
- A09: activity log serta pengecualian replay diperiksa; alerting tidak berubah.
- A10: kontrak error diperiksa; F1, F5, F7, F10.
- API3: kontrak request/response diperiksa; F2–F4, F9.
- API4: batas bulk 100 dan query batch diperiksa.
- API9: endpoint dan catatan Postman diperiksa.
- API10: n/a, tanpa integrasi eksternal baru.

Limitations: Implementasi rancangan dan topologi deployment belum diverifikasi. CodeGraph MCP dan RTK.md tidak tersedia; bukti diperiksa langsung melalui source. Tidak mengubah file, menjalankan tes, atau menjalankan gate. HEAD cocok; worktree bersih.


## Dispositions

All 11 checked against the code; all accepted.
- F1: `assertCommitmentPreconditions` splits into a lock step and a commitment check; the supplier and warehouse checks move into the gate; flow.md states the error order; AC27.
- F2: the detail returns `wo_open_qty` per item (one batched reserved query) and `completeness_missing`; ui.md reads them; AC28.
- F3: `published_without_approval` on `ResponsePurchaseOrderSchema` (not strict); the strict approval schema does not change; AC29.
- F4: `manual_reason` read path added (detail, mapper, candidate rebuild); Codebase findings and scope updated; AC30.
- F5: confirmed `findMasterRate` returns null and approve accepts it (`approval.service.ts:194-199`); the wrong 400 row is replaced by the bounds check `assertPurchaseExchangeRate` as gate field `exchange_rate`; AC31.
- F6: AC26 split per endpoint with valid status and payload.
- F7: amend 404, create supplier 404, submit `PO_FG_DESTINATION_ITEM` added.
- F8: the warehouse claim corrected (`approval.service.ts:37-38`).
- F9: BR11 checks the resolved result; flag-only example added.
- F10: AB7 expects `PURCHASE_ORDER_INVALID_STATUS` (status before version, `approval.service.ts:27-31`).
- F11: the Purchasing staff row limits submit to the flag-on case; publish is the Publisher row.
