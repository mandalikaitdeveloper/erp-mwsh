# PLAN review r5 — Recommendation approval

- Reviewed commit: b47333ce22 (delta 4a3136a80c..b47333ce22)
- Reviewer: Codex CLI 0.179.0, model gpt-6.2-sol, effort high, `codex exec -s read-only`, 4 parallel slices
  (P1 contract, basis, fork, merges, integration, QA; P2 be-core; P3 be-approve and be-cancel; P4 be-legacy and FE)
- Codex account: `CODEX_HOME=~/.codex` (the terminal account, promax plan), as the user chose (L658)
- Author: Claude Code (claude-opus-5-5), Orca worker ctx_abf03df84cad (dispatches ctx_d3f932840259, ctx_511e73ffc392)
- Verdict: REVISE (P1, P2, P3, P4); 8 high (5 unique), 17 medium, 1 low
- Round: 5 of the cap of 5. High and medium findings stay open: the orchestrator stops and asks the user (orchestrator → Stop rules)
- Review checkout: detached scratch checkout at b47333ce22; `git status --short` empty before and after

## Slice P1

Verdict: REVISE

Summary: **[Certain]** Struktur paralel sudah valid, dengan 89 task, 137 dependency, dan tanpa dependency antart​​rack paralel. Namun, dua masalah pada be-basis masih dapat menghalangi fork, dan beberapa pembuktian integrasi belum lengkap.

Round 4 findings now in this slice:
- P1-R4-F1: fixed — T15 mengukur ulang baseline import dan menyediakan counter per track.
- P1-R4-F2: partly fixed — T13 mencakup audit sign-off, tetapi masih menetapkan skenario legacy yang mustahil.
- P1-R4-F3: fixed — T19 dan T20 mencakup finalize, unfinalize, exchange rate, dan reject follow-up.
- P1-R4-F4: fixed — T77 menutup kuantitas PO sebelum revise dan PATCH Priority.
- P1-R4-F5: fixed — T75 menetapkan `WRONG_STAGE` sesuai R34.
- P1-R4-F6: partly fixed — T78 mencakup siklus replay, tetapi pembuktian bound saat replay menunggu lock belum tegas.
- P1-R4-F7: partly fixed — N19 mengisolasi basis fix, tetapi belum mengatur baseline kumulatif untuk beberapa fix.
- P2-R4-F2: fixed — T6 mengunci `month` dan `year` pada filter Priority Prodev.
- P2-R4-F3: fixed — T75 menyelaraskan AB3 dengan urutan pemeriksaan stage.
- P2-R4-F4: fixed — T77 menggunakan urutan penutupan PO, revise, dan perubahan Priority.
- P2-R4-F5: fixed — T78 mencakup siklus idempotency dan pembacaan READY setelah batch pertama.
- P2-R4-F6: fixed — N9 membedakan respons legacy setiap endpoint.
- P3-R4-F2: partly fixed — T14 mendefinisikan target set, tetapi belum memiliki caller replace yang diperlukan.
- P3-R4-F3: fixed — T77 membuktikan perubahan Priority melalui endpoint setelah revise.
- P3-R4-F4: fixed — T74 menggunakan `replaceItemSuppliers` melalui item save untuk kedua varian AC55.
- P3-R4-F6: fixed — Shared files menetapkan be-core sebagai pemilik `mapWorkOrderCoverage`.
- P3-R4-F7: fixed — T40 dan T79 mencakup supplier comparison dan legacy add-to-draft.
- P3-R4-F8: fixed — T79 membuktikan hasil cancel dan batas minimum kuantitas WO.
- P4-R4-F1: partly fixed — T14 mempertahankan urutan Candidates, tetapi seam replace belum dapat digunakan sebagaimana direncanakan.
- P4-R4-F3: fixed — T14 menempatkan pemeriksaan permission kategori sebelum closure guard.
- P4-R4-F5: fixed — T20 mencakup reject follow-up beserta pengujian invalidation.
- P4-R4-F9: fixed — T62 mencakup route guard dan T80 mencakup navigasi lintas track.
- P4-R4-F10: fixed — T79 menggunakan Draft PO hasil approve sebagai target pengujian.

Findings:

