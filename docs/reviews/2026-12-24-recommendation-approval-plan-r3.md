# PLAN review r3 — Recommendation approval

- Reviewed commit: 769d83383e (delta 6fc430c33b..769d83383e: r2 fixes and the parallel track split)
- Reviewer: Codex CLI 0.179.0, model gpt-6.2-sol, effort high, `codex exec -s read-only`, 4 parallel slices
  (P1 contract, basis, merges, QA; P2 be-core; P3 be-approve and be-cancel; P4 be-legacy and the two FE tracks)
- Codex account: `CODEX_HOME=~/.codex` (the terminal account, promax plan), as the user chose (L658)
- Author: Claude Code (claude-opus-5-5), Orca workers ctx_66bd68e66238 (r2 fixes) and ctx_7a7b3dc86571 (split)
- Verdict: REVISE (P1, P2, P3, P4)
- Review checkout: detached scratch checkout at 769d83383e; `git status --short` empty before and after

## Slice P1

Verdict: REVISE  
Summary: **[Certain]** Pemisahan enam track sudah tercermin dalam dependency graph, urutan merge, security checkpoint, CODE review, dan ledger. Namun, basis gate masih berpotensi gagal sebelum fork, beberapa fungsi memiliki dua pemilik, dan pembuktian lintas track belum lengkap.

Round 2 findings now in this slice:
- P1-R2-F1: fixed — T8 menerima caller error yang tercatat, kemudian T10 memperbaikinya sebelum T11.
- P1-R2-F2: fixed — T10 mencakup fixture release, membership legacy, dan kasus DRAFT tanpa sign-off.
- P1-R2-F3: partly fixed — Pengujian 503 dipindahkan ke task endpoint, tetapi N9 memberikan ekspektasi 409 yang keliru untuk endpoint baca.
- P1-R2-F4: fixed — Seluruh task menggunakan ID numerik T1–T79.
- P1-R2-F5: fixed — T74 dan T75 menempatkan full baseline dan CODE branch review pada QA setelah records.
- P1-R2-F6: fixed — T6 mencakup konstanta report Discontinue dan T10 memperbaiki caller backend.
- P1-R2-F7: fixed — N10 menetapkan isolasi key per actor dan activity log per unit untuk signed action.
- P1-R2-F8: fixed — T72 memeriksa parameter, permission, request, response, dan contoh error Postman.
- P1-R2-F9: fixed — T72 mempertahankan Known Deviation FS12 untuk cancel dialog.
- P2-R2-F1: fixed — Perbaikan caller dan fixture menjadi task pertama be-basis.
- P2-R2-F4: fixed — T28 memperluas writer audit dan T69 mencakup race revise terhadap delete dan replace.
- P2-R2-F5: fixed — T11 menyediakan helper unit identity dengan pengujian tiga bentuk scope.
- P2-R2-F6: fixed — T11, T28, dan T33 memetakan kasus timestamp identik AC16k.
- P2-R2-F7: partly fixed — Sebagian besar pengujian dipindahkan, tetapi beberapa pembuktian lintas endpoint masih mendahului perilaku yang dibutuhkan.
- P2-R2-F8: fixed — N10 mencakup isolasi actor dan atribut activity log signed action.
- P2-R2-F10: fixed — T11, T23, T24, dan T31 mencantumkan pengujian query count.
- P2-R2-F13: fixed — Race reject terhadap approve masuk T69 dan revise under act-as masuk T28.
- P2-R2-F14: partly fixed — Caller langsung `releaseUnitsOf` tercakup, tetapi suite pengguna fixture tersebut secara transitif belum lengkap.
- P3-R2-F2: fixed — T28 mencakup tabel receipt dan correction beserta ownership writer QC.
- P3-R2-F3: fixed — AC23, AC23d, dan AC47 mempunyai pembuktian end-to-end di T69.
- P3-R2-F5: fixed — T12 dan N10 mencakup parallel request dan key yang sama dari actor berbeda.
- P3-R2-F7: fixed — AC16k dibedakan dari pengujian fingerprint Priority.
- P3-R2-F11: fixed — Codex menjadi reviewer independen tunggal setiap track.
- P4-R2-F1: fixed — T15 mencakup kasus FQ08 dan T50–T51 mencakup rendered outcome.
- P4-R2-F2: fixed — Bagian kontrak dan konstanta report tercakup dalam T6 dan T10.
- P4-R2-F4: partly fixed — T16 menyediakan helper invalidation, tetapi masih melewatkan writer dan caller yang memengaruhi Recommendation.
- P4-R2-F6: fixed — Navigasi lintas track melalui router nyata dipindahkan ke T70.
- P4-R2-F10: fixed — Coverage matrix memetakan totals AC3 dan kedua lokasi tampilan Priority AC15c.
- P4-R2-F11: fixed — Codex menjadi reviewer tunggal CODE frontend.
- P4-R2-F12: fixed — T72 mempertahankan pengecualian FS12 sesuai R37.

Findings:
- id: P1-R3-F1
  severity: high
  rule: A02, S1, T11
  path: docs/plans/2026-12-24-recommendation-approval.md:93
  evidence: T11 menambahkan E7, E8, dan E9 serta mewajibkan suite architecture hijau sebelum fork. Import yang menggunakan ketiga edge baru dibuat setelah fork. `apps/api/src/test/arch/cross-feature-imports.ts:106–113` secara eksplisit menggagalkan edge tanpa import yang cocok. `slices.arch.test.ts:27–28` juga memeriksa daftar edge dan jumlah import.
  fix: Alokasikan setiap edge bersama import yang menggunakannya. Siapkan mekanisme ownership per track yang mempertahankan pemeriksaan stale edge dan pemeriksaan gabungan setelah merge.

- id: P1-R3-F2
  severity: high
  rule: BR20, BR27, AC59
  path: docs/plans/2026-12-24-recommendation-approval.md:206–210
  evidence: N9 mewajibkan 409 `RECOMMENDATION_LEGACY_UNIT` untuk setiap endpoint baru, termasuk pembacaan T23. Namun, `api.md:73–76,154–155` mengharuskan `GET unit` mengembalikan `flow` dan `legacy_finished`, serta `GET units` memuat unit legacy. Ekspektasi 409 menghalangi UI AC59 menentukan bahwa unit lama telah selesai.
  fix: Batasi penolakan legacy sesuai kontrak masing-masing endpoint. Tambahkan pengujian 200 untuk pembacaan unit legacy dan mixed-flow list. Pertahankan AC45 pada signed action.

