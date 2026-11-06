# PLAN review r1 — Prodev New Launching

- Reviewed commit: ef149e86
- Reviewer: Codex CLI (codex-cli 0.163.0), model `gpt-6.1-sol`, effort medium, `codex exec -s read-only`
- Author: Claude Code (`claude-opus-5-5`)
- Target: `docs/plans/2026-11-05-prodev-new-launching.md`, `docs/modules/prodev/`

## Reviewer reply

Verdict: REVISE
Summary: [Certain] Plan masih memiliki celah self-approval, risiko deadlock, dan perhitungan supply yang dapat menghitung alokasi berulang. Ada pula pemanggil, sumber data, dan verifikasi kebutuhan yang belum tercakup.

Findings:

- id: F1
  severity: high
  rule: S14, T11, BR21
  path: docs/plans/2026-11-05-prodev-new-launching.md:34
  evidence: T10 menempatkan pemeriksaan self-approval pada helper approve. Namun, `candidates.service.ts:160–248` menjalankan bulk approval langsung melalui SQL, tanpa helper tersebut. Creator atau updater dapat memakai jalur bulk untuk melewati guard. T15 tidak memverifikasi kasus ini.
  fix: Tambahkan guard self-approval pada bulk approval dalam transaksi. Tetapkan respons bulk dan uji creator serta updater melalui kedua endpoint.

- id: F2
  severity: medium
  rule: D14, T07, BR19
  path: docs/plans/2026-11-05-prodev-new-launching.md:57
  evidence: N2 meminta writer Inventory mengunci FG terlebih dahulu. `forecast.run.shared.ts:730–748` mengunci ForecastGroup sebelum FG. Edit grouping kemudian mengunci grup melalui `fg-group.shared.ts:94–101`. Pada FG ACTIVE setelah finish, edit dapat menahan FG sambil menunggu grup; forecast menahan grup sambil menunggu FG.
  fix: Selaraskan urutan lock grup dan FG pada seluruh jalur terkait. Tambahkan pengujian deadlock deterministik untuk edit grouping melawan forecast PERCENTAGE.

- id: F3
  severity: high
  rule: BR8, BR16, S12
  path: docs/plans/2026-11-05-prodev-new-launching.md:63
  evidence: N3 mendefinisikan `prodev(L)` sebagai total seluruh alokasi Prodev pada satu line, lalu menguranginya untuk setiap Work Order FINISHED. Dua Work Order masing-masing 100 pada line ORDERED sebesar 200 menghasilkan pengurangan 200 dua kali. Finished supply menjadi −200, padahal seharusnya 0. T11 hanya menyebut skenario satu Work Order.
  fix: Tentukan atribusi kuantitas per alokasi sebelum agregasi menurut Projection dan status. Uji beberapa Projection OPEN/FINISHED pada satu line, termasuk partial receipt dan cancellation.

- id: F4
  severity: medium
  rule: H06
  path: docs/plans/2026-11-05-prodev-new-launching.md:26
  evidence: T2 menganggap `prodev_projections` pada PO line sebagai additive. `PurchaseOrderItemResponseSchema` berakhir dengan `.strict()` di `po.schema.ts:349`. Frontend lama mem-parsing respons tersebut di `apps/web/src/features/purchase/po/po.service.ts:125`. Field baru menyebabkan parser lama menolak respons meskipun field pada schema baru optional.
  fix: Gunakan wadah respons yang kompatibel dengan parser lama, atau endpoint/versi baru. Tambahkan pengujian kompatibilitas menggunakan schema sebelum perubahan.

- id: F5
  severity: medium
  rule: L055, feature-plan ownership rules
  path: docs/plans/2026-11-05-prodev-new-launching.md:27
  evidence: T3 membatasi importer pada folder Forecast dan `src/test`. `apps/api/prisma/seed-data/forecast-groups.ts:3–6` juga mengimpor `normalizeForecastGroupName` dan `suggestForecastGroups`. Ownership BE pada baris 87 melarang penulisan `apps/api/prisma/`, sehingga pemanggil ini tidak memiliki pemilik yang dapat memperbaikinya.
  fix: Masukkan importer seed tersebut ke T3 dan ownership BE secara eksplisit. Verifikasi resolusi import seed setelah pemindahan.