- id: P1-R5-F1
  severity: high
  rule: BR27, T02, PG1
  path: docs/plans/2026-12-24-recommendation-approval.md:99
  evidence: T13 mengharapkan 422 `SIGN_OFF_NO_WORK_ORDER` untuk unfinished legacy unit tanpa WO. Berdasarkan BR27 (`README.md:172`), unit legacy tanpa WO sudah memenuhi kondisi finished. Guard akan menghasilkan 409 `RECOMMENDATION_LEGACY_CLOSED`. Test langsung pada `apps/api/src/test/forecast/sign-off/sign-off.test.ts:119–137` juga memiliki ekspektasi 422 yang terdampak.
  fix: Ubah ekspektasi test tanpa WO sesuai flow dan closure. Masukkan seluruh caller langsung dan route sign-off dalam audit T13 sebelum full suite T16.

- id: P1-R5-F2
  severity: high
  rule: N16, BR28, PG1
  path: docs/plans/2026-12-24-recommendation-approval.md:100
  evidence: T14 harus membedakan alokasi yang dipertahankan dengan alokasi baru atau bertambah. Namun, `po.service.ts:1404–1406,1843–1845` hanya meneruskan `tx` dan `lockedUnits` kepada `assertAllocationStage`. Caller tidak memberikan alokasi tersimpan maupun kuantitas request. Ownership pada baris 369 dan 388 tidak memberikan `replaceDraft` kepada be-basis. Perubahan caller tersebut baru tersedia di T40 setelah fork, sedangkan T14 sudah mewajibkan test replace dan add-to-draft lulus.
  fix: Pindahkan perubahan caller minimum `replaceDraft` yang memasok full lock set dan target set ke T14. Serahkan kepemilikan fungsi tersebut kepada be-approve setelah fork.

- id: P1-R5-F3
  severity: medium
  rule: H06, BR22, L115
  path: docs/plans/2026-12-24-recommendation-approval.md:92
  evidence: Contract lock menambahkan `PRIORITY_UPDATED`. Namun, `packages/shared/src/forecast/rm/work-order.schema.ts:51–65` belum menerima `priority` pada `before` dan `after`. `forecast/rm/history/history.service.ts:31–35` mem-parsing row dengan schema tersebut. History dialog existing (`work-order-history-dialog.tsx:31–48,52–126`) akan menampilkan kode mentah `PRIORITY_UPDATED` tanpa rincian perubahan.
  fix: Tetapkan penambahan field Priority optional pada schema history existing di T6. Tambahkan pengujian response dan rendering perubahan Priority pada task pemiliknya.

- id: P1-R5-F4
  severity: medium
  rule: BR29, T02
  path: docs/plans/2026-12-24-recommendation-approval.md:101
  evidence: T15 meminta pembuktian nilai baca PO untuk line tanpa ratio. `po.service.ts:186–188,218–220` menolak line tersebut sebelum mapping `allocations`. Migration `20261214140000_po_qc_item_key/migration.sql:85` juga mewajibkan ratio pada item line.
  fix: Gunakan ratio 1/1 dalam test PO detail. Uji fallback tanpa ratio pada kalkulasi terisolasi dan migration C.

- id: P1-R5-F5
  severity: medium
  rule: FD05, BR3, PG2
  path: docs/plans/2026-12-24-recommendation-approval.md:105
  evidence: PG2 menambahkan Trash dan restore sebagai writer keanggotaan unit. T19 belum menyebutkan pengujian invalidation untuk jalur tersebut. `apps/web/src/features/item/rm/use.rm.ts:103–118` dan `item/fg/use.fg.ts:133–155` memiliki mutation Trash dan restore, termasuk Trash FG dengan penghapusan recipe.
  fix: Cantumkan kedua hook dan test existing secara eksplisit. Buktikan refetch unit, fingerprint, totals, serta Sheet setelah setiap mutation yang berhasil.

- id: P1-R5-F6
  severity: medium
  rule: S11, R31, AC54b, L471
  path: docs/plans/2026-12-24-recommendation-approval.md:160
  evidence: T74 menetapkan replay yang menunggu lock dan mengharapkan hasil tersimpan tanpa 422. Skenario replay belum secara eksplisit menetapkan bahwa jumlah WO melampaui 2000 saat lock diperoleh. Implementasi yang memeriksa bound sebelum membaca ulang key masih dapat lulus apabila jumlah WO tetap di bawah batas.
  fix: Pastikan fixture replay mencapai 2010 WO ketika request memperoleh lock. Lakukan mutation check yang menukar urutan pemeriksaan key kedua dan bound.