- id: P1-R3-F3
  severity: high
  rule: N16, L228, BR29
  path: docs/plans/2026-12-24-recommendation-approval.md:320–322
  evidence: Ownership yang disebut function-level masih bertumpang tindih. `amend.service.ts:122–127` mendefinisikan satu `amendPurchaseOrder` yang mencakup perubahan BR26 pada baris 176, pembacaan alokasi pada baris 322–355, dan allocation writer pada baris 511. T35 dan T38 membutuhkan fungsi tersebut. `po.service.ts:110–258` mempunyai `resolveDetail` yang diperlukan untuk `recommendation_lines` dan `active_line_qty`. Kedua perubahan mapper juga berada dalam `mapPurchaseOrderDetail` di `purchase-order.mapper.shared.ts:212–303`.
  fix: Tetapkan satu pemilik untuk setiap fungsi tersebut. Alokasikan interface helper yang diperlukan sebelum fork, beserta pengujian caller. Pertahankan urutan merge yang disetujui.

- id: P1-R3-F4
  severity: high
  rule: BR27, AC45, D14
  path: docs/plans/2026-12-24-recommendation-approval.md:93,124,305
  evidence: T42 menugaskan penutupan endpoint sign dan revoke legacy. Implementasi transaksinya berada dalam basis files `sign-off.shared.ts:127,185` dan `sign-off.approver.shared.ts:53,110`, yang T42 dilarang mengubah. Route Discontinue juga menggunakan fungsi tersebut melalui `forecast/discontinue/sign-off/sign-off.service.ts:12–23`. T11 belum menetapkan verifikasi guard legacy untuk keempat operasi tersebut. Old maker-sign masih berpotensi melewati alur submit baru.
  fix: Jadikan guard sign dan revoke setelah unit lock sebagai deliverable eksplisit be-basis. Uji seluruh scope, termasuk Discontinue, untuk new-flow, finished legacy, dan unfinished legacy.

- id: P1-R3-F5
  severity: medium
  rule: L446, H06, BR20
  path: docs/plans/2026-12-24-recommendation-approval.md:93
  evidence: T11 memperluas stage computation sebelum seluruh caller legacy disesuaikan. `candidates.units.shared.ts:65–99` memakai `computeUnitStages` dan mengembalikan `state.stage` sebagai `ResponseApproversUnitDTO`. Kontrak lama pada `packages/shared/src/forecast/sign-off/sign-off.schema.ts:166–175` hanya menerima DRAFT, DIAJUKAN, dan DIRILIS. Perluasan union langsung membuat caller tersebut tidak type-safe sebelum T42.
  fix: Tentukan interface transisi yang mempertahankan kontrak stage legacy. Uji caller Candidates pada be-basis sebelum fork.

- id: P1-R3-F6
  severity: medium
  rule: T02, PD4, PE7
  path: docs/plans/2026-12-24-recommendation-approval.md:92–95
  evidence: T10 mengubah `po-item.fixture.ts`, tetapi hanya menjalankan beberapa suite Purchase. Fixture tersebut juga digunakan oleh `apps/api/src/test/qc/qc-item.fixture.ts:8`, `qc/internal/qc-lot.fixture.ts:2`, dan `qc/issue/issue.item.fixture.ts:14`. Caller `submitUnitsOf` juga tidak sepenuhnya tercakup oleh grep `releaseUnitsOf` dan `setUnitStage`. T10 mendahului perubahan gate T11, sehingga pengujian T10 saja belum membuktikan kompatibilitas setelah gate berubah.
  fix: Lengkapi audit caller langsung dan transitif. Siapkan cleanup membership legacy serta release setting yang eksplisit. Jalankan kembali seluruh suite terdampak setelah T11 sebelum checkpoint T13.

- id: P1-R3-F7
  severity: medium
  rule: N17, L268, L471, T07
  path: docs/plans/2026-12-24-recommendation-approval.md:151,238–241
  evidence: T69 belum membawa seluruh pembuktian yang membutuhkan dua track. AC15c menggunakan direct Priority update di T32. AC22 membutuhkan draft delete dan revise, AC23e membutuhkan revise-submit-approve, dan AB3 membutuhkan race revise terhadap approve. AC54b dan AC55 menggunakan direct database writes di T33. Selain itu, AC16c berada pada T33 sebelum T34 menyediakan draft delete. AC23g juga mensyaratkan audit repair tetap ada setelah draft dihapus.
  fix: Tambahkan pembuktian lintas track tersebut pada T69 melalui endpoint atau service sebenarnya. Untuk AC16c, tempatkan pengujian delete dan replay setelah T34. Perbarui Coverage matrix dan N17.

- id: P1-R3-F8
  severity: medium
  rule: S02, BR25, AC32, PE5
  path: docs/plans/2026-12-24-recommendation-approval.md:116,211–215,283
  evidence: AC32 yang direvisi mengharuskan activity log per unit, termasuk draft delete. N10 hanya mencakup lima signed endpoint. T34 menetapkan lifecycle event delete, tetapi tidak menetapkan perubahan dan pengujian activity log per unit. `deleted-draft.controller.ts:25` saat ini menulis satu log per PO tanpa alasan penghapusan.
  fix: Tambahkan controller pada Files T34. Uji penghapusan satu Draft PO yang memuat beberapa unit, alasan, actor, waktu, referensi, dan jumlah activity log.

- id: P1-R3-F9
  severity: medium
  rule: FD05, BR22, BR24, PE8
  path: docs/plans/2026-12-24-recommendation-approval.md:98,301
  evidence: T16 menugaskan invalidation lifecycle PO pada `use.po.ts`. Namun, `apps/web/src/features/purchase/po/use.po-command.ts:45–65` menjalankan jalur submit, approve, dan amend melalui outcome layer tersendiri. Jalur ini tidak menyegarkan Recommendation. Receipt dan QC correction juga memengaruhi blocker revise, sementara `features/qc/incoming/use.incoming.ts:34` hanya memuat key Purchase, Candidates, Forecast RM, dan Tracking.
  fix: Tambahkan caller command PO dan writer QC yang mengubah open quantity pada audit, Files, dan Ownership fe-basis. Uji pembaruan blocker serta history setelah mutation.

- id: P1-R3-F10
  severity: medium
  rule: L009, L148, PS
  path: docs/plans/2026-12-24-recommendation-approval.md:98
  evidence: T16 menetapkan test file baru per writer. `apps/web/src/test/item/rm/use.rm.test.tsx:94–98` memeriksa daftar invalidation update secara eksak. Penambahan invalidation Recommendation yang diwajibkan T16 menyebabkan assertion lama gagal.
  fix: Cantumkan test existing yang memerlukan perubahan pada T16. Pertahankan assertion invalidation existing dan tambahkan assertion terhadap key Recommendation.

