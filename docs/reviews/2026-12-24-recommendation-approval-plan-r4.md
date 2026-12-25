# PLAN review r4 — Recommendation approval

- Reviewed commit: 4a3136a80c (delta 769d83383e..4a3136a80c)
- Reviewer: Codex CLI 0.179.0, model gpt-6.2-sol, effort high, `codex exec -s read-only`, 4 parallel slices
  (P1 contract, basis, fork, merges, integration, QA; P2 be-core; P3 be-approve and be-cancel; P4 be-legacy and FE)
- Codex account: `CODEX_HOME=~/.codex` (the terminal account, promax plan), as the user chose (L658)
- Author: Claude Code (claude-opus-5-5), Orca workers ctx_0658bd9f61ad and ctx_abf03df84cad
- Verdict: REVISE (P1, P2, P3, P4)
- Review checkout: detached scratch checkout at 4a3136a80c; `git status --short` empty before and after

## Slice P1

Verdict: REVISE

Summary: **[Certain]** Pemisahan track, dependency graph, urutan merge, dan delapan security checkpoint sudah tersusun dengan benar. Namun, beberapa perbaikan masih menghalangi basis gate dan menyisakan pembuktian lintas track yang bertentangan dengan aturan bisnis.

Round 3 findings now in this slice:

- P1-R3-F1: partly fixed — T15 memisahkan edge baru, tetapi hitungan import pada edge lama belum disesuaikan.
- P1-R3-F2: fixed — N9 membedakan legacy read, preview, dan signed action.
- P1-R3-F3: fixed — T15 menetapkan seam dan pemilik fungsi setelah fork.
- P1-R3-F4: partly fixed — Guard berada dalam T14, tetapi pengujian caller lama belum sepenuhnya dialokasikan.
- P1-R3-F5: fixed — T11 mempertahankan kontrak stage legacy.
- P1-R3-F6: partly fixed — Audit transitif dan full suite tersedia, tetapi beberapa test legacy memerlukan perubahan ekspektasi sebelum fork.
- P1-R3-F7: partly fixed — T74–T77 tersedia, tetapi AC15c, AB3, dan pembuktian lintas siklus masih bermasalah.
- P1-R3-F8: fixed — T38 membuktikan activity log draft delete per unit melalui controller.
- P1-R3-F9: fixed — T20 mencakup PO command dan QC incoming hooks yang disebut pada ronde sebelumnya.
- P1-R3-F10: fixed — T19 dan T20 mempertahankan assertion invalidation existing.
- P1-R3-F11: fixed — N18 mewajibkan mutation check untuk race, flow, dan navigasi.
- P1-R3-F12: fixed — T74–T78 berjalan berurutan pada satu checkout.
- P1-R3-F13: fixed — Ownership dokumen dan pengecualian `recommendation-stage.shared.ts` sudah diperbaiki.
- P2-R3-F1: fixed — N9 dan T27 menetapkan respons 200 untuk legacy read.
- P2-R3-F4: partly fixed — T76 dan T77 menampung kasus terkait, tetapi skenario Priority masih belum memenuhi stage gate.
- P2-R3-F5: fixed — T30 membuktikan klausa submit AC20c, AC40c, dan AC40f.
- P2-R3-F7: fixed — T12 menerima identitas item, scope, dan period tanpa bergantung pada WO.
- P2-R3-F10: fixed — N18 menetapkan scratch worktree dan bukti RED/GREEN.
- P3-R3-F1: fixed — T15 memberikan seam `active_line_qty` sebelum fork.
- P3-R3-F2: fixed — T15 menambahkan input cancel pada seam amend.
- P3-R3-F4: fixed — Be-cancel hanya membaca `recommendation-stage.shared.ts`.
- P3-R3-F5: partly fixed — Pembuktian integrasi tersedia, tetapi ekspektasi AB3 dan AC15c masih perlu koreksi.
- P3-R3-F6: fixed — Preview legacy menghasilkan `skipped[]` dengan cause `LEGACY`.
- P3-R3-F7: fixed — T38 mencakup controller dan pengujian log per unit.
- P3-R3-F13: fixed — N18 mengalokasikan mutation check pada scratch worktree.
- P4-R3-F1: partly fixed — Guard legacy berada dalam basis, tetapi regresi seluruh caller belum diselesaikan.
- P4-R3-F2: fixed — T6 mengunci `allocated_qty` dan `work_order_flow` beserta schema test.
- P4-R3-F4: fixed — T18–T20 mencakup query root dan mutation Kandidat WO yang disebut pada temuan sebelumnya.
- P4-R3-F5: fixed — T18 menetapkan actor, act-as, lifecycle identity, dan mounted attempt slot.
- P4-R3-F8: partly fixed — T77 mencakup AC27e, tetapi skenario AC15c masih bertentangan dengan stage gate.
- P4-R3-F11: fixed — T74–T78 masing-masing memiliki mutation check.

Findings:

- id: P1-R4-F1
  severity: high
  rule: A02, S1
  path: docs/plans/2026-12-24-recommendation-approval.md:99
  evidence: T15 mempertahankan hitungan 30 import untuk E1–E6. Namun, T36 menambahkan import dari folder recommendation-approval baru melalui E2. `apps/api/src/test/arch/cross-feature-imports.ts:40–52` menghitung setiap import lintas feature. Segment E7–E9 tidak mengakomodasi penambahan import melalui edge existing. Akibatnya, pemeriksaan architecture dapat gagal pada track maupun merge.
  fix: Hitung baseline aktual setelah be-basis. Alokasikan perubahan hitungan import pada edge existing kepada segment pemiliknya. Pertahankan pemeriksaan stale edge dan pemeriksaan gabungan.