- id: P1-R5-F7
  severity: medium
  rule: PF4, N17, AB12, AC16e, AC55b
  path: docs/plans/2026-12-24-recommendation-approval.md:164
  evidence: T78 membuktikan replay approve setelah revise. AB12 juga mewajibkan replay submit setelah revise. Siklus tersebut memerlukan approve dari be-approve dan submit serta revise dari be-core. T74 belum mencakup varian single-unit approve AC55b melalui item save nyata. AC16e juga belum membuktikan perbaikan supplier melalui writer nyata sebelum pengiriman key baru.
  fix: Tambahkan ketiga pembuktian lintas track pada T74 atau T78. Perbarui N17 dan Coverage matrix serta wajibkan mutation check.

- id: P1-R5-F8
  severity: medium
  rule: PG4, N19, flow §7
  path: docs/plans/2026-12-24-recommendation-approval.md:288
  evidence: N19 membuat setiap basis fix dari Fork SHA awal. Jika fix kedua memerlukan perubahan yang sudah tersedia pada fix pertama, branch kedua belum memuat perubahan tersebut. Diff review terhadap head fix kedua juga dapat mencakup fix basis pertama. Selain itu, precondition merge belum secara eksplisit mewajibkan verdict `APPROVED` untuk head track terbaru setelah basis fix.
  fix: Gunakan baseline kumulatif yang hanya memuat basis dan seluruh basis fix yang disetujui. Ikat security checkpoint dan CODE approval kepada head terbaru setiap track sebelum merge dilanjutkan.

Coverage: Seluruh plan T1–T89, pemeriksaan mendalam T1–T23 dan T68–T89, module docs terkait, disposisi review sebelumnya, dependency graph, ownership, migration, launch groups L215, security checkpoint, CODE review, ledger, test slots, rehearsal, records, dan QA.

Limitations: Review statis berdasarkan SHA yang diberikan. SHA tidak diverifikasi melalui Git. Tidak ada file yang diubah, test, gate, atau rehearsal database yang dijalankan. DESIGN yang telah disetujui tetap ditutup.
## Slice P2

Verdict: REVISE

Summary: **[Certain]** Sebagian besar perbaikan ronde 4 sudah diterapkan, termasuk pemisahan track dan pengujian integrasi. Namun, perluasan guard Trash dan restore masih menyisakan dua jalur yang dapat mengubah isi unit terkunci.

Round 4 findings now in this slice:

- P1-R4-F1: partly fixed — T15 menyediakan segment architecture, tetapi T24 belum mengalokasikan perubahan hitungan import E1.
- P2-R4-F1: partly fixed — T25 mencakup Trash dan restore, tetapi pemeriksaan lock set dan restore melalui import belum lengkap.
- P2-R4-F2: partly fixed — Kontrak periode Prodev sudah benar. Pengujian item tanpa WO pada periode terpilih masih kurang.
- P2-R4-F3: fixed — T75 mengharapkan `WRONG_STAGE` sesuai R34.
- P2-R4-F4: fixed — T77 menutup kuantitas PO, menjalankan revise, lalu mengubah Priority.
- P2-R4-F5: fixed — T78 menguji replay lintas siklus dan alur READY dalam dua batch.
- P2-R4-F6: fixed — N9 membedakan respons legacy setiap endpoint.
- P2-R4-F7: fixed — T27 menguji beberapa blocker dalam satu unit.
- P2-R4-F8: fixed — T28 menguji `unit_known`, pengurutan, pagination, dan deduplikasi `PO_ALLOCATED`.
- P2-R4-F9: fixed — T29 mencakup ketiga list, mapper, filter sebelum pagination, dan query count.
- P2-R4-F10: partly fixed — Pengujian bulk tersedia, tetapi ketentuan penyimpanan hasil all-skipped masih bertentangan dengan BR12.
- P2-R4-F11: fixed — T24 menetapkan held-lock test untuk keenam WO writer.
- P3-R4-F4: fixed — T74 menggunakan item save yang benar-benar mengganti preferred supplier.
- P3-R4-F6: fixed — `mapWorkOrderCoverage` dimiliki be-core dan dibaca secara read-only oleh be-cancel.
- P3-R4-F8: fixed — T79 menguji cancel dengan konversi dan floor melalui WO writer sebenarnya.
- PS: partly fixed — Masih terdapat ketidaksesuaian Files, Verification, dan Coverage matrix.

Findings:

- id: P2-R5-F1
  severity: high
  rule: design, BR3, A14, D14
  path: docs/modules/forecast/recommendation-approval/flow.md:179
  evidence: T25 memeriksa ulang kumpulan bulan setelah memperoleh item lock. Misalnya, Trash membaca unit A Januari. Sebelum Trash memperoleh unit lock, item berpindah ke B Januari dan B disubmit. Kumpulan bulan tetap sama, tetapi unit yang dikunci sudah salah. Trash dapat mengeluarkan WO dari unit B yang terkunci. `sign-off-content.shared.ts:87–98` menentukan keanggotaan berdasarkan planning group terkini.
  fix: Periksa ulang seluruh identitas unit setelah item lock. Tolak perubahan lock set dengan `RECOMMENDATION_LOCK_SET_CHANGED`. Tambahkan deterministic race antara Trash atau restore dan planning group move.

- id: P2-R5-F2
  severity: high
  rule: design, BR3, A14, D14
  path: apps/api/src/modules/application/item/import/bulk/bulk.upsert.ts:286
  evidence: Bulk item import memulihkan item melalui `deleted_at = NULL` pada baris 298. T26 hanya mengatur perubahan planning group dan menyatakan perubahan tanpa perpindahan WO tidak ditolak. Item X dalam Trash dapat dipulihkan melalui import dengan planning group yang sama setelah unitnya disetujui tanpa X.
  fix: Terapkan guard keanggotaan T25 pada restore melalui bulk import. Uji penolakan terhadap WAITING_APPROVAL dan APPROVED serta pengakhiran konfirmasi pada CONFIRMED_EMPTY.

- id: P2-R5-F3
  severity: medium
  rule: A02, S1, N1
  path: docs/plans/2026-12-24-recommendation-approval.md:110
  evidence: T24 menambahkan penggunaan helper identity T12 pada `prodev/work-order/work-order.service.ts`. Import tersebut masuk edge E1 (`s1-allowed-edges.ts:13`). T15 mewajibkan perubahan hitungan segment dalam commit yang sama, tetapi Files T24 tidak mencantumkan `s1-edges.be-core.ts`.
  fix: Tambahkan segment tersebut ke Files dan Verification T24. Terapkan aturan yang sama pada task berikutnya jika jumlah covered import berubah.

- id: P2-R5-F4
  severity: medium
  rule: BR12, S11, PG7
  path: docs/plans/2026-12-24-recommendation-approval.md:117
  evidence: T31 menyatakan respons 200 ketika semua unit dilewati dengan ketentuan “nothing written”. BR12 mewajibkan penyimpanan hasil pertama setiap respons sukses. Pengujian replay yang dijabarkan T31 hanya mencakup mixed result.
  fix: Tegaskan bahwa all-skipped tetap menyimpan satu action request tanpa perubahan unit. Uji replay setelah kondisi unit berubah dan pastikan hasil awal tetap dikembalikan.

- id: P2-R5-F5
  severity: medium
  rule: BR2, H06, L471
  path: docs/plans/2026-12-24-recommendation-approval.md:115
  evidence: `api.md:203` menetapkan bahwa item tanpa WO pada periode terpilih tidak cocok dengan filter Priority. T29 hanya menguji item yang mempunyai WO pada Januari dan Februari. Implementasi yang menganggap WO tidak tersedia sebagai NON_PRIORITY masih dapat lulus.
  fix: Tambahkan kasus item tanpa WO pada periode terpilih. Pastikan item tersebut dikecualikan dari kedua nilai filter Priority sebelum pagination.

- id: P2-R5-F6
  severity: medium
  rule: AB12, BR12, PF4
  path: docs/plans/2026-12-24-recommendation-approval.md:303
  evidence: Coverage AB12 hanya menunjuk T31 untuk replay submit setelah reject. T78 melakukan revise dan submit nyata, tetapi menguji replay key approve saja. Klausa replay submit lama setelah revise pada `README.md:318` belum terbukti.
  fix: Simpan key submit pertama dalam skenario T78. Setelah revise, uji replay key tersebut dan request dengan key baru serta lifecycle id lama.

- id: P2-R5-F7
  severity: medium
  rule: AC40g, D14, T07, L475
  path: docs/plans/2026-12-24-recommendation-approval.md:111
  evidence: AC40g mengharuskan Trash dan restore berhasil pada DRAFT serta REVISION_REQUIRED. T25 hanya merinci kasus berhasil pada DRAFT serta held-lock test restore. Jalur Trash biasa dan Trash dengan penghapusan recipe belum memiliki held-lock test tersendiri.
  fix: Tambahkan kasus REVISION_REQUIRED dan held-lock test untuk setiap jalur penulisan Trash.