- id: P1-R3-F11
  severity: medium
  rule: L009, testing-policy
  path: docs/plans/2026-12-24-recommendation-approval.md:151–152
  evidence: T69 menetapkan mutation check hanya bagi race test. Pengujian flow end-to-end T69 dan navigasi nyata T70 juga dibuat setelah implementasi tersedia. `docs/conventions/testing-policy.md:24–28` mengharuskan bukti bahwa pengujian yang ditulis setelah kode mampu gagal.
  fix: Tambahkan mutation check RED dan GREEN untuk flow T69 serta pembuktian navigasi T70. Catat hasil masing-masing pada ledger integration.

- id: P1-R3-F12
  severity: medium
  rule: flow §6.1, L479, N12
  path: docs/plans/2026-12-24-recommendation-approval.md:66,151–152,308
  evidence: T69 dan T70 sama-sama memiliki Depends T68, sama-sama tercatat sebagai launch L1, memakai worktree `<branch>` dan satu tabel ledger integration. Scheduler dapat menjalankan dua worker pada checkout yang sama.
  fix: Tetapkan urutan launch T69 kemudian T70, dengan dependency yang sesuai. Kedua integration task tetap berjalan setelah enam merge.

- id: P1-R3-F13
  severity: medium
  rule: N6, N14, PS
  path: docs/plans/2026-12-24-recommendation-approval.md:199,299–314
  evidence: N6 dan baris 312–314 menetapkan basis files read-only bagi track setelah fork. Ownership be-cancel pada baris 304 mengizinkan perubahan `recommendation-stage.shared.ts:203`. Selain itu, T9 menulis PRD dan mencatat contract SHA, tetapi ownership contract belum mencakup kedua file tersebut. Ownership docs hanya berlaku setelah track merge, padahal T5 dan T19 juga menulis sebelumnya.
  fix: Selaraskan pengecualian basis files serta ownership dokumen dengan tahap pelaksanaannya. Tetapkan satu pemilik perubahan pada setiap fase.

Coverage: Seluruh plan T1–T79 untuk dependency graph dan ownership, pemeriksaan mendalam T1–T19 dan T63–T79, disposisi PD1–PD10, PE1–PE9 dan PS, bagian relevan kelima module docs, keputusan DESIGN yang disetujui, feature-plan beserta referensinya, dan flow §5–§7. Tidak ditemukan Depends edge antarenam track setelah fork. Launch group backend, delapan security checkpoint, CODE review, rehearsal A–C, dan tahapan QA sudah tercantum.

Limitations: Review bersifat statis dan read-only. SHA mengikuti prompt. Pemeriksaan `team:whoami` tidak dapat membaca `origin/staging`. Tidak ada file yang diubah, dan tidak ada pengujian, gate, atau rehearsal database yang dijalankan. Pemeriksaan mendalam implementasi T20–T62 tetap menjadi tanggung jawab slice terkait.
## Slice P2

Verdict: REVISE
Summary: [Certain] Pembagian track, urutan merge, security checkpoint, dan CODE review sudah ditetapkan. Masih ada konflik dengan perilaku legacy, writer yang belum mendapat guard, serta pembuktian AC yang belum lengkap.

Round 2 findings now in this slice:

- P2-R2-F2: fixed — T22 menggunakan permission Fragrance yang benar dan menguji 403.
- P2-R2-F3: fixed — T22 mencakup kedua bulk import writer dan pengujian urutan lock.
- P2-R2-F4: fixed — T28 memperluas audit coverage, ownership QC, dan race test T69.
- P2-R2-F5: partly fixed — Writer telah dibagi, tetapi helper unit identity belum mencakup correction tanpa WO.
- P2-R2-F6: fixed — AC16k dipetakan ke T11, T28, dan T33.
- P2-R2-F7: partly fixed — Sebagian pembuktian dipindahkan, tetapi AC20c, AC40c, dan AC40f masih belum lengkap.
- P2-R2-F8: fixed — N10 memperbaiki scope actor, parallel replay, dan atribut activity log.
- P2-R2-F9: fixed — T25 menetapkan 400 untuk duplicate WO id dan permission lintas scope yang benar.
- P2-R2-F10: partly fixed — Query-count test ditambahkan, tetapi skenario `GET unit` masih salah menentukan jumlah unit.
- P2-R2-F12: fixed — T21 dan T23 mencantumkan shared helper dan parent router.
- P2-R2-F13: fixed — T27, T28, dan T69 mencakup duplicate unit, revise under act-as, dan race reject terhadap approve.
- P1-R2-F3: fixed — N9 mendistribusikan pengujian 503 kepada masing-masing task endpoint.
- P1-R2-F6: partly fixed — T6 dan T10 mencakup report constant, tetapi T25 melewatkan jalur utama pembacaan RM.
- P1-R2-F7: fixed — N10 menetapkan isolasi key antar-actor dan satu activity log row per unit.
- P3-R2-F2: fixed — T28 mencakup receipt, correction, dan ownership writer QC.
- P3-R2-F3: fixed — T69 mencakup AC23, AC23d, dan AC47 secara end-to-end.
- P3-R2-F5: fixed — N10 mencakup parallel identical requests pada setiap signed endpoint.
- P3-R2-F7: fixed — AC16k menggunakan fixture dengan `signed_at` identik.
- P3-R2-F8: partly fixed — AC45 telah didistribusikan, tetapi ekspektasi 409 diterapkan juga pada unit read.
- P4-R2-F2: partly fixed — Perubahan report constant sudah dialokasikan, tetapi caller backend Recommendation RM belum lengkap.
- P4-R2-F10: fixed — Matriks memetakan totals AC3 dan kedua tampilan snapshot Priority.

Findings:

- id: P2-R3-F1
  severity: high
  rule: BR27, AC27e, AC59, R25
  path: docs/plans/2026-12-24-recommendation-approval.md:105
  evidence: T23 dan N9 mewajibkan 409 `RECOMMENDATION_LEGACY_UNIT` pada unit read. `api.md:154–155` justru mewajibkan respons `flow` dan `legacy_finished`. Pengujian AC59 dalam T23 tidak dapat lulus bersamaan dengan ekspektasi 409 tersebut.
  fix: Batasi penolakan legacy sesuai endpoint action. Uji unit read dan collection read yang mengembalikan informasi legacy dengan status 200.

- id: P2-R3-F2
  severity: high
  rule: BR2, BR3, AC52, L167, PS
  path: docs/plans/2026-12-24-recommendation-approval.md:107
  evidence: T25 mengalokasikan `listWorkOrders`, sedangkan `GET /api/app/forecast/rm` memanggil `listHandler` pada `rm-forecast.controller.ts:34–36`, lalu `getForecastRm` pada `rm-forecast.read.shared.ts:238`. Filter sebelum pagination berada pada `rm-planning.scope.shared.ts:103–132`. Kedua shared file tersebut tidak tercantum dalam Files T25 maupun ownership be-core.
  fix: Alokasikan perubahan jalur `getForecastRm`, scope filter, dan mapping row kepada be-core. Uji Priority dan `has_allocation` melalui endpoint Recommendation RM yang sebenarnya.