- id: P1-R4-F2
  severity: high
  rule: BR27, T02, PF1
  path: docs/plans/2026-12-24-recommendation-approval.md:94,98,100,347
  evidence: T10 mewajibkan caller mempertahankan perilaku lama. T14 memasang guard closure sebelum fork. Namun, unit tanpa WO sekarang termasuk finished legacy atau new-flow dan mendapat 409. `apps/api/src/test/prodev/sign-off/sign-off.routes.test.ts:177–183` dan `apps/api/src/test/forecast/rm/sign-off/sign-off.routes.test.ts:133–137` masih mengharapkan 422 `SIGN_OFF_NO_WORK_ORDER`. Caller Prodev menggunakan transaksi bersama pada `prodev/sign-off/sign-off.service.ts:28–46`. Test Prodev tersebut baru dimiliki be-legacy setelah fork. T16 mewajibkan full API suite hijau sebelum fork.
  fix: Alokasikan fixture dan perubahan assertion yang terdampak closure kepada be-basis. Pertahankan pengujian perilaku lama untuk unfinished legacy. Buktikan ekspektasi baru untuk finished legacy dan new-flow sebelum T16.

- id: P1-R4-F3
  severity: medium
  rule: FD05, BR24, BR15
  path: docs/plans/2026-12-24-recommendation-approval.md:103–104
  evidence: Audit invalidation masih melewatkan writer yang mengubah blocker Recommendation. `apps/web/src/features/purchase/po/use.po-reject-followup.ts:37–41` hanya menginvalidasi PO dan Tracking. Backend `reject-followup.service.ts:95–110` dapat membuka kembali kuantitas PO melalui `REJECT_REPLACE`. Finalize dan unfinalize pada `forecast/rm/use.rm.ts:311–345` juga menggunakan invalidation yang terbatas pada Forecast RM dan Others. Refresh kurs pada `master/exchange-rate/use.exchange-rate.ts:33–43` hanya memperbarui cache kurs. Ketiga jalur memengaruhi blocker yang dibaca Recommendation.
  fix: Masukkan caller tersebut, test existing, dan ownership ke fe-basis. Buktikan refetch blocker `OPEN_PO`, `RM_PERIOD_FINALIZED`, dan `RATE_MISSING` setelah mutation terkait.

- id: P1-R4-F4
  severity: medium
  rule: BR3, BR11, AC15c, PF4
  path: docs/plans/2026-12-24-recommendation-approval.md:161
  evidence: T77 menjalankan PATCH Priority setelah approve dan mengharapkan WO berubah menjadi NON_PRIORITY. `flow.md:79–85` menetapkan bahwa Priority write terhadap unit APPROVED menghasilkan 409. Skenario tersebut tidak dapat membuktikan snapshot Priority melalui endpoint yang sah.
  fix: Selesaikan kuantitas terbuka PO, jalankan revise, lalu PATCH Priority. Pertahankan allocation lama. Buktikan kedua endpoint masih mengembalikan snapshot PRIORITY.

- id: P1-R4-F5
  severity: medium
  rule: R34, BR12, AB3
  path: docs/plans/2026-12-24-recommendation-approval.md:159
  evidence: T75 mengharapkan approve yang berjalan setelah revise mendapat 409 melalui fingerprint check. Setelah revise berhasil, stage adalah REVISION_REQUIRED. Sesuai `flow.md:117–119`, pemeriksaan stage mendahului id dan fingerprint. Approve tersebut harus berhenti pada `WRONG_STAGE`.
  fix: Selaraskan assertion race AB3 dengan urutan pemeriksaan R34. Pertahankan pengujian fingerprint tersendiri pada unit yang memenuhi stage dan sign-off id yang diperlukan.

- id: P1-R4-F6
  severity: medium
  rule: BR12, N17, L471, PF4
  path: docs/plans/2026-12-24-recommendation-approval.md:158–161,202–210
  evidence: AC16b, AC16i, AC16j, dan AB8 membutuhkan approve, revise, serta submit dari dua track berbeda. T37 secara eksplisit membangun siklus tersebut melalui direct fixture rows. T75–T77 belum menguji replay key lama, old MAKER id, atau bound setelah siklus revisi nyata. AC54b juga memiliki klausa kedua tentang replay ketika request menunggu lock, tetapi T74 hanya menyebut penambahan 20 WO oleh writer.
  fix: Tambahkan pembuktian melalui endpoint nyata untuk siklus approve–revise–submit–approve, replay key lama, stale sign-off id, dan kedua klausa AC54b. Perbarui N17 dan Coverage matrix. Terapkan mutation check N18.

- id: P1-R4-F7
  severity: medium
  rule: N6, N16, flow §7
  path: docs/plans/2026-12-24-recommendation-approval.md:152–157,222–223
  evidence: T68 dapat menggabungkan be-core ketika track lain masih berjalan. N6 kemudian mengharuskan setiap track menggabungkan `<branch>` apabila basis memerlukan perbaikan. Jika perbaikan terjadi setelah T68, track lain ikut menerima perubahan be-core. Diff CODE review dari Fork SHA tidak lagi hanya mencakup keluaran pemilik track tersebut.
  fix: Selesaikan perubahan basis dan review ulang sebelum merge pertama. Jika perubahan basis diperlukan sesudah merge dimulai, gunakan fix branch dengan scope yang terisolasi. Tetapkan kembali baseline review yang relevan dan jalankan ulang gate terdampak.

Coverage: Seluruh plan T1–T87 dibaca. Pemeriksaan mendalam mencakup T1–T23 dan T68–T87, lima module docs, disposisi DESIGN D1–D9, R1–R37, G1–G5, L1–L4, disposisi PLAN PD1–PD10, PE1–PE9, PF1–PF8 dan PS, `feature-plan` beserta referensinya, flow §5–§7, serta source caller terkait. Tidak ditemukan Depends edge antarenam track paralel. Launch group L215, two-phase migration, security checkpoint, CODE review, ledger per track, test slot, serta rehearsal dan tahapan QA sudah tercantum.