Coverage: Seluruh struktur plan T1–T89, pemeriksaan mendalam T24–T34, bagian relevan kelima module docs, disposisi review sebelumnya, delta ronde 5, `feature-plan`, dan flow §5–§7. Dependency antarenam track paralel, launch groups, security checkpoint T33, CODE review T34, ledger, hand-off, test slot, dan urutan merge telah diperiksa.

Limitations: Review statis dalam sandbox read-only. SHA mengikuti input pengguna. Tidak ada perubahan file, perintah Git, test, gate, atau rehearsal database yang dijalankan.
## Slice P3

Verdict: REVISE

Summary: **[Certain]** Struktur track paralel dan sebagian besar perbaikan ronde 4 sudah sesuai. Namun, implementasi allocation gate masih terhambat oleh pembagian ownership sebelum fork, dan beberapa Verification belum membuktikan seluruh ketentuan desain.

Round 4 findings now in this slice:

- P3-R4-F1: fixed — T43 memisahkan perhitungan sisa manual dan batas pengurangan alokasi berdasarkan satuannya.
- P3-R4-F2: partly fixed — T14 menetapkan target set, tetapi belum mengalokasikan perubahan caller `replaceDraft`.
- P3-R4-F3: fixed — T77 menutup kuantitas PO, melakukan revise, lalu PATCH Priority.
- P3-R4-F4: fixed — T74 menggunakan item save untuk kedua variasi AC55.
- P3-R4-F5: fixed — Klausa activity log AC37 dipindahkan ke T37.
- P3-R4-F6: fixed — `mapWorkOrderCoverage` dimiliki be-core.
- P3-R4-F7: fixed — T40 menguji supplier comparison dan T79 menguji legacy add-to-draft.
- P3-R4-F8: fixed — T79 membuktikan floor WO melalui endpoint cancel dan WO save.
- P1-R4-F1: fixed — T15 mengukur baseline dan mengalokasikan perubahan hitungan import kepada setiap track.
- P1-R4-F4 / P2-R4-F4: fixed — Urutan pengujian AC15c diperbaiki pada T77.
- P1-R4-F5 / P2-R4-F3: fixed — T75 mengharapkan `WRONG_STAGE` sesuai R34.
- P1-R4-F6 / P2-R4-F5: fixed — T74 dan T78 mencakup replay race, siklus revisi, dan pembacaan READY berikutnya.
- P1-R4-F7: fixed — N19 mengisolasi basis fix setelah merge dimulai.
- P2-R4-F6: fixed — N9 membedakan respons legacy per endpoint.
- P4-R4-F1: partly fixed — T14 menetapkan perilaku yang benar, tetapi perubahan caller belum dimiliki basis.
- P4-R4-F3: fixed — T14 menempatkan permission check sebelum legacy guard.
- P4-R4-F10: fixed — T79 menggunakan Draft PO yang dihasilkan melalui approve.
- PS: partly fixed — Masih ada ketidaksesuaian ownership dan Coverage matrix.

Findings:

- id: P3-R5-F1
  severity: high
  rule: PG1, N16, L446, D14
  path: docs/plans/2026-12-24-recommendation-approval.md:100
  evidence: T14 mewajibkan pengujian replace dengan target set terpisah sebelum fork. Namun, `po.service.ts:1404–1406` hanya menerima `LockedWorkOrderUnits`. Caller pada `:1806` dan `:1844` hanya meneruskan WO dari request, tanpa kuantitas alokasi lama. Ownership basis pada baris 369 tidak mencakup `replaceDraft`. Perubahan caller baru dialokasikan kepada T40 setelah fork. Akibatnya, pengujian T14 dan gate T16 dapat terhambat.
  fix: Alokasikan perubahan caller `replaceDraft` dan pembentukan lock set serta target set kepada T14. Catat perpindahan ownership ke be-approve setelah fork.

- id: P3-R5-F2
  severity: medium
  rule: BR29, D13, PF8
  path: docs/plans/2026-12-24-recommendation-approval.md:129
  evidence: Fixture fractional amend belum menentukan kondisi yang mencapai perhitungan yang diperbaiki. Alokasi 0.02 kg dengan rasio 1/300 setara 6 unit. Setelah cancel 4 unit, pengurangan sebesar 0.01 kg memerlukan 3 unit. Pada fixture dengan satu alokasi, `amend.service.ts:339–346` menolak kuantitas baru sebelum mencapai `planAmendLineQuantity`. Selain itu, penyimpanan pada `:507` membulatkan alokasi menjadi dua desimal.
  fix: Gunakan fixture beberapa alokasi yang memungkinkan pengurangan total secara sah. Assert batas exact setiap alokasi dan kesesuaian jumlah alokasi tersimpan dengan kuantitas PO setelah amend.