- id: F6
  severity: medium
  rule: H01, FA02, feature-plan ownership rules
  path: docs/plans/2026-11-05-prodev-new-launching.md:39
  evidence: T15 hanya memiliki Candidate service dan PO mapper. Data detail berasal dari `po.service.ts:129–137,239–249`, yang belum memuat Projection. Tampilan `po-item-view-table.tsx` memakai endpoint lines; `po.service.ts:614–633,659–692` membangun respons itu secara terpisah tanpa mapper detail. File tersebut tidak tercantum dalam ownership T15.
  fix: Tambahkan pembacaan dan pemetaan Projection pada PO detail serta endpoint lines ke task dan ownership. Verifikasi kedua kontrak yang dikonsumsi T22.

- id: F7
  severity: medium
  rule: BR11, FT08
  path: docs/plans/2026-11-05-prodev-new-launching.md:46
  evidence: T22 hanya memverifikasi label. `candidates-list.tsx:64–65` memilih kandidat berdasarkan `rm_slug`, dan baris 178 memakai slug sebagai row ID. `columns.tsx:145` juga membuka detail berdasarkan slug. Dengan General dan Prodev untuk RM sama, kedua baris memiliki identitas sama dan detail memilih kandidat pertama.
  fix: Gunakan `work_order_id` sebagai identitas baris dan pilihan detail. Uji membuka, menyetujui, dan menambahkan masing-masing sumber setelah refetch.

- id: F8
  severity: medium
  rule: BR11, plan non-goals
  path: docs/plans/2026-11-05-prodev-new-launching.md:18
  evidence: Plan mengecualikan candidate correction untuk Prodev, tetapi tidak menugaskan pemisahannya. `candidates.service.ts:356–381` memasang correction General berdasarkan RM pada setiap bucket. `candidate-work-order-panel.tsx:170–215` menampilkan kontrol correction untuk semua DRAFT. Penambahan label saja tetap menampilkan correction General pada bucket Prodev.
  fix: Kosongkan correction pada bucket Prodev dan sembunyikan kontrolnya berdasarkan sumber. Tambahkan pengujian bahwa correction General tetap berfungsi.

- id: F9
  severity: medium
  rule: L007, T01
  path: docs/plans/2026-11-05-prodev-new-launching.md:29
  evidence: Verification belum mencakup seluruh detail BR. BR2 mewajibkan override reference dan penolakan member tanpa reference. BR3 mewajibkan recopy serta penghapusan forecast saat launch berubah. BR20 mewajibkan history saat discard. T5 dan T8 belum memetakan pemeriksaan tersebut. Backend read-only untuk setiap write setelah FINISHED juga belum diverifikasi; T20 hanya menyembunyikan kontrol.
  fix: Tambahkan pemetaan eksplisit kebutuhan tersebut ke Verification task terkait, termasuk assertion rollback dan history.

- id: F10
  severity: low
  rule: feature-plan task rules
  path: docs/plans/2026-11-05-prodev-new-launching.md:38
  evidence: T14 meminta row error dan guard perubahan FG pada sheet service/worker. `sheet.service.ts:34–77` hanya membaca FG lalu menulis Google Sheets. `sheet.worker.ts:37–45` menjalankan mirror tersebut; keduanya tidak mengubah status, Others, atau grouping FG dari sheet.
  fix: Koreksi asumsi jalur sheet pada plan dan dokumen terkait. Verifikasi mirror keluar tanpa menambahkan guard perubahan FG pada jalur yang tidak melakukan perubahan tersebut.