Limitations: Review statis berdasarkan commit yang diberikan. Tidak ada file yang diubah, perintah Git, test, gate, atau rehearsal database yang dijalankan. DESIGN yang telah disetujui tidak dibuka kembali. Pemeriksaan mendalam T24–T67 menjadi tanggung jawab slice terkait.
## Slice P2

Verdict: REVISE  
Summary: **[Certain]** Sebagian besar perbaikan ronde 3 sudah diterapkan. Namun, masih ada jalur perubahan keanggotaan unit yang melewati guard, kontrak filter Prodev yang belum lengkap, serta pembuktian lintas track yang belum dapat dijalankan sesuai rencana.

Round 3 findings now in this slice:

- P1-R3-F1: fixed — T15 menyediakan segment architecture, sedangkan T25 dan T26 menambahkan E8 dan E9 bersama import-nya.
- P1-R3-F2: partly fixed — Status pembacaan legacy sudah 200, tetapi N9 masih menetapkan field yang melebihi kontrak endpoint.
- P1-R3-F7: partly fixed — Pembuktian dipindahkan ke T74–T77, tetapi AC15c dan AB3 masih bermasalah.
- P1-R3-F11: fixed — N18 mewajibkan mutation check untuk seluruh integration tests.
- P1-R3-F12: fixed — T74–T78 memiliki dependency berurutan.
- P2-R3-F1: partly fixed — T27 dan T28 menerima unit legacy dengan status 200. Ketidaksesuaian response field pada N9 masih terbuka.
- P2-R3-F2: fixed — T29 mencakup `getForecastRm`, scope filter sebelum pagination, dan pengujian URL publik.
- P2-R3-F3: fixed — T25 mencakup bulk writer FG `plan_purchase`.
- P2-R3-F4: partly fixed — T75–T77 mencakup skenario yang diminta, tetapi dua urutan pengujian masih bertentangan dengan stage gate.
- P2-R3-F5: fixed — T30 membuktikan klausa submit AC20c, AC40c, dan AC40f dengan dependency yang benar.
- P2-R3-F6: partly fixed — Query-count test sudah benar. Pembuktian beberapa blocker dalam satu unit masih belum ada.
- P2-R3-F7: fixed — T12 menggunakan item, scope, dan period. T24 menguji correction tanpa WO.
- P2-R3-F8: fixed — T24 mencakup `setCorrections`, held-lock test, dan perubahan kumpulan bulan.
- P2-R3-F9: fixed — T29 mencakup activity log, batas 500 row, dan stale version.
- P2-R3-F10: fixed — N18 dan T74–T78 menetapkan mutation check beserta bukti RED dan GREEN.
- P3-R3-F5: partly fixed — Skenario integrasi sudah dialokasikan, tetapi AC15c dan AB3 masih memerlukan koreksi.
- P3-R3-F13: fixed — Mutation check menggunakan scratch worktree.
- P4-R3-F8: partly fixed — AC27e tercakup di T77. Skenario perubahan Priority masih membutuhkan transisi revisi.
- P4-R3-F11: fixed — N18 mencakup integration flow dan navigation tests.
- PS: partly fixed — Dependency dan pembagian track sudah konsisten secara umum. Masih terdapat ketidaksesuaian kontrak dan Verification.

Findings:

- id: P2-R4-F1  
  severity: high  
  rule: design, BR3, BR7, D14  
  path: apps/api/src/modules/application/item/item-trash.service.ts:120–156  
  evidence: `sign-off-content.shared.ts:87–98` mengecualikan item dalam Trash dari isi unit. Restore mengubah `deleted_at` tanpa unit lock. Item X dengan WO positif dapat dimasukkan ke Trash ketika unit masih DRAFT. Setelah unit disetujui tanpa X, restore memasukkan kembali WO X yang masih DRAFT ke unit APPROVED. Stage tetap APPROVED menurut `flow.md:16`. T25 dan T26 belum mencakup jalur ini.  
  fix: Perluas guard ke perubahan keanggotaan unit melalui Trash dan restore. Tambahkan pengujian restore terhadap unit WAITING_APPROVAL dan APPROVED, termasuk jalur Trash FG dengan penghapusan recipe.

- id: P2-R4-F2  
  severity: high  
  rule: design, BR1, BR2, H06, flow §6.2  
  path: docs/plans/2026-12-24-recommendation-approval.md:90,113  
  evidence: T6 mengunci filter `priority` Prodev tanpa parameter periode. `packages/shared/src/prodev/recommendation.schema.ts:10–15,58–66` menunjukkan bahwa list mencakup seluruh Projection dan satu item dapat memiliki WO beberapa bulan. Item dengan Priority Januari dan Non-Priority Februari menghasilkan request filter yang sama untuk kedua periode. T52 juga membutuhkan perilaku sesuai periode WO yang dipilih.  
  fix: Kunci parameter bulan dan tahun untuk filter Priority Prodev sebelum fork. Uji item yang memiliki Priority berbeda pada dua bulan, termasuk filter sebelum pagination.

- id: P2-R4-F3  
  severity: medium  
  rule: R34, AB3, D14  
  path: docs/plans/2026-12-24-recommendation-approval.md:159  
  evidence: T75 mengharapkan approve yang berjalan setelah revise ditolak oleh fingerprint check. Revise mengubah stage menjadi REVISION_REQUIRED. Menurut `flow.md:117–119`, approve harus berhenti pada `WRONG_STAGE` sebelum mencapai fingerprint check.  
  fix: Uji penolakan race melalui stage gate sesuai R34. Pertahankan pengujian fingerprint sebagai kasus terpisah pada T36.

- id: P2-R4-F4  
  severity: medium  
  rule: BR3, BR11, AC15c  
  path: docs/plans/2026-12-24-recommendation-approval.md:161  
  evidence: T77 menjalankan perubahan Priority melalui PATCH setelah approve. T29 menolak Priority write pada unit APPROVED. Draft PO yang masih terbuka juga menghalangi revise menurut BR15.  
  fix: Lengkapi urutan pengujian dengan penutupan kuantitas PO tanpa menghapus alokasi, revise, PATCH Priority, kemudian kedua pembacaan snapshot.