- id: P2-R3-F3
  severity: high
  rule: BR3, A14, D14, L167
  path: docs/plans/2026-12-24-recommendation-approval.md:103–104
  evidence: `item/fg/fg-plan-purchase.service.ts:38–65` mengubah `plan_purchase` melalui bulk update tanpa unit lock. `rm-planning.item-scope.shared.ts:69–73,103–109` menggunakan field tersebut untuk menentukan TESTER. WO FG dengan kuantitas nol dapat berpindah dari unit TESTER yang terkunci melalui writer ini.
  fix: Masukkan bulk plan-purchase writer ke T21. Gunakan move guard yang sama dan uji penolakan perpindahan ketika origin atau destination terkunci.

- id: P2-R3-F4
  severity: medium
  rule: PE1, PD7, L268, L471, N17
  path: docs/plans/2026-12-24-recommendation-approval.md:151
  evidence: Beberapa pembuktian lintas track masih belum dipindahkan sepenuhnya. AC36 membutuhkan correction PO, draft delete, dan revise. AC23e membutuhkan revise, submit, dan approve. AC15c membutuhkan perubahan Priority serta pembacaan snapshot. AB3 masih memerlukan race revise terhadap approve. T69 belum mencantumkan kasus tersebut.
  fix: Pertahankan pengujian masing-masing komponen pada track pemiliknya. Tambahkan pembuktian lintas track menggunakan endpoint sebenarnya dalam T69 dan perbarui Coverage matrix.

- id: P2-R3-F5
  severity: medium
  rule: PE1, PD7, L268
  path: docs/plans/2026-12-24-recommendation-approval.md:102–108
  evidence: AC20c mencakup keberhasilan submit, tetapi T20 berjalan sebelum T26. AC40c dan AC40f mencakup pembuatan dan submit WO bulan baru. T21 hanya menggunakan writer T20, sementara T22 menggunakan direct insert.
  fix: Tambahkan klausa submit AC20c dan pembuktian race lengkap AC40c serta AC40f pada T26. Tambahkan dependency T22 untuk race supplier.

- id: P2-R3-F6
  severity: medium
  rule: D09, T09, BR24
  path: docs/plans/2026-12-24-recommendation-approval.md:105
  evidence: T23 meminta `GET unit` diuji dengan satu dan 50 unit, padahal endpoint menerima satu unit. Verification juga belum membuktikan seluruh blocker dan pengecualian READY akibat `SUPPLIER_MISSING`, `RATE_MISSING`, serta `RM_PERIOD_FINALIZED` sebagaimana `api.md:76,156`.
  fix: Uji `GET unit` dengan satu dan banyak WO dalam satu unit. Tambahkan kasus setiap blocker beserta `cause`, `owner`, dan `action` yang dikembalikan.

- id: P2-R3-F7
  severity: medium
  rule: BR22, A29, PE7
  path: docs/plans/2026-12-24-recommendation-approval.md:93,102
  evidence: T11 mendefinisikan helper identity berdasarkan WO. `rm-work-order.shared.ts:192–202,267–273,303–309` memungkinkan correction sebelum WO tersedia dan menulis change row tanpa `work_order_id`. Helper tersebut tetap diperlukan oleh semua writer change row.
  fix: Definisikan input helper berdasarkan unit atau referensi item, scope, dan period. Tambahkan test penyimpanan unit identity ketika correction dibuat tanpa WO.

- id: P2-R3-F8
  severity: medium
  rule: D14, T07, L381
  path: docs/plans/2026-12-24-recommendation-approval.md:102
  evidence: `api.md:204` memasukkan Prodev corrections sebagai writer terdampak. `prodev/recommendation/recommendation.service.ts:201–222` menggunakan `WRITER_GATE` untuk seluruh bulan Projection. T20 belum mengalokasikan pengujian gate baru untuk `setCorrections`.
  fix: Tambahkan pengujian stage gate dan held-lock untuk Prodev corrections, termasuk perubahan set bulan.

- id: P2-R3-F9
  severity: medium
  rule: S02, BR25, T02
  path: docs/plans/2026-12-24-recommendation-approval.md:107
  evidence: T25 belum menetapkan pembuktian activity log untuk Priority write. `flow.md:86–87` mewajibkan activity log pada setiap successful write. Verification juga belum mencakup batas 500 row dan stale version yang ditetapkan dalam `api.md:77,250,268`.
  fix: Tambahkan assertion activity log, 400 untuk lebih dari 500 row, dan 409 `STALE_RM_WORK_ORDER` tanpa perubahan WO.

- id: P2-R3-F10
  severity: medium
  rule: L009, docs/conventions/testing-policy.md:24–28
  path: docs/plans/2026-12-24-recommendation-approval.md:151
  evidence: T69 menetapkan mutation check hanya untuk race test. Flow test AC23, AC23d, AC47, dan AC49 juga ditulis setelah implementasi tersedia. Ownership integration pada baris 308 melarang perubahan production code yang diperlukan untuk mutation check.
  fix: Tetapkan mutation check untuk setiap flow test. Jalankan mutation sementara di scratch worktree dan catat RED serta GREEN dalam ledger integration.

Coverage: Seluruh plan, T20–T30, task basis dan integrasi terkait, Coverage matrix AC/AB/BR, shared-file ownership, dependency, merge order, launch group, security checkpoint, CODE review, ledger, test slot, disposisi review sebelumnya, dan source caller relevan.

Limitations: Review statis dalam sandbox read-only. SHA mengikuti input pengguna. Tidak ada file yang diubah, perintah Git, test, atau gate yang dijalankan. DESIGN review yang telah disetujui tidak diulang.
## Slice P3

Verdict: REVISE
Summary: **[Certain]** Pembagian trek sudah memiliki urutan merge, security checkpoint, CODE review, ledger, dan alokasi lingkungan pengujian. Masih terdapat konflik ownership fungsi, risiko integritas alokasi saat amend, serta bukti pengujian lintas trek yang belum lengkap.

Round 2 findings now in this slice:

- P1-R2-F3: fixed — T31 dan T32 menguji release guard melalui fixture T10.
- P1-R2-F7: fixed — N10 menetapkan isolasi key antar-actor dan activity log per unit.
- P2-R2-F4: fixed — T28 memperluas audit writer. T69 menambahkan race terhadap replace dan delete.
- P2-R2-F5: partly fixed — T34 membuktikan unit identity, tetapi T32 belum menetapkan assertion kolom tersebut pada batch approval.
- P2-R2-F6: fixed — T11, T28, dan T33 mencakup klausa AC16k.
- P2-R2-F7: fixed — Pembuktian lengkap AC47 berpindah ke T69.
- P2-R2-F8: fixed — N10 memperbaiki scope idempotency dan atribut activity log.
- P2-R2-F10: fixed — T31 menguji query count untuk satu dan 50 unit.
- P2-R2-F11: fixed — T31 mencakup batas request dan pengecualian single-unit.
- P2-R2-F12: fixed — Parent router tercantum dalam Files dan Ownership T31.
- P2-R2-F13: fixed — T69 menetapkan deterministic race reject terhadap approve.
- P3-R2-F1: fixed — T34 menetapkan pembacaan ulang alokasi dan deterministic race test.
- P3-R2-F2: fixed — T28 memperluas audit tabel dan ownership writer QC.
- P3-R2-F3: fixed — AC23, AC23d, dan AC47 memiliki pembuktian integrasi di T69.
- P3-R2-F4: fixed — `po.route.ts` tercantum dalam T31.
- P3-R2-F5: fixed — N10 mencakup parallel identical calls dan isolasi actor.
- P3-R2-F6: fixed — T31 dan T33 memperbaiki status validasi, limiter, dan classification errors.
- P3-R2-F7: fixed — T33 memisahkan pengujian Priority fingerprint dari AC16k.
- P3-R2-F8: fixed — Klausa approve pada AC45 tercakup dalam T32. Pengujian endpoint legacy berada pada T42.
- P3-R2-F10: partly fixed — T39 menetapkan mutation check setiap aturan C, tetapi ownership SQL belum mendukung pelaksanaannya.
- P3-R2-F11: fixed — T37 dan T41 menetapkan Codex sebagai reviewer independen tunggal dengan effort high.
- PS: partly fixed — Masih terdapat ketidaksesuaian Files, Ownership, dan Coverage matrix.

Findings:

- id: P3-R3-F1
  severity: high
  rule: N15, N16, L228
  path: docs/plans/2026-12-24-recommendation-approval.md:320–322
  evidence: `resolveDetail` dimiliki be-approve, tetapi `po.service.ts:248–258` membentuk payload alokasi yang memerlukan `active_line_qty` dari be-cancel. Kedua trek juga memerlukan fungsi `mapPurchaseOrderDetail` pada `purchase-order.mapper.shared.ts:212–303`. Ownership aktual belum terpisah pada tingkat fungsi.
  fix: Tetapkan satu owner untuk setiap fungsi tersebut. Siapkan helper dan kontrak internal yang diperlukan sebelum Fork SHA.

- id: P3-R3-F2
  severity: high
  rule: N16, L228, L446
  path: docs/plans/2026-12-24-recommendation-approval.md:117–120,321
  evidence: T35 dan T38 memerlukan perubahan pada fungsi `amendPurchaseOrder` yang sama. `amend.service.ts:322–355` membaca dan meneruskan nilai cancel kepada `planAmendLineQuantity`. T38 belum mencantumkan file caller tersebut dalam Files.
  fix: Tetapkan satu owner fungsi `amendPurchaseOrder`. Selaraskan perubahan helper, caller, signature, dan test dalam pembagian trek.

- id: P3-R3-F3
  severity: high
  rule: BR29, D13, R28
  path: docs/plans/2026-12-24-recommendation-approval.md:117,120
  evidence: Perbaikan amend hanya menetapkan koreksi perhitungan manual pada `amend.utils.ts:163–164`. Baris 177–182 masih menentukan pengurangan alokasi berdasarkan `cancelled_qty` yang sudah dibulatkan. Contoh alokasi 0,02 kg dengan rasio 1/300 dan cancel empat unit menghasilkan 0,01 kg tersimpan. Amend dapat mengurangi alokasi menjadi 0,01 kg, padahal cancel exact adalah 0,01333 kg. Ini melanggar invariant `data.md:182–187`.
  fix: Tambahkan pengujian amend dengan fractional ratio dan running cancel total. Pastikan pengurangan `allocated_qty` menjaga batas exact BR29.

- id: P3-R3-F4
  severity: medium
  rule: N6, N16
  path: docs/plans/2026-12-24-recommendation-approval.md:304,312–314
  evidence: Be-cancel mendapat izin mengubah `recommendation-stage.shared.ts:203`. Ketentuan basis setelah fork menyatakan file tersebut hanya boleh dibaca, dengan pengecualian file baru T21.
  fix: Selaraskan ownership query tersebut dengan audit T38 dan prosedur perubahan basis setelah fork.

- id: P3-R3-F5
  severity: medium
  rule: PD7, N17, L471
  path: docs/plans/2026-12-24-recommendation-approval.md:151,238–241
  evidence: AC36 memerlukan correction, draft delete, dan revise. T34 berjalan sebelum merge be-core sehingga revise belum tersedia. AC22, AC23e, dan AB3 juga memerlukan perilaku lintas trek, tetapi belum memiliki pembuktian lengkap di T69. Hal serupa berlaku untuk perubahan Priority aktual pada AC15c.
  fix: Tambahkan pembuktian lintas trek tersebut ke T69 dan Coverage matrix. Pertahankan pengujian komponen dengan fixture pada masing-masing trek.

- id: P3-R3-F6
  severity: medium
  rule: BR20, AC45
  path: docs/plans/2026-12-24-recommendation-approval.md:113,206–210
  evidence: T31 mengharapkan 409 `RECOMMENDATION_LEGACY_UNIT` dari preview. `api.md:82,161` dan `flow.md:270–295` menetapkan preview sebagai pembacaan yang mengembalikan hasil classification, termasuk cause `LEGACY`. AC45 menyebut lima signed endpoints.
  fix: Uji preview legacy melalui `skipped[]` dengan cause `LEGACY`. Pertahankan 409 pada signed endpoint sesuai kontrak.

- id: P3-R3-F7
  severity: medium
  rule: BR25, S02, AC32
  path: docs/plans/2026-12-24-recommendation-approval.md:116,283
  evidence: T34 belum menetapkan pengujian activity log draft delete. `deleted-draft.controller.ts:20–26` saat ini menulis satu log per PO tanpa alasan penghapusan. AC32 mewajibkan satu row per unit dengan alasan dan referensi.
  fix: Masukkan controller ke Files T34. Uji penghapusan PO dengan beberapa unit dan verifikasi seluruh atribut activity log.