Coverage: Commit `ef149e861ccd3c54bafcced47a6ab8aad55a23e7`; AGENTS.md, CLAUDE.md, product context, lifecycle §2/§5/§6/§7, feature-plan, katalog aturan backend/frontend, testing policy, dan DESIGN.md. Seluruh dokumen Prodev dan plan dibaca. BR1–BR22, AC1–AC19, dan AB1–AB14 dicocokkan dengan task Verification. Importer helper dicari, termasuk tes dan seed. Jalur Forecast RM, settings, MODEL/PERCENTAGE run, Recipe, Inventory FG/import/sheet, Candidate approval, PO mapper/read, serta komponen frontend terkait diperiksa. N1 mempertahankan data melalui kolom nullable dan mengikuti pola partial-unique lokal; masalah N2/N3 tercatat di atas.

### Coverage (owasp.md)

- Idempotency: not found: T1/T2/T8, N4, AC15, serta lifecycle key T16 diperiksa pada tingkat plan.
- Race conditions: found: F2; lock, constraint, optimistic version, dan skenario paralel diperiksa.
- N+1: not found: batching T4/T7/T11/T15 dan exact API calls T16 tercakup; helper penghitung statement belum tersedia.
- A01 Access control / API1 / API5 / API7: found: F1; permission dan source scope diperiksa. Tenant n/a menurut S09; tidak ada URL input baru.
- A02 Misconfiguration / API8: not found: batas body tercantum; plan tidak mengubah CORS atau autentikasi transport.
- A03 Supply chain: n/a: tidak ada perubahan dependency yang direncanakan.
- A04 Cryptography: n/a: tidak ada perubahan kriptografi atau penyimpanan credential.
- A05 Injection: not found: parameterisasi SQL dan whitelist sort diterapkan melalui aturan task; tidak ada rendering HTML baru.
- A06 Insecure design / API6: found: F1, F3, F8, F9; abuse cases dan batas sumber diperiksa.
- A07 Authentication / API2: not found: endpoint baru tetap pada application router; pengujian 401/403 tercantum.
- A08 Data integrity: found: F3 dan F9; preservasi migrasi, immutability, serta history diperiksa. Tidak ada outbox baru.
- A09 Logging and alerting: found: F9 untuk history discard; activity log setiap mutation tercakup T9. Alerting tidak berubah.
- A10 Exceptional conditions: not found: status 400/403/404/409/413/422 dan penanganan konflik frontend tercantum.
- API3 Object properties: not found: strict bodies dan server-computed fields tercakup T2/T9.
- API4 Resource consumption: not found: cap anggota, BOM, batch, paging, dan body diperiksa. Gap timeout database tetap ada.
- API9 Inventory: not found: mount endpoint dan pembaruan Postman tercakup T9/T23.
- API10 Third-party APIs: n/a: tidak ada konsumsi API eksternal baru; jalur Sheets merupakan mirror keluar, sebagaimana F10.

Limitations: Tidak ada file yang diubah. Tes, gate, migrasi, dan browser tidak dijalankan sesuai instruksi. Penilaian implementasi mendatang dibatasi pada rencana dan kode yang tersedia.
## Dispositions (author)

All claims checked against the code; all accepted. Module docs corrections stay inside the approved
design (no business rule changes its intent): BR11 label source, BR12 sheet sync removed, BR19 lock
order, BR21 bulk path.

- F1 (high) — accepted. Bulk approval guard with `SELF_APPROVAL` row code (BR21, T2, T15).
- F2 — accepted. N2 global lock order matches the FG run; deterministic held-lock test in T14.
- F3 (high) — accepted. N3 attributes the counted quantity per allocation (FIFO); T11 multi-allocation tests.
- F4 — accepted. L034 applies: new `GET /purchase/po/:slug/prodev-sources`; the strict PO item schema stays (api.md, T2, T15, T22).
- F5 — accepted. T3 includes `apps/api/prisma/seed-data/forecast-groups.ts`; be owns that import.
- F6 — accepted. Resolved by F4: T15 owns the new endpoint; T22 reads it.
- F7 — accepted. T22 keys candidate rows and the detail selection by `work_order_id`.
- F8 — accepted. Prodev bucket `correction: null`; T22 hides the control (BR21, T15, T22).
- F9 — accepted. T5 (BR2, BR3) and T8 (BR20, every write on `FINISHED` → 409).
- F10 (low) — accepted. Sheet sync removed from BR12, api.md, flow.md, and T14.