- id: P2-R4-F5  
  severity: medium  
  rule: PF4, N17, L268, L471  
  path: docs/plans/2026-12-24-recommendation-approval.md:158–162  
  evidence: AC16b, AC16i, dan AC16j menggunakan direct fixture untuk revise dan submit pada T37. AC43 menggunakan pembuktian list pada T27 dan UI pada T57. Integration tasks belum membuktikan siklus replay tersebut melalui endpoint sebenarnya, atau membaca READY kembali setelah batch pertama mengurangi jumlah unit.  
  fix: Tambahkan pembuktian lintas track untuk siklus idempotency setelah revise dan submit. Tambahkan alur GET READY, approve 200 unit, GET READY kembali, lalu approve unit terakhir. Perbarui Coverage matrix dan catat mutation check.

- id: P2-R4-F6  
  severity: medium  
  rule: PF3, H06, BR27  
  path: docs/plans/2026-12-24-recommendation-approval.md:229–235  
  evidence: N9 menyatakan bahwa keempat endpoint baca mengembalikan `flow` dan `legacy_finished`. `api.md:73–76,154–155` menetapkan `legacy_finished` pada GET unit, `flow` pada row GET units, serta envelope tersendiri untuk draft-pos dan history. N9 juga belum membedakan penolakan legacy pada request tunggal dari cause `LEGACY` pada bulk request sesuai `api.md:139–146,278–281`.  
  fix: Nyatakan response legacy per endpoint. Pertahankan kontrak paged reads serta hasil `SKIPPED` pada bulk action.

- id: P2-R4-F7  
  severity: medium  
  rule: BR24, D09, L471  
  path: docs/plans/2026-12-24-recommendation-approval.md:111  
  evidence: T27 menetapkan satu test per blocker. Seluruh test tersebut dapat lulus apabila implementasi hanya mengembalikan blocker pertama. `api.md:156` mewajibkan seluruh cause dari satu unit.  
  fix: Tambahkan fixture satu unit dengan beberapa blocker sekaligus. Assert seluruh cause, owner, action, dan rows yang relevan.

- id: P2-R4-F8  
  severity: medium  
  rule: BR22, R21, A29  
  path: docs/plans/2026-12-24-recommendation-approval.md:112  
  evidence: T28 menguji penempatan history lama dan baru. Namun, Verification belum menguji `unit_known`, pengurutan gabungan history, atau pencegahan duplikasi event `PO_ALLOCATED`. Ketiganya ditetapkan dalam `api.md:180–195`.  
  fix: Tambahkan assertion `unit_known` untuk row lama dan baru, pagination atas history gabungan, serta fixture yang memiliki WO change dan unit event `PO_ALLOCATED` untuk PO yang sama.

- id: P2-R4-F9  
  severity: medium  
  rule: D09, T09, L167  
  path: docs/plans/2026-12-24-recommendation-approval.md:113  
  evidence: T29 menambahkan filter dan pembacaan alokasi pada tiga list. Verification hanya merinci pengujian filter sebelum pagination melalui endpoint RM. Tidak ada assertion query count atau batch shape untuk ketiga list. `docs/conventions/testing-policy.md:15` mewajibkan pembuktian satu dan banyak row.  
  fix: Tambahkan route test Prodev dan Discontinue untuk filter serta kedua response field. Uji batch shape pada setiap list. Cantumkan `rm-forecast.mapper.utils.ts` secara eksplisit dalam Files dan Ownership.

- id: P2-R4-F10  
  severity: medium  
  rule: BR13, BR14, BR12, G5  
  path: docs/plans/2026-12-24-recommendation-approval.md:115  
  evidence: T31 belum menetapkan pengujian backend untuk hasil bulk campuran dan seluruh unit dilewati. AC64 membuktikan rendering frontend melalui T55, sedangkan `api.md:145–146,160` mewajibkan hasil dan count per unit dari server. Implementasi yang membatalkan seluruh request ketika satu unit gagal masih dapat lolos dari kasus AC17–AC20 yang disebut T31.  
  fix: Uji reject dan confirm-empty dengan hasil campuran serta seluruh unit dilewati. Assert status 200, cause, count, perubahan database, dan replay hasil pertama.

- id: P2-R4-F11  
  severity: medium  
  rule: D14, T07, L381, L475  
  path: docs/plans/2026-12-24-recommendation-approval.md:108,198–200  
  evidence: N3 mewajibkan held-lock test untuk setiap WO writer. T24 hanya merinci race AC20d dan held-lock test Prodev corrections. Pengujian tersebut belum membuktikan secara independen gate General reset, Prodev discard, Prodev upsert, dan Discontinue save.  
  fix: Tetapkan held-lock test per writer dan buktikan bahwa pemeriksaan stage berjalan setelah lock diperoleh.

Coverage: Seluruh plan, T24–T34 secara mendalam, bagian relevan kelima module docs, disposisi review sebelumnya, delta ronde 4, `feature-plan`, flow §5–§7, dan source terkait. Tidak ditemukan Depends edge antartrack paralel pada be-core. Launch groups, security checkpoint T33, CODE review T34, ledger, test slot, dan urutan merge sudah tersedia.

Limitations: Review statis dalam sandbox read-only. SHA mengikuti input pengguna. Tidak ada file yang diubah, perintah Git, test, gate, atau rehearsal database yang dijalankan.
## Slice P3

Verdict: REVISE

Summary: **[Certain]** Struktur track paralel, security checkpoint, CODE review, ledger, dan urutan merge sudah lengkap. Namun, masih ada risiko integritas alokasi saat amend, konflik pada guard replace, dan pembuktian lintas track yang belum lengkap.