- id: P3-R5-F3
  severity: medium
  rule: BR8, BR12, AC63, L471
  path: docs/plans/2026-12-24-recommendation-approval.md:123
  evidence: T37 mencakup hasil campuran melalui AC16e. Namun, belum ada kasus backend eksplisit untuk approve beberapa unit yang seluruhnya dilewati. `api.md:145–146` mewajibkan respons 200 per unit, dan BR12 mewajibkan penyimpanan hasil pertama. AC63 hanya membuktikan rendering respons tersebut pada frontend.
  fix: Tambahkan pengujian approve dengan seluruh unit dilewati. Assert status 200, seluruh cause, count, ketiadaan perubahan domain, dan replay hasil pertama.

- id: P3-R5-F4
  severity: medium
  rule: BR10, A6, L471
  path: docs/plans/2026-12-24-recommendation-approval.md:122
  evidence: T36 belum menetapkan assertion `po_date` untuk Draft PO satu bulan dan lintas bulan. `flow.md:382–383` juga menetapkan snapshot kurs non-IDR. AC10b dan AC42 dapat lulus meskipun tanggal atau snapshot kurs yang disimpan salah.
  fix: Tambahkan pengujian nilai `po_date` untuk kedua kondisi serta nilai dan identitas snapshot kurs non-IDR yang tersimpan.

- id: P3-R5-F5
  severity: medium
  rule: PF4, N17, L471
  path: docs/plans/2026-12-24-recommendation-approval.md:350
  evidence: AC41 dipetakan seluruhnya ke T40. AC41 juga mewajibkan keberhasilan delete dengan alasan dan kemunculan riwayat penghapusan. Reader history berada pada T28 di be-core. T77 sudah menyediakan alur integrasi yang relevan melalui AC47, tetapi pembuktian AC41 belum dipisahkan dalam Verification dan Coverage matrix.
  fix: Petakan klausa replace AC41 ke T40, delete ke T38, history ke T77, dan rendering history ke T53.

Coverage: Seluruh struktur T1–T89, pemeriksaan mendalam T35–T46, basis seams, shared files, Coverage matrix, integrasi T74–T80, kelima module docs, disposisi review sebelumnya, `feature-plan` beserta referensinya, dan flow §5–§7. Tidak ditemukan Depends edge antartrack paralel. Security checkpoint, CODE review, ledger, hand-off, test slot, launch group L215, rehearsal, dan QA sudah tercantum.

Limitations: Review statis dalam sandbox read-only. SHA mengikuti input pengguna. Tidak ada file yang diubah, perintah Git, test, gate, atau rehearsal database yang dijalankan. DESIGN yang sudah APPROVED tidak dibuka kembali.
## Slice P4

Verdict: REVISE

Summary: **[Certain]** Struktur enam track paralel sudah konsisten. Namun, masih ada skenario pengujian yang mustahil dipenuhi, perubahan contract yang berisiko menghambat frontend sebelum merge, serta celah pembuktian UI.

Round 4 findings now in this slice:
- P1-R4-F1: partly fixed — Baseline dan segment architecture tersedia, tetapi T47 belum mencantumkan perubahan segment dalam Files dan Verification.
- P1-R4-F2: partly fixed — Audit dipindahkan ke be-basis, tetapi T13 mempertahankan ekspektasi 422 yang bertentangan dengan BR27.
- P1-R4-F3: fixed — T19 dan T20 mencakup finalize, unfinalize, refresh kurs, dan Reject Follow-up.
- P1-R4-F4 / P2-R4-F4 / P3-R4-F3: fixed — T77 menutup kuantitas PO, menjalankan revise, lalu mengubah Priority.
- P1-R4-F7: fixed — N19 mengatur fix branch basis yang terisolasi dan review ulang.
- P2-R4-F2: partly fixed — Kontrak periode Prodev sudah jelas, tetapi kompatibilitas caller sebelum fork belum terjamin.
- P2-R4-F5: fixed — T78 mencakup siklus replay dan persetujuan 201 unit melalui endpoint nyata.
- P2-R4-F6: fixed — N9 membedakan kontrak setiap endpoint legacy.
- P3-R4-F2: partly fixed — Seam membedakan lock set dan target set, tetapi perubahan caller `replaceDraft` belum dialokasikan sebelum fork.
- P3-R4-F6: fixed — `mapWorkOrderCoverage` dimiliki be-core.
- P3-R4-F7: fixed — T40 dan T79 mencakup supplier comparison dan legacy add-to-draft.
- P4-R4-F1: partly fixed — T14 dan T47 menentukan perilaku yang benar, tetapi implementasi seam belum lengkap.
- P4-R4-F2: fixed — T47 menguji mixed bulk request dengan tiga jenis unit.
- P4-R4-F3: fixed — T14 memeriksa permission kategori sebelum allocation gate.
- P4-R4-F4: fixed — T48 memisahkan keberadaan alokasi dari nilai totalnya.
- P4-R4-F5: fixed — T20 mencakup hook dan test Reject Follow-up.
- P4-R4-F6: fixed — T52 mencakup `use.rm-tmp.ts` dan `use.discontinue.ts`.
- P4-R4-F7: partly fixed — T57 masih menguji jumlah unit kosong pada dialog yang berbeda.
- P4-R4-F8: fixed — T49 mencakup setiap alasan membership, ketiga scope, dan partial unique indexes.
- P4-R4-F9: fixed — T62 mencakup pengujian `beforeLoad` dan akses antar-tab.
- P4-R4-F10: fixed — T79 menguji legacy add-to-draft terhadap Draft PO hasil approve.