- id: P3-R3-F8
  severity: medium
  rule: BR22, A29, D13
  path: docs/plans/2026-12-24-recommendation-approval.md:114
  evidence: T32 menetapkan penggunaan helper unit identity, tetapi AC7b belum membuktikan ketiga kolom unit identity pada row `APPROVED`. `data.md:210–212` juga memerlukan assertion bahwa alokasi menunjuk APPROVER non-empty.
  fix: Tambahkan assertion terhadap row `rm_work_order_changes` dan relasi sign-off alokasi yang tersimpan.

- id: P3-R3-F9
  severity: medium
  rule: BR11, BR22, D09, L217
  path: docs/plans/2026-12-24-recommendation-approval.md:116
  evidence: T34 mengubah detail PO untuk `recommendation_lines`, `source_units`, dan `has_recommendation_lines`. Verification belum menguji response detail tersebut. T32 hanya membuktikan snapshot yang tersimpan, sedangkan T58 menguji rendering UI.
  fix: Tambahkan test GET detail dengan beberapa alokasi, source unit, dan Priority snapshot setelah WO berubah. Buktikan query count untuk satu dan banyak baris.

- id: P3-R3-F10
  severity: medium
  rule: D14, T07, PD2
  path: docs/plans/2026-12-24-recommendation-approval.md:117
  evidence: T35 menetapkan pembacaan ulang alokasi setelah lock, tetapi Verification hanya menguji bahwa replace menunggu unit lock. Test tersebut masih dapat lulus apabila pembacaan ulang dihapus.
  fix: Tambahkan deterministic race test yang menambah alokasi pada unit lain antara pembacaan pertama dan pengambilan lock. Harapkan 409 dan rollback.

- id: P3-R3-F11
  severity: medium
  rule: AC55b, R20, L471
  path: docs/plans/2026-12-24-recommendation-approval.md:249,264
  evidence: Coverage matrix menempatkan AC55b hanya pada T26 untuk submit. T33 mencantumkan AC55, tetapi belum menetapkan kasus single-unit approve yang harus menjawab 409 `RECOMMENDATION_SUPPLIER_CHANGED`.
  fix: Tambahkan kasus single-unit approve pada T33 dan Coverage matrix.

- id: P3-R3-F12
  severity: medium
  rule: BR22, R9
  path: docs/plans/2026-12-24-recommendation-approval.md:116
  evidence: T34 menyatakan `PO_ALLOCATED` ditulis sekali per unit. `approval.service.ts:88–109` menulis WO change per alokasi. `flow.md:343–346` menetapkan satu unit event per PO dan unit.
  fix: Uji PO dengan dua alokasi dalam satu unit. Harapkan dua WO change rows dan satu unit event.

- id: P3-R3-F13
  severity: medium
  rule: L009, N16, testing-policy
  path: docs/plans/2026-12-24-recommendation-approval.md:121,151,304,308
  evidence: T39 memerlukan mutasi SQL migration C, tetapi be-cancel tidak memiliki hak tulis migration. T69 juga memerlukan perubahan sementara kode writer, sedangkan ownership integration melarang perubahan production code. Mutation check untuk integration flow tests belum ditetapkan.
  fix: Jalankan mutation check melalui salinan scratch atau dispatch kepada owner terkait. Rekam RED dan GREEN untuk race tests serta flow tests.

- id: P3-R3-F14
  severity: medium
  rule: S15, S22
  path: docs/plans/2026-12-24-recommendation-approval.md:113,115
  evidence: T31 dan T33 menguji rate limit masing-masing endpoint. `api.md:119–120` menetapkan namespace bersama `recommendation-approval`. Dua limiter terpisah dapat meloloskan 20 request per menit.
  fix: Tambahkan test gabungan preview dan approve dengan actor yang sama. Request ke-11 harus menjawab 429.

Coverage: Seluruh struktur plan, T31–T41, disposisi ronde sebelumnya yang relevan, kepemilikan shared files, dependency, Coverage matrix, lima module docs, aturan feature-plan, dan flow §5–§7. Two-phase migration, L215, security checkpoint, CODE review, QA final review, serta rehearsal production dump telah diperiksa.

Limitations: Review statis berdasarkan SHA yang diberikan. Tidak ada perubahan file, test, atau gate yang dijalankan. Pemeriksaan posisi melalui `team:whoami` menggunakan pembacaan Git secara internal dan gagal mengakses `origin/staging`.
## Slice P4

Verdict: REVISE

Summary: **[Certain]** Struktur enam track paralel sudah benar secara umum. Namun, pembagian ownership masih menghalangi implementasi beberapa guard legacy, kontrak Kandidat WO belum lengkap, dan terdapat celah verifikasi frontend serta integrasi.

Round 2 findings now in this slice:
- P1-R2-F2: fixed — T10 mencakup fixture release dan membership legacy secara eksplisit.
- P1-R2-F3: fixed — Pengujian 503 dipindahkan ke task endpoint terkait.
- P1-R2-F6: fixed — T6 mengubah konstanta report dan T10 memperbaiki caller backend.
- P2-R2-F5: fixed — T42 menguji penyimpanan unit identity pada legacy approve.
- P2-R2-F14: fixed — T10 mencakup seluruh caller fixture yang teridentifikasi.
- P3-R2-F8: fixed — T42 mencantumkan suite Forecast RM approve dan correction.
- P3-R2-F9: fixed — T43 menggunakan formula A19 yang benar, termasuk contoh numerik REVISION_REQUIRED.
- P3-R2-F10: fixed — T39 menetapkan mutation check untuk setiap aturan migration C.
- P4-R2-F1: partly fixed — Kasus FQ08 tersedia, tetapi identitas actor dan kepemilikan attempt slot belum eksplisit.
- P4-R2-F2: fixed — T47 mencantumkan file filter, pengujian URL, pagination, parameter request, dan report.
- P4-R2-F3: partly fixed — Ownership dan test stage helper tersedia, tetapi command T48 melewatkan test tersebut.
- P4-R2-F4: partly fixed — T16 menambahkan invalidation helper, tetapi masih melewatkan mutation Kandidat WO.
- P4-R2-F5: fixed — Pengujian append Sheet dipindahkan ke T52 dan kedua respons AC58 tercakup di T51.
- P4-R2-F6: partly fixed — T57 menguji akses forecast-only, tetapi lookup melalui komponen anak dan print belum tercakup.
- P4-R2-F7: fixed — T58 mencakup transport, original version, uncertain outcome, dan resend 404.
- P4-R2-F8: fixed — T59 mencantumkan pengujian respons 2xx yang gagal dibaca.
- P4-R2-F9: fixed — T53 mencantumkan kedua renderer, CONFIRMED_EMPTY, dan regresi legacy.
- P4-R2-F10: fixed — T48 membuktikan totals AC3. T48 dan T58 membuktikan kedua tampilan Priority AC15c.
- P4-R2-F11: fixed — T56 dan T62 menetapkan Codex sebagai reviewer independen tunggal.
- P4-R2-F12: fixed — T72 mempertahankan pengecualian FS12 cancel dialog.
- PS: partly fixed — Seluruh ID numerik dan dependency valid, tetapi beberapa Verification masih belum selaras dengan ownership dan Coverage matrix.