Round 3 findings now in this slice:

- P3-R3-F1: fixed — T15 menyediakan seam `active_line_qty` sebelum fork.
- P3-R3-F2: fixed — T15 menyediakan input tambahan untuk `planAmendLineQuantity` dengan ownership terpisah.
- P3-R3-F3: partly fixed — Pengujian fractional ratio tersedia, tetapi T43 masih mencampur satuan dalam perhitungan amend.
- P3-R3-F4: fixed — `recommendation-stage.shared.ts` menjadi read-only bagi be-cancel.
- P3-R3-F5: partly fixed — T75–T77 menyediakan integration tests, tetapi skenario AC15c belum dapat dijalankan sebagaimana ditulis.
- P3-R3-F6: fixed — T35 menetapkan respons 200 dengan cause `LEGACY`.
- P3-R3-F7: fixed — T38 mencakup controller dan pengujian activity log per unit.
- P3-R3-F8: fixed — T36 menguji ketiga kolom identity dan relasi APPROVER non-empty.
- P3-R3-F9: fixed — T39 menguji response detail, Priority snapshot, dan query count.
- P3-R3-F10: fixed — T40 mencakup deterministic race dan rollback replace.
- P3-R3-F11: fixed — T37 mencakup single-unit `RECOMMENDATION_SUPPLIER_CHANGED`.
- P3-R3-F12: fixed — T39 membedakan WO change per alokasi dan unit event per PO dan unit.
- P3-R3-F13: fixed — N18 menyediakan scratch worktree dan bukti RED/GREEN.
- P3-R3-F14: fixed — T37 menguji batas gabungan lima preview dan lima approve.
- P1-R3-F1: fixed — T15 dan T35 mengalokasikan E7 bersama import.
- P1-R3-F3: fixed — T15 menyediakan seam untuk ketiga fungsi yang sebelumnya tumpang tindih.
- P1-R3-F4 / P4-R3-F1: fixed — T14 menempatkan legacy guard dalam transaksi basis.
- P1-R3-F7 / P2-R3-F4 / P4-R3-F8: partly fixed — Integration tasks tersedia, tetapi skenario AC15c dan AC55 perlu diperbaiki.
- P1-R3-F8: fixed — T38 menguji atribut activity log draft delete.
- P1-R3-F11 / P2-R3-F10 / P4-R3-F11: fixed — N18 mewajibkan mutation check setiap integration flow.
- P1-R3-F12: fixed — T74–T78 memiliki dependency berurutan.
- P1-R3-F13: fixed — Ownership basis mengecualikan perubahan `recommendation-stage.shared.ts` setelah fork.
- P2-R3-F7: fixed — T12 menyediakan helper identity berdasarkan item, scope, dan period.
- PS: partly fixed — Masih terdapat konflik ownership dan pembuktian yang mendahului task implementasinya.

Findings:

- id: P3-R4-F1
  severity: high
  rule: BR29, R28, D13
  path: docs/plans/2026-12-24-recommendation-approval.md:127
  evidence: T43 mengarahkan kedua perhitungan amend untuk membaca `cancelled_line_qty × n / d`. Namun, `amend.utils.ts:163–164` menghitung sisa manual dalam satuan PO. Contoh, PO 4 ROLL berisi alokasi 300 PCS dan manual 1 ROLL. Setelah cancel alokasi 1 ROLL, amend menjadi 2 ROLL harus mengurangi manual 1 ROLL dan alokasi 100 PCS. Penggunaan nilai 100 PCS pada perhitungan manual menghasilkan manual negatif.
  fix: Gunakan `cancelled_line_qty` langsung untuk menghitung sisa manual. Gunakan hasil konversi exact untuk menentukan batas pengurangan `allocated_qty`. Uji hasil kedua kuantitas setelah amend.

- id: P3-R4-F2
  severity: high
  rule: BR28, AC41, AC47, L446
  path: docs/plans/2026-12-24-recommendation-approval.md:98
  evidence: T14 memasang penolakan new-flow dalam `assertAllocationStage`, sedangkan T40 harus mengizinkan replace yang mempertahankan alokasi Recommendation. `po.service.ts:1404–1406,1843–1845` menjalankan gate terhadap seluruh WO yang dikunci. Input gate saat ini tidak membedakan alokasi baru, kenaikan kuantitas, dan alokasi yang tetap. Tabel ownership melarang perubahan fungsi gate setelah T14.
  fix: Siapkan seam gate pada T14 yang membedakan validasi lock set dari pemeriksaan alokasi baru atau bertambah. T40 menggunakan seam tersebut dan menguji replace yang mempertahankan alokasi serta replace yang mencoba menambahnya.

- id: P3-R4-F3
  severity: medium
  rule: BR3, BR15, AC15c, PF4
  path: docs/plans/2026-12-24-recommendation-approval.md:161
  evidence: T77 menjalankan `PATCH work-orders/priority` setelah approve. Unit masih APPROVED, sehingga BR3 mewajibkan 409. Draft PO yang masih terbuka juga menghalangi revise menurut BR15. Direct update T36 dan T39 belum membuktikan alur perubahan Priority melalui endpoint sebenarnya.
  fix: Lengkapi skenario dengan penyelesaian PO yang mempertahankan alokasinya, revise, perubahan Priority melalui PATCH, dan pembacaan kedua snapshot.

- id: P3-R4-F4
  severity: medium
  rule: AC55, R20, D14, PF4
  path: docs/plans/2026-12-24-recommendation-approval.md:158
  evidence: T74 menyebut supplier update T26 sebagai writer untuk AC55. `supplier.service.ts:143–169` mengubah atribut supplier dan mengambil domain lock eksklusif. Perubahan preferred supplier antar-supplier dalam kategori yang sama terjadi melalui `replaceItemSuppliers` pada `item.service.ts:757` dan `item-supplier.service.ts:270–305`.
  fix: Gunakan item save yang benar-benar mengganti preferred supplier. Buktikan kedua varian AC55, termasuk ketika supplier tujuan sudah berada dalam locked supplier set.

