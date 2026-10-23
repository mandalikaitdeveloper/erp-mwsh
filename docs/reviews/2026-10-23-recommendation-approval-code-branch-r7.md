# CODE review r7 — corrections without a Work Order and the Status WO filter (feature/recommendation-approval)

Reviewer: Codex CLI `gpt-6.1-sol`, effort medium, `codex exec -s read-only`, new session. Builder: Claude Code (claude-opus-5.5). Reviewed commit: `c6eec1b1` (round 6: `dbd834bc`). Round 7 runs past the cap of 3 by user decision. Diff: `/tmp/recommendation-approval/review-c6eec1b1.diff`.

Verdict: REVISE
Summary: [Certain] Tiga finding medium terbuka pada `c6eec1b1`: filter hilang pada request tabel dan laporan, serta coverage race belum tersedia. Round 6 F1 dan F2 tertutup.

Findings:

- id: F1
  severity: medium
  rule: FD04, FU06, FQ07
  path: apps/web/src/features/forecast/rm/rm.service.ts:48
  evidence: `use.rm.ts:191` memasukkan `work_order_review`, tetapi `toParams()` tidak meneruskannya. Pilih Koreksi → URL berubah → GET `/forecast/rm` tanpa filter → tabel dan total tetap mencakup semua status. `index.test.tsx:272` hanya memeriksa callback navigasi; service dimock.
  fix: Teruskan `parsed.work_order_review` melalui `toParams()`. Tambahkan assertion seluruh panggilan `apiFetch` untuk setiap nilai filter dan reset.

- id: F2
  severity: medium
  rule: FD01, FQ07; plan T7–T8
  path: apps/web/src/features/forecast/rm/use.planning-report.ts:14
  evidence: `buildRmPlanningTableReportRequest()` membuang `work_order_review` dari query CSV/PDF. `rmReportQuery` pada `packages/shared/src/forecast/rm/rm-forecast.schema.ts:279` juga belum mendefinisikannya dan memakai `.strict()`. Akibatnya laporan ALL mengabaikan filter; request langsung yang menyertakannya ditolak. Perbaikan F1 saja tidak memperbaiki laporan.
  fix: Tambahkan field pada kontrak report dan builder request. Uji CSV/PDF ALL dan SELECTED, termasuk penolakan pilihan di luar status terfilter.

- id: F3
  severity: medium
  rule: T07, D14
  path: apps/api/src/test/forecast/rm/rm-forecast.work-order-correction.service.test.ts:113
  evidence: Tes baru menyimpan koreksi lalu membuat WO secara berurutan melalui Prisma langsung. Helper tes baris 29–32 juga melewati RM lock milik service produksi. `buckets.routes.test.ts:600` melakukan save → approve → penolakan secara berurutan. Tidak ada tes koreksi yang bertumpang tindih dengan pembuatan atau approval WO; pelepasan WO requirement kini bergantung pada RM lock ketika baris WO belum ada.
  fix: Tambahkan race deterministik melalui service produksi dengan held RM lock. Buktikan koreksi menunggu, menolak setelah approval commit, dan tidak menambah history. Uji pula koreksi tanpa WO bersamaan dengan pembuatan WO.

Coverage:

- Membaca seluruh 29 file dalam `files-r7.txt`, tes termasuk; diff, AGENTS.md, plan, rekaman r6, dan security re-check.
- **R6 F1 closed:** `data-table-grid.tsx:169–205` memakai `header.id` untuk items, lookup, dan value. Partial pin diuji pada `data-table-grid.test.tsx:131`; saved order terpecah diuji pada `column-order.test.ts:28`. Parent segment membatasi leaf; `qty` tidak dapat berpindah ke segmen `fix/state`. Kasus leaf terpecah diperiksa statis.
- **R6 F2 closed:** map langsung mengembalikan satu `ColumnHeader` dengan key. `data-table-grid-identity.test.tsx:19–24` memeriksa node A tetap sama setelah swap A/B.
- Backend save/delete: tanpa WO atau DRAFT diterima; APPROVED ditolak 400 sebelum perubahan koreksi/history. Versi tetap monoton melalui history setelah delete/recreate; history tidak membutuhkan `work_order_id`.
- Lock produksi konsisten: RM dahulu, kemudian WO. Approval dan Work Order writers mengambil RM lock yang sama. Secara statis, approval tidak dapat menyela koreksi; pembuktian race melalui tes masih F3.
- Add-to-draft tetap mensyaratkan WO APPROVED, RM/periode cocok, dan versi sesuai (`candidates.service.ts:354–360`).
- SQL EMPTY/PENDING/CORRECTION/APPROVED cocok dengan `workOrderReviewState`, termasuk quantity `0` dan APPROVED dengan koreksi tersisa. Join memakai anchor period dan unique `(rm_id, month, year)`; tidak menambah fan-out. Predicate dipakai sebelum count, pagination, dan scope report.
- Jalur `is_others=true` mengabaikan filter. Dapat diterima untuk cakupan UI Recommendation ini: jalur tersebut melayani Others; Recommendation memakai planning scope.
- Frontend: tanpa WO, Review hanya memakai correction key; Approve, estimate, dan teks versi WO tersembunyi. Correction version tetap dikirim. Filter tampil hanya ketika `table.group`; reset menghapus filter; selection key mencakupnya. Transport tabel/laporan gagal pada F1/F2.
- Tes kontrak mencakup empat nilai, absent, dan invalid. Tes backend membuktikan aturan baru serta penolakan APPROVED. Assertion 401/403 yang ada dipertahankan. Tes UI membuktikan gating dan save tanpa WO; belum membuktikan transport filter atau reset lengkap.