Findings:
- id: P4-R3-F1
  severity: high
  rule: BR27, D14, flow §6.3
  path: docs/plans/2026-12-24-recommendation-approval.md:93,124,312–314
  evidence: T42 mewajibkan closure check setelah unit lock. Transaksi sign-off berada dalam `sign-off.shared.ts:134–135,190–191` dan `sign-off.approver.shared.ts:61–62,112–113`. Kedua file dimiliki be-basis. Selain itu, `po.service.ts:1436–1437,1844–1845` menjalankan allocation gate sebelum candidate hook. Gate lama dapat menghasilkan 422 sebelum guard legacy T42 menghasilkan 409. T11 belum menugaskan perubahan tersebut secara eksplisit.
  fix: Tempatkan guard legacy bersama dan integrasinya dengan transaksi sign-off serta allocation gate dalam be-basis. Pastikan T42 dapat lulus secara independen sebelum be-approve digabungkan.

- id: P4-R3-F2
  severity: high
  rule: BR21, BR27, H06, flow §6.2
  path: docs/plans/2026-12-24-recommendation-approval.md:88,125,139
  evidence: T6 menyebut perubahan enum Candidates, tetapi belum menetapkan kontrak respons Kandidat WO untuk totals dan pembatasan aksi per row. `packages/shared/src/purchase/po/candidates/candidates.schema.ts:47–69` belum memiliki discriminator flow atau `allocated_qty`. FE harus membedakan WO DRAFT legacy dari WO DRAFT hasil revisi tanpa bergantung pada implementasi be-legacy.
  fix: Kunci representasi totals dan discriminator atau capability per row dalam T6. Tambahkan schema test dan gunakan kontrak tersebut pada T43 serta T57.

- id: P4-R3-F3
  severity: medium
  rule: BR21, A19, D09
  path: docs/plans/2026-12-24-recommendation-approval.md:125
  evidence: T43 menyebut filter fully allocated pada `candidates.service.ts:368`. Namun, `candidates.open-work-orders.shared.ts:26–34` sudah membuang WO tersebut sebelum service membacanya. `candidates.units.shared.ts:127–134` juga membatasi hasil menjadi 500 WO. Fixture T43 belum membuktikan totals lengkap melampaui batas lama atau query count untuk satu dan banyak row.
  fix: Cantumkan kedua helper dalam audit T43. Uji totals dengan fully allocated WO dan lebih dari 500 WO, serta query count atau batch shape.

- id: P4-R3-F4
  severity: medium
  rule: FD05, BR14b, BR22
  path: docs/plans/2026-12-24-recommendation-approval.md:97–98,129,139
  evidence: `features/purchase/po/candidates/use.candidates.ts:77–82,95–120,200–213` mengubah WO dan alokasi melalui approve, correction, serta add-to-draft. T16 belum mengalokasikan file tersebut. Selain itu, `ui.md:35` mengharuskan signed actions me-refresh tiga Recommendation lists serta PO list dan detail. T16 belum menyatakan seluruh query root tersebut.
  fix: Tambahkan mutation Kandidat WO dan seluruh query root terdampak ke task pemiliknya. Uji perubahan stage, blocker, totals, dan history setelah mutation.

- id: P4-R3-F5
  severity: medium
  rule: FS12, FQ08, ADR 0015
  path: docs/plans/2026-12-24-recommendation-approval.md:97,130–133
  evidence: T15 mendefinisikan perubahan identitas sebagai perubahan unit atau lifecycle id. ADR 0015 mewajibkan pemeriksaan identitas actor karena idempotency key memiliki scope per actor. T15 juga belum menetapkan komponen yang memiliki attempt slot ketika dialog tersembunyi atau unmount.
  fix: Tambahkan identitas actor dan act-as pada pemeriksaan send. Tetapkan pemilik attempt slot yang tetap mounted. Uji pergantian actor dan hilangnya dialog ketika request masih berjalan.

- id: P4-R3-F6
  severity: medium
  rule: L102, L406
  path: docs/plans/2026-12-24-recommendation-approval.md:130
  evidence: T48 mencantumkan `src/test/components/signature/unit-stage.test.ts`, tetapi hanya menjalankan `test:ui`. `apps/web/vitest.ui.config.ts` hanya memuat test JSX. Test stage helper tersebut baru tercakup pada sweep T54.
  fix: Jalankan `test:logic src/test/components/signature` dalam T48 dan catat RED → GREEN untuk stage baru serta legacy.

- id: P4-R3-F7
  severity: medium
  rule: BR8, AC43, L471
  path: docs/plans/2026-12-24-recommendation-approval.md:133–134,266
  evidence: T52 membuktikan append cursor melalui "Muat lebih banyak". AC43 juga mewajibkan "Setujui Semua yang Siap" membaca 201 ready units dari server, mengirim 200 unit pada aksi pertama, dan menyetujui unit terakhir pada aksi kedua. T51 menggunakan daftar unit palsu dan tidak mencantumkan AC43.
  fix: Tambahkan pengujian alur lengkap AC43 pada T52. Buktikan request pertama, jumlah unit yang menunggu, dan request kedua tanpa bergantung pada halaman Sheet yang sudah dimuat.

- id: P4-R3-F8
  severity: medium
  rule: AC15c, AC27e, L268, N17
  path: docs/plans/2026-12-24-recommendation-approval.md:151,238–241,255,280
  evidence: AC27e mencakup respons `approvers` dari T43 dan `legacy_finished` dari T23, tetapi hanya menunjuk T43. AC15c menggunakan direct Priority update pada T32 dan render terisolasi pada T48 serta T58. Belum tersedia pengujian perubahan Priority melalui writer sebenarnya dan pembacaan snapshot sesudahnya.
  fix: Petakan klausa lokal ke task masing-masing. Tambahkan proof lintas track AC27e dan AC15c pada T69 serta Coverage matrix.

- id: P4-R3-F9
  severity: medium
  rule: BR20, D13, L009
  path: docs/plans/2026-12-24-recommendation-approval.md:126
  evidence: T44 memeriksa urutan pengisian `seq`, tetapi `data.md:173–177` juga mewajibkan insert berikutnya memperoleh `seq` di atas nilai lama terbesar. Mutation check hanya menyebut satu CHECK dan legacy fill, sedangkan T44 menguji beberapa CHECK serta unique index yang sudah dibuat sebelumnya.
  fix: Tambahkan assertion insert setelah migration B. Tetapkan mutation check untuk setiap constraint yang diuji setelah implementasi. Uji backfill dengan dua pemanggil yang bersaing pada release row lock.