- id: P3-R4-F5
  severity: medium
  rule: AC37, S02, PE1
  path: docs/plans/2026-12-24-recommendation-approval.md:120
  evidence: T36 mewajibkan AC37 lulus, termasuk activity log yang mencatat Manager SC. Implementasi activity log approve baru ditugaskan pada T37 di baris 121.
  fix: Pindahkan pembuktian klausa activity log AC37 ke T37 dan perbarui Coverage matrix, atau implementasikan activity log dalam T36.

- id: P3-R4-F6
  severity: medium
  rule: N16, L228, BR2
  path: docs/plans/2026-12-24-recommendation-approval.md:370
  evidence: `mapWorkOrderCoverage` dimiliki be-cancel, tetapi T29 mengubah hasil `listWorkOrders`. `rm-forecast.service.ts:542,553–579,618–649` menunjukkan mapper tersebut membentuk response dan belum membawa Priority. Perhitungan alokasinya pada baris 583–604 sudah menggunakan selisih dalam satuan item.
  fix: Tetapkan be-core sebagai pemilik mapper untuk perubahan field list. Be-cancel mengaudit perhitungan yang ada secara read-only, atau siapkan seam sebelum fork.

- id: P3-R4-F7
  severity: medium
  rule: BR10, BR28, A16, L471
  path: docs/plans/2026-12-24-recommendation-approval.md:124
  evidence: T40 menetapkan pengecualian Recommendation draft dari `findMergeDrafts`. Verification belum menetapkan pengujian supplier comparison dan legacy add-to-draft terhadap draft tersebut. AC41b dan AC41c menguji replace, sehingga dapat lulus walaupun pencarian merge masih menawarkan Recommendation draft.
  fix: Uji bahwa supplier comparison tidak menawarkan draft tersebut. Tambahkan integration test legacy add-to-draft yang membuat draft lain tanpa mengubah Recommendation draft.

- id: P3-R4-F8
  severity: medium
  rule: AC23f, BR16, BR29, PF4
  path: docs/plans/2026-12-24-recommendation-approval.md:160
  evidence: T43 menguji hasil cancel 100 PCS, tetapi AC23f juga mensyaratkan floor WO 100 PCS. Implementasi writer floor berada pada T24 di be-core. T76 belum menguji cancel dengan rasio melalui cancel endpoint dan WO writer sebenarnya.
  fix: Tambahkan integration test cancel 1 ROLL dari alokasi 200 PCS dengan rasio 100. Buktikan WO save pada 100 PCS diterima dan di bawah 100 PCS ditolak.

Coverage: Seluruh plan T1–T87 untuk struktur dan dependency, pemeriksaan mendalam T35–T46, basis seams, shared files, Coverage matrix, T74–T77, disposisi review sebelumnya, module docs terkait, two-phase migration, launch groups L215, security checkpoints, CODE review, test slots, ledger, rehearsal, dan QA. Tidak ditemukan Depends edge antartrack paralel setelah Fork SHA.

Limitations: Review statis dan read-only. SHA mengikuti input pengguna. `team:whoami` gagal membaca `origin/staging`. Tidak ada file yang diubah, perintah Git langsung, test, gate, atau rehearsal database yang dijalankan. DESIGN review yang sudah APPROVED tidak dibuka kembali.
## Slice P4

Verdict: REVISE
Summary: **[Certain]** Struktur track paralel sudah memenuhi sebagian besar ketentuan. Namun, integrasi guard legacy masih berpotensi menghambat transaksi yang sah, dan beberapa pengujian serta caller frontend belum tercakup.

Round 3 findings now in this slice:

- P1-R3-F2: fixed — T27, T48, dan N9 membedakan pembacaan legacy dari signed action.
- P1-R3-F4: fixed — T14 memasang guard pada keempat transaksi sign-off, termasuk Discontinue.
- P1-R3-F5: fixed — T11 mempertahankan kontrak stage legacy.
- P1-R3-F6: fixed — T10 memperluas audit fixture dan T16 menjalankan seluruh suite API.
- P1-R3-F7: fixed — T76 dan T77 mencakup pembuktian integrasi yang disebut dalam temuan.
- P1-R3-F9: partly fixed — T20 mencakup PO command dan QC Incoming, tetapi melewatkan Reject Follow-up.
- P1-R3-F10: fixed — T19 mencantumkan perubahan assertion invalidation yang sudah ada.
- P1-R3-F11: fixed — N18 mewajibkan mutation check pada seluruh pengujian integrasi.
- P1-R3-F12: fixed — T74–T78 berjalan berurutan.
- P2-R3-F4: fixed — Pembuktian lintas track berpindah ke T75–T77.
- P2-R3-F7: fixed — T12 menerima identitas item, scope, dan periode untuk correction tanpa WO.
- P2-R3-F10: fixed — N18 menyediakan scratch worktree untuk mutation check.
- P3-R3-F5: fixed — T75–T77 mencakup pembuktian lintas track yang diminta.
- P3-R3-F13: fixed — Mutation check migration dan integration memiliki prosedur serta ledger.
- P4-R3-F1: partly fixed — T14 menyediakan guard bersama, tetapi integrasi add-to-draft masih belum lengkap.
- P4-R3-F2: fixed — T6 mengunci `allocated_qty` dan `work_order_flow` beserta schema test.
- P4-R3-F3: fixed — T48 mencakup kedua helper, 501 WO, dan query-count test.
- P4-R3-F4: fixed — T18–T20 mencakup mutation Kandidat WO dan query root yang disebut sebelumnya.
- P4-R3-F5: fixed — T18 dan T53 menetapkan identitas actor, act-as, serta mounted attempt slot.
- P4-R3-F6: fixed — T53 menjalankan suite logic untuk stage helper.
- P4-R3-F7: fixed — T57 mencakup alur persetujuan 201 unit dalam dua aksi.
- P4-R3-F8: fixed — T77 membuktikan AC15c dan AC27e melalui endpoint sebenarnya.
- P4-R3-F9: fixed — T49 mencakup insert setelah migration B, mutation check, dan concurrent backfill.
- P4-R3-F10: fixed — T62 mencakup ketiga caller approvers, termasuk print.
- P4-R3-F11: fixed — T74–T78 mencakup mutation check.
- P4-R3-F12: fixed — T54 dan T63 mencantumkan pemeriksaan visual.