Findings:
- id: P4-R5-F1
  severity: high
  rule: BR27, T02, PG1
  path: docs/plans/2026-12-24-recommendation-approval.md:99
  evidence: T13 mengharuskan 422 `SIGN_OFF_NO_WORK_ORDER` untuk unfinished legacy unit tanpa WO. Menurut `README.md:172` dan `flow.md:415`, unit tanpa WO sudah memenuhi kondisi finished. Guard harus mengembalikan 409. Ekspektasi T13 menghalangi basis gate T16.
  fix: Ubah pengujian unit tanpa WO menjadi 409 sesuai membership. Pertahankan pengujian keberhasilan legacy menggunakan unit dengan WO yang belum sepenuhnya dialokasikan.

- id: P4-R5-F2
  severity: high
  rule: BR27, BR28, L446, N16
  path: docs/plans/2026-12-24-recommendation-approval.md:100
  evidence: T14 menguji replace yang mempertahankan alokasi lama sebelum fork. Namun, `po.service.ts:1844` memanggil `assertAllocationStage(tx, lockedUnits)`. `recommendation-gate.shared.ts:90` menunjukkan input tersebut hanya berisi `refs` dan `units`. Gate tidak menerima PO atau kuantitas alokasi lama untuk menentukan target set. Perubahan caller replace baru dialokasikan pada T40.
  fix: Alokasikan perubahan caller `replaceDraft` untuk seam pada T14. Buktikan kedua kasus replace dan legacy add-to-draft sebelum T16.

- id: P4-R5-F3
  severity: high
  rule: L397, H06, flow §6.2
  path: docs/plans/2026-12-24-recommendation-approval.md:92
  evidence: T6 menambahkan validasi lintas field Priority, month, dan year pada `QueryProdevRecommendationSchema`. `apps/web/src/features/prodev/detail-search.schema.ts:8–11` masih menjalankan `.extend()` dengan field `month` dan `year` yang sama. Penimpaan field schema ber-refinement berisiko gagal saat modul dimuat. Perbaikannya baru berada pada T52 setelah fork, sedangkan T65 menjalankan seluruh logic suite dan build dalam worktree fe-purchase.
  fix: Ekspor schema dasar tanpa refinement pada T6. Alokasikan penyesuaian caller dan pengujian import schema pada fe-basis sebelum T23. Pertahankan implementasi filter UI pada T52.

- id: P4-R5-F4
  severity: medium
  rule: BR8, AC43c, L471
  path: docs/plans/2026-12-24-recommendation-approval.md:143
  evidence: T57 menguji jumlah unit kosong pada dialog Konfirmasi Kosong. Temuan P4-R4-F7 meminta pembuktian checkbox "Konfirmasi juga n unit kosong" pada dialog Setujui, sebagaimana ditetapkan `ui.md:190`. Implementasi yang menghitung legacy dan CONFIRMED_EMPTY pada checkbox tersebut masih dapat melewati pengujian T57.
  fix: Uji checkbox melalui kedua scope Setujui. Assert jumlah yang ditampilkan dan payload `EMPTY` hanya mencakup unit baru yang memenuhi syarat.