- Idempotency: not found — versi menolak replay mutasi; delete replay 404; proposal tidak memposting stok atau uang.
- Race conditions: found — F3, coverage concurrency belum tersedia.
- N+1: not found — join dan pembacaan per batch; tanpa query/API per baris.
- A01 Access control / API1 / API5 / API7: not found — permission kategori, scope supplier, dan backend guard tetap; tanpa URL outbound. Tenant n/a, S09.
- A02 Misconfiguration / API8: n/a — konfigurasi keamanan tidak berubah.
- A03 Supply chain: n/a — dependensi tidak berubah.
- A04 Cryptography: n/a — kriptografi dan secret tidak berubah.
- A05 Injection: not found — SQL terparameterisasi, enum whitelist, reason sebagai React text.
- A06 Insecure design / API6: not found — koreksi tidak mengubah WO; jalur PO tetap membutuhkan approval.
- A07 Authentication / API2: n/a — autentikasi tidak berubah.
- A08 Data integrity: not found — transaksi, expected version, dan history append-only dipertahankan.
- A09 Logging and alerting: not found — controller mutasi tetap memanggil `logActivity`; alerting tidak berubah.
- A10 Exceptional conditions: not found — error bisnis dan penanganan konflik tetap.
- API3 Object properties: not found — input tervalidasi; status dan actor tetap ditentukan server.
- API4 Resource consumption: not found — pagination dan batas report 50.000 tetap; join tidak menggandakan baris.
- API9 Inventory: not found pada registrasi route — tanpa endpoint baru; dokumentasi query ditambahkan.
- API10 Third-party APIs: n/a — integrasi eksternal tidak berubah.

Limitations: Tidak menjalankan git, tes, gate, browser, atau menulis file. Hasil PASS berasal dari author; hasil full API suite belum tersedia. Identitas DOM dinilai dari kode tes, bukan eksekusi reviewer; gesture drag belum diverifikasi. Binding commit mengikuti diff yang diberikan. `RTK.md` tidak ditemukan.
  Disposition F1: accepted. `rm.service.ts` `toParams` now forwards `work_order_review`. Test first: `rm.service.test.ts` "list forwards every Status WO filter value, and none when it is reset" (RED: param missing).

  Disposition F2: accepted. `rmReportQuery` (`packages/shared/src/forecast/rm/rm-forecast.schema.ts`) accepts `work_order_review`; `buildRmPlanningTableReportRequest` sends it. The backend report path passes `request.query` to `getForecastRm`, which already applies the filter. Tests first: `table-report.schema.test.ts` "RM report query carries the Status WO filter and rejects unknown values" and `use.planning-report.test.tsx` "carries the Status WO filter for ALL and SELECTED reports" (both RED). A SELECTED id outside the filter is rejected by the existing `validateCount` ("Pilihan data berubah") in `getForecastRm`.

  Disposition F3: accepted. `buckets.routes.test.ts` adds two deterministic held-lock races through the production route: (1) a Work Order approved under the RM lock, the correction waits (`pg_stat_activity` lock waiter) and then answers 400 with no correction row and no new history; (2) a Work Order created under the RM lock, the correction without a Work Order waits and then lands on the new DRAFT (200). Mutation check (L009): with the RM row lock and the Work Order `FOR UPDATE` both removed, race (1) failed; the source was restored (`git diff` empty for `apps/api/src/modules`).

Author re-check: shared 896 pass; candidate routes 32 pass; web `test:logic src/test/forecast/rm` 133 pass; API tsc 0; web tsc 0. Full API suite on `c6eec1b1` (before these fixes): 3966 pass, 0 fail.