Findings:

- id: P4-R4-F1
  severity: high
  rule: BR27, D14, N16
  path: docs/plans/2026-12-24-recommendation-approval.md:98,131,366
  evidence: `candidates.service.ts:111–114,548` menjalankan pemeriksaan awal yang menolak WO DRAFT dengan 403 sebelum allocation gate. Selain itu, `po.service.ts:1806,1844` meneruskan seluruh WO dalam replacement kepada `assertAllocationStage`. Penambahan WO legacy B dapat tertolak karena draft yang sama sudah memuat WO legacy A yang selesai. T47 tidak memiliki ownership `replaceDraft` untuk menyelesaikan kasus tersebut sebelum merge T40.
  fix: Selesaikan interface pemeriksaan allocation sebelum fork. Bedakan WO target penambahan dari alokasi lama yang dipertahankan. Uji penolakan WO new-flow DRAFT dan keberhasilan penambahan WO legacy B pada draft tersebut.

- id: P4-R4-F2
  severity: medium
  rule: BR27, AC27c, L471
  path: docs/plans/2026-12-24-recommendation-approval.md:131
  evidence: T47 menetapkan 409 untuk setiap endpoint lama. `api.md:208,235` menetapkan kegagalan bulk per row. Kontrak `candidates.schema.ts:100–115` mempertahankan respons 200 dengan hasil individual. Verification belum membuktikan mixed bulk request berisi ketiga jenis unit.
  fix: Uji satu bulk request dengan legacy unfinished, legacy finished, dan new-flow. Harapkan 200, satu keberhasilan, dua kode kegagalan yang sesuai, serta perubahan data hanya pada WO yang sah.

- id: P4-R4-F3
  severity: medium
  rule: S05
  path: docs/plans/2026-12-24-recommendation-approval.md:98
  evidence: `po.route.ts:99` menerima permission tulis dari salah satu kategori. `po.service.ts:1436–1438` menjalankan allocation gate sebelum pemeriksaan permission kategori PO. Guard baru berpotensi mengungkap flow atau status penutupan unit kepada actor dari kategori lain.
  fix: Tetapkan pemeriksaan permission kategori sebelum guard legacy. Tambahkan pengujian cross-category yang mengharapkan 403 tanpa mengungkap status unit.

- id: P4-R4-F4
  severity: medium
  rule: BR21, A19, L471
  path: docs/plans/2026-12-24-recommendation-approval.md:132
  evidence: Fixture T48 hanya membuktikan WO APPROVED dan DRAFT yang memiliki alokasi positif. `candidates.units.shared.ts:73` saat ini memasukkan WO berdasarkan stage unit. DRAFT tanpa alokasi pada WAITING_APPROVAL dapat ikut terbaca. Sebaliknya, `fetchReservedByWorkOrder` pada `po.service.ts:969–977` mengecualikan PO CANCELLED sehingga keberadaan alokasi tidak dapat ditentukan dari hasil tersebut.
  fix: Uji DRAFT tanpa alokasi yang harus dikecualikan dan DRAFT dengan alokasi yang telah seluruhnya dibatalkan yang harus tetap dihitung. Pisahkan pemeriksaan keberadaan alokasi dari nilai totalnya.

- id: P4-R4-F5
  severity: medium
  rule: FD05, PF6, PE8
  path: docs/plans/2026-12-24-recommendation-approval.md:103–104
  evidence: `use.po-reject-followup.ts:37–40` hanya menginvalidasi PO dan Tracking. Backend `reject-followup.service.ts:95–110` menulis quantity correction dan mengubah open quantity yang dibaca blocker revise. T20 tidak mengalokasikan hook tersebut.
  fix: Tambahkan hook Reject Follow-up dan `use.po-reject-followup.test.tsx` ke T20. Buktikan blocker Recommendation diperbarui setelah mutation.

- id: P4-R4-F6
  severity: medium
  rule: FD04, L167, PD9
  path: docs/plans/2026-12-24-recommendation-approval.md:136
  evidence: T52 melewatkan `use.rm-tmp.ts:127–148`, yang membentuk query layar `/forecast/rm-tmp`. T53 justru mencantumkan komponen layar tersebut. T52 juga melewatkan `use.discontinue.ts:65–110`, yang memiliki kontrol URL dan pagination material.
  fix: Cantumkan kedua hook dalam Files T52. Uji penerusan Priority, perubahan URL, reset halaman, dan penghapusan filter melalui caller tersebut.

- id: P4-R4-F7
  severity: medium
  rule: BR8, AC43c, L471
  path: docs/plans/2026-12-24-recommendation-approval.md:140–141,306
  evidence: T57 membatasi pembuktian AC43c pada counts tab Sheet. AC43c juga mewajibkan jumlah unit kosong pada dialog serta pengisian batch setelah 200 unit stale dikecualikan. T56 menggunakan daftar unit palsu tanpa menetapkan kasus AC43c.
  fix: Tambahkan pengujian dialog melalui Sheet. Buktikan checkbox hanya menghitung unit kosong yang memenuhi syarat dan batch menggunakan READY dari seluruh halaman server.