- id: P4-R5-F5
  severity: medium
  rule: FD05, BR14b, AC40g
  path: docs/plans/2026-12-24-recommendation-approval.md:105
  evidence: PG2 menambahkan perubahan membership melalui Trash dan restore. T19 belum menyebut pengujian invalidation untuk tindakan tersebut. `apps/web/src/features/item/rm/use.rm.ts:103–118` dan `apps/web/src/features/item/fg/use.fg.ts:133–154` menggunakan invalidation item. Restore dengan WO positif dapat mengakhiri CONFIRMED_EMPTY dan mengubah counts Sheet.
  fix: Cantumkan hook Trash dan restore RM serta FG pada T19. Buktikan refetch unit dan Sheet setelah restore yang mengakhiri konfirmasi kosong.

- id: P4-R5-F6
  severity: low
  rule: A02, PS, N1
  path: docs/plans/2026-12-24-recommendation-approval.md:133
  evidence: T47 memanggil helper identity dan guard baru melalui edge E2. N1 mewajibkan penyesuaian hitungan covered import pada segment pemiliknya. T47 belum mencantumkan `s1-edges.be-legacy.ts` dalam Files atau pengujian architecture dalam Verification.
  fix: Tambahkan segment dan verification architecture pada T47 serta T48 jika perubahan import memerlukannya.

Coverage: Seluruh plan T1–T89, pemeriksaan mendalam T47–T67, keluaran basis terkait, Coverage matrix, kelima module docs, disposisi review terdahulu, flow §5–§7, dan source caller terkait. Dependency antarenam track paralel, launch group L215, security checkpoint, CODE review, ledger, hand-off, test slot, rehearsal, dan QA sudah diperiksa.

Limitations: Review statis dalam sandbox read-only. SHA mengikuti input pengguna. Tidak ada perubahan file, perintah Git, test, gate, atau rehearsal yang dijalankan. Keputusan DESIGN yang telah disetujui tetap berlaku.
## Dispositions (orchestrator, 2026-12-24)

User decision at the cap (2026-12-24): "fixed review hingga approve". The cap is lifted for this PLAN loop: fix, then review again, until every slice is APPROVED.
Rule: every finding is ACCEPTED, the low finding included. Duplicates share one fix.

Unique high findings:
- P1-R5-F1 = P4-R5-F1: T13 expects 422 for a legacy unit without a WO; BR27 makes that unit finished, so the guard returns 409.
- P1-R5-F2 = P3-R5-F1 = P4-R5-F2: the T14 gate input carries no kept allocation quantities; the seam signature must carry them.
- P2-R5-F1: Trash re-reads only the month set; it must also re-read the unit identity after the item lock.
- P2-R5-F2: the bulk item import restores a trashed item (`deleted_at = NULL`) without the A14 guard.
- P4-R5-F3: the web `.extend()` of `month` and `year` drops the new contract refinement of the Prodev query schema.

Directions:
- PH1 Basis seams (P1-R5-F1, P4-R5-F1, P1-R5-F2, P3-R5-F1, P4-R5-F2): T13 expects 409 RECOMMENDATION_LEGACY_CLOSED for a
  legacy unit without a WO (BR27). T14 widens the gate input in be-basis: each caller passes the kept allocations with their
  quantities and the target allocations, so the gate refuses only a new or higher allocation. be-basis owns the caller edits.
- PH2 Membership writers (P2-R5-F1, P2-R5-F2, P2-R5-F7): Trash and restore re-read the unit identity and the month set after
  the item lock and refuse on a change. The bulk item import restore path gets the A14 guard and its tests. Add held-lock
  tests for plain Trash and Trash with recipe delete; prove the REVISION_REQUIRED success path.
- PH3 Contract (P4-R5-F3, P1-R5-F3): the web Prodev search schema keeps the shared refinement (no `.extend()` that drops it;
  re-apply it or extend before refine in the shared file). The history `before` and `after` schema accepts `priority`.
- PH4 Tests and proofs (all other medium and low findings): add each named assertion, fixture, and integration proof:
  T15 PO read without a ratio replaced by a reachable case; Trash and restore invalidation in T19; replay over 2000 WOs at
  lock time; AB12 submit replay after revise and AC55b in the integration tasks; N19 stacks the basis fix branches in
  order; T24 segment file; all-skipped replay in T31 and T37; Prodev filter without a WO in the period; fractional amend
  fixture that reaches the fixed formula; `po_date` and the rate snapshot in T36; AC41 delete history through integration;
  the approve dialog empty-unit checkbox in T57.
- PS Rerun the sweep with every check of round 3.