- id: P4-R3-F10
  severity: medium
  rule: FA01, R25, L167
  path: docs/plans/2026-12-24-recommendation-approval.md:139
  evidence: T57 menyebut lookup `candidates-card.tsx:44`. Namun, `candidates-approvers.tsx:19` menjalankan query sendiri. `candidates-card.tsx:53` juga mengambil approvers ketika pengguna mencetak laporan. Pemeriksaan awal tab tidak membuktikan jalur print aman untuk token forecast-only.
  fix: Cantumkan seluruh caller approvers. Buktikan token forecast-only tidak mengirim request tersebut ketika membuka tab maupun menggunakan kontrol print yang tersedia.

- id: P4-R3-F11
  severity: medium
  rule: L009
  path: docs/plans/2026-12-24-recommendation-approval.md:151–152
  evidence: T69 menetapkan mutation check untuk setiap race, tetapi tidak untuk integration flow tests. T70 juga menulis pengujian router setelah implementasi tanpa mutation check. Testing policy mewajibkan bukti kegagalan bagi test yang ditulis setelah kode.
  fix: Tetapkan mutation check pada masing-masing integration flow dan pengujian navigasi T70. Simpan RED serta GREEN dalam ledger `integration`.

- id: P4-R3-F12
  severity: low
  rule: L331
  path: docs/plans/2026-12-24-recommendation-approval.md:131,140
  evidence: T49 mengubah komponen Hasil dan T58 mengubah dialog Hapus Draft serta kolom Sumber. Keduanya belum memiliki Verification visual yang eksplisit.
  fix: Tambahkan pemeriksaan visual Hasil, kolom Sumber, dan dialog Hapus Draft.

Coverage: Seluruh plan, disposisi review sebelumnya, T42–T62, keluaran be-basis dan fe-basis, Coverage matrix, ownership, migration A/B, kontrak, launch groups, test slots, security checkpoints, CODE review, ledger, hand-off, merge order, rehearsal, dan QA. Tidak ditemukan Depends edge antartrack paralel setelah Fork SHA.

Limitations: Review statis dan read-only. SHA mengikuti input review. Git, test, gate, database, dan browser tidak dijalankan. DESIGN review yang telah disetujui tidak dibuka kembali.
## Dispositions (orchestrator, 2026-12-24)

Rule: every finding is ACCEPTED. Duplicates share one fix. The split is an approved user decision; these findings fix
its execution. Two findings extend the approved A14 move guard to more writers (same rule, more paths, like PD1).

Directions:
- PF1 Basis scope (P1-R3-F1, P1-R3-F4, P4-R3-F1, P1-R3-F5, P2-R3-F7, P1-R3-F6): be-basis owns every shared primitive
  the tracks call inside a basis file: the legacy closure guard inside the sign-off transactions and the allocation gate,
  a transition interface for `computeUnitStages` that keeps the legacy stage contract, the unit identity helper keyed by
  item, scope, and period (corrections without a WO). Each architecture edge is added in the task that adds its import.
  Audit every direct and transitive fixture caller (the QC fixtures included) and run their suites.
- PF2 One owner per function (P1-R3-F3, P3-R3-F1, P3-R3-F2, P3-R3-F4, P1-R3-F13): `amendPurchaseOrder`,
  `resolveDetail`, and `mapPurchaseOrderDetail` get one owner each. Where two tracks need one function, be-basis adds the
  seam (a helper or an extra field hook) before the fork, and each track fills only its own part. No track writes a basis
  file after the fork. Fix the be-cancel stage-file exception and the T9 document ownership.
- PF3 Legacy refusal scope (P1-R3-F2, P2-R3-F1, P3-R3-F6): follow api.md. Reads answer 200 with `flow` and
  `legacy_finished`; preview lists a legacy unit in `skipped[]` with cause LEGACY; only the five signed endpoints answer
  409 `RECOMMENDATION_LEGACY_UNIT`. Fix N9, T23, T31, and the matrix.
- PF4 Cross-track proofs (P1-R3-F7, P2-R3-F4, P2-R3-F5, P3-R3-F5, P4-R3-F8): every AC or AB clause that needs two
  tracks goes to T69 through the real endpoints (AC15c, AC20c submit clause, AC22, AC23e, AC27e, AC36, AC40c/f, AB3, and
  any other the sweep finds). Keep the component proofs in the tracks.
- PF5 Integration tests (P1-R3-F11, P1-R3-F12, P2-R3-F10, P3-R3-F13, P4-R3-F11): T69 runs before T70. Every integration
  test written after the code (races, flows, navigation) gets a mutation check, run in a scratch copy or dispatched to the
  owner of the code; RED and GREEN go to the integration ledger. Migration C mutations run on a scratch copy.
- PF6 Missed writers and readers (P2-R3-F2, P2-R3-F3, P2-R3-F8, P4-R3-F3, P4-R3-F4, P1-R3-F9, P1-R3-F10, P4-R3-F10):
  the `getForecastRm` path and the scope filter; the FG `plan_purchase` bulk writer gets the A14 move guard (TESTER);
  Prodev corrections gate tests; the Candidates helpers (open work orders, the 500-WO cap); the Kandidat WO and PO command
  mutations and the QC writers in the invalidation audit; every approvers caller; the existing tests whose assertions
  change (for example `use.rm.test.tsx:94-98`).
- PF7 Contract (P4-R3-F2): T6 locks the Kandidat WO response (totals and a per-row flow or capability field) with a
  schema test.
- PF8 Test gaps (P1-R3-F8, P2-R3-F6, P2-R3-F9, P3-R3-F3, P3-R3-F7, P3-R3-F8, P3-R3-F9, P3-R3-F10, P3-R3-F11,
  P3-R3-F12, P3-R3-F14, P4-R3-F5, P4-R3-F6, P4-R3-F7, P4-R3-F9, P4-R3-F12): add each named test and file (draft delete
  log per unit through the controller; one PO_ALLOCATED event per PO and unit; one shared rate limit for preview and
  approve; the replace re-read race; the PO detail response; single-unit SUPPLIER_CHANGED; AC7b identity columns and the
  APPROVER link; amend with a fractional ratio; `seq` after migration B; every GET unit blocker; the Priority write log,
  the 500-row cap, and the stale version; the actor and act-as identity check and the mounted attempt slot; the logic
  suite run of T48; the full AC43 flow; the visual checks).
- PS Rerun the consistency sweep with the cross-track edge check, plus: every function in a shared file has exactly one
  owner, and no track Files entry names a basis file.