- id: P4-R4-F8
  severity: medium
  rule: BR20, A27, D13
  path: docs/plans/2026-12-24-recommendation-approval.md:133
  evidence: AC27b dan AC27d menggunakan WO yang APPROVED. Verification T49 hanya menyebut `legacy fill` secara umum. `data.md:249–253,275–284` juga mewajibkan unit dengan active sign-off atau alokasi, termasuk DRAFT. Referensi unique index pada baris 193–199 melewatkan tiga partial unique index legacy pada baris 83.
  fix: Tetapkan fixture untuk setiap alasan membership, ketiga scope, unit tanpa membership, serta kondisi yang tumpang tindih. Uji ketiga partial unique index legacy dan mutation check masing-masing.

- id: P4-R4-F9
  severity: medium
  rule: FA01, BR21, R25
  path: docs/plans/2026-12-24-recommendation-approval.md:146,162
  evidence: `po-list-page.test.tsx:22–25,74–79` memalsukan router dan langsung merender halaman. T78 hanya menguji navigasi dengan kategori dari link Recommendation. Belum ada pembuktian guard pada URL `/purchase/po` tanpa parameter dan akses tab PO lain oleh token forecast-only.
  fix: Tambahkan pengujian router pada T62 untuk URL awal, kategori yang diizinkan, dan penolakan tab PO lainnya. Petakan pembuktian UI AC28b pada Coverage matrix.

- id: P4-R4-F10
  severity: medium
  rule: BR10, BR28, A16, N17
  path: docs/plans/2026-12-24-recommendation-approval.md:124,131,161
  evidence: T40 mengubah `findMergeDrafts`, sedangkan T47 mengubah caller legacy add-to-draft. T77 belum menguji add-to-draft legacy terhadap Draft PO yang benar-benar dihasilkan oleh approve. AC41b dan AC41c menguji replacement langsung.
  fix: Tambahkan pembuktian integrasi dengan Draft PO hasil approve dan WO legacy yang sah dari supplier yang sama. Pastikan add-to-draft tidak memilih atau mengubah Draft PO Recommendation.

Coverage: Seluruh struktur plan T1–T87, pemeriksaan mendalam T47–T67, keluaran basis terkait, Coverage matrix, disposisi PF1–PF8 dan PS, serta bagian relevan kelima module docs. Tidak ditemukan Depends edge antartrack paralel setelah fork. Launch group, security checkpoint, CODE review, ledger, hand-off, test slot, rehearsal, dan QA tercantum.

Limitations: Review statis dalam sandbox read-only berdasarkan SHA yang diberikan. Tidak ada file yang diubah. Git, test, gate, dan rehearsal database tidak dijalankan. DESIGN review yang telah disetujui tidak dibuka kembali.
## Dispositions (orchestrator, 2026-12-24)

Rule: every finding is ACCEPTED. Duplicates share one fix. Round 5 is the last round of the cap.
Two findings extend approved rules to more paths: the A14 membership guard to item Trash and restore (P2-R4-F1), and the
Priority filter of the Prodev list to a month and year parameter (P2-R4-F2), because one Prodev item has WOs in several
months. Neither adds a business rule.

Directions:
- PG1 Basis seams (P1-R4-F1, P1-R4-F2, P3-R4-F2, P4-R4-F1, P4-R4-F3): measure the architecture import counts after
  be-basis and give each count change to the track that adds the import. be-basis fixes the existing tests that the
  closure guard changes. T14 splits the allocation gate: the lock-set check stays, the refusal applies only to a new or
  higher allocation; Candidates keeps its order (DRAFT check, then the gate). The PO category permission check runs
  before the legacy guard, so a cross-category actor gets 403 and learns nothing.
- PG2 Membership and contract (P2-R4-F1, P2-R4-F2): item Trash and restore get the A14 guard with its tests; the Prodev
  list Priority filter takes month and year (api.md, T6, tests with two months).
- PG3 Integration scenarios (P1-R4-F4, P1-R4-F5, P1-R4-F6, P2-R4-F3, P2-R4-F4, P2-R4-F5, P3-R4-F3, P3-R4-F4,
  P3-R4-F7, P3-R4-F8, P4-R4-F10): T77 closes the PO quantity and keeps the allocation, then revise, then PATCH Priority,
  then both reads. AB3 expects WRONG_STAGE (R34). Add the real-endpoint idempotency cycle (AC16b, AC16i, AC16j, AB8),
  the READY → approve 200 → next batch flow (AC43), AC55 through the item save that replaces the preferred supplier,
  AC23f through the real cancel and the WO writer floor, legacy add-to-draft and supplier compare against a draft made by
  approve.
- PG4 Merge discipline (P1-R4-F7): every basis fix and its re-review finish before the first track merge. A basis fix
  needed later stops the merges, goes on its own fix branch from the basis, is reviewed, and every open track merges it.
- PG5 Amend (P3-R4-F1): the manual remainder uses `cancelled_line_qty` directly in the line unit; the allocation
  reduction bound uses the exact conversion.
- PG6 Ownership (P3-R4-F6): be-core owns `mapWorkOrderCoverage`; be-cancel audits it read-only.
- PG7 Tests and wording (P1-R4-F3, P2-R4-F6 … P2-R4-F11, P3-R4-F5, P4-R4-F2, P4-R4-F4 … P4-R4-F9): add each named
  test, caller, and file (reject follow-up invalidation; N9 per-endpoint legacy response; one unit with several
  blockers; history `unit_known`, order, and PO_ALLOCATED dedupe; the Prodev and Discontinue list filters and batch
  shape; bulk reject and confirm-empty mixed and all-skipped; a held-lock test per WO writer; the AC37 log clause in
  T37; a mixed legacy bulk request in Candidates; Candidates DRAFT without allocation and fully cancelled; one legacy
  membership fixture per reason and scope; router guard tests; the rm-tmp and Discontinue hooks; AC43c through the Sheet).
- PS Rerun the sweep with every check of round 3.
