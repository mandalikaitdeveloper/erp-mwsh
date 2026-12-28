# PLAN review r9 — Recommendation approval

- Reviewed commit: dd99dcd2ba (delta 4737c91c28..dd99dcd2ba)
- Reviewer: Codex CLI 0.179.0, model gpt-6.2-sol, effort high, `codex exec -s read-only`, 4 parallel slices
  (P1 contract, basis, fork, merges, integration, QA; P2 be-core; P3 be-approve and be-cancel; P4 be-legacy and FE)
- Codex account: `CODEX_HOME=~/.codex` (the terminal account, promax plan), as the user chose (L658)
- Author: Claude Code (claude-opus-5-5), Orca worker ctx_abf03df84cad (dispatch ctx_ac2063c7e135)
- Verdict: REVISE (P1, P2, P3, P4); 0 high, 13 medium, 5 low
- Round: 9; the user lifted the cap at r5 ("fixed review hingga approve")
- Review checkout: detached scratch checkout at dd99dcd2ba; `git status --short` empty before and after

## Slice P1

Verdict: REVISE
Summary: **[Certain]** Graf 90 task dan 139 dependensi asiklik, tanpa dependensi antartrek paralel. Bukti pembatalan belum menghubungkan request dialog ke penyimpanan API dan masih mengharapkan satu kolom internal pada respons PO.

Round 8 findings now in this slice:

- P1-R8-F1: fixed — T18 memperbarui asersi daftar kolom Discontinue dan menjalankan tesnya sebelum T23 menetapkan Fork SHA.
- P1-R8-F2, P2-R8-F3, P3-R8-F1: fixed — T78 menghapus satu-satunya link supplier setelah submit. Trigger menerima keadaan tanpa link, dan fallback mempertahankan planning group.
- P1-R8-F3: fixed — T16 dan T17 memulai pemeriksaan dari parent T90 dan mencatat SHA yang diperiksa sebelum fork.
- P1-R8-F4, P3-R8-F4: fixed — N9 menunjuk T35 untuk preview dan T37 untuk approve. Matriks BR19 juga menunjuk T37.
- P1-R8-F5: fixed — Files T78 dan Ownership integrasi mencantumkan ketiga sumber fixture sebagai baca-saja.
- P2-R8-F2: fixed — T90 memperbarui header dan kedua baris CSV. T29 menguji nilai Priority dari WO dan sel kosong untuk baris tanpa WO.
- P2-R8-F4: fixed — N9 dan N17 selaras dengan registrasi approve di T37 dan bukti gabungan AC8b di T77. T26 dan T30 mencantumkan sumber baca.
- P3-R8-F3: fixed — T76 menetapkan `open_qty = 0` untuk AC23d dan AC23e. Fixture AC23e menerima 60 kg dan mempertahankan PO non-`CANCELLED`.
- P4-R8-F2: fixed — T80 memeriksa kategori `FRAGRANCE`, `IMPORT`, dan `LOCAL` melalui router, termasuk tiga varian yang memakai kategori bawaan.
- P4-R8-F4: partly fixed — T18 menguji parser untuk periode lengkap, kosong, dan separuh. Bukti request dari URL langsung masih kurang.
- P4-R8-F6: partly fixed — T79 dan T80 kini mencakup payload, penyimpanan, dan 409. Request dialog belum mencapai route dalam satu pengujian.
- P4-R8-F7: fixed — Ownership mencantumkan `candidates.queries.ts` untuk fe-basis dan `po.service.ts` untuk be-legacy sebagai baca-saja.
- PS: partly fixed — Graf dan urutan merge konsisten. N17 dan tabel Shared files masih belum mencerminkan seluruh perubahan putaran 8.

Findings:

- id: P1-R9-F1
  severity: medium
  rule: BR29, AC62, L471
  path: docs/plans/2026-12-24-recommendation-approval.md:176
  evidence: T79 mengharuskan detail PO mengembalikan pasangan nilai tersimpan. T80 mengharuskan dialog menampilkan `cancelled_line_qty` dan `cancelled_qty` setelah reload. `api.md:323–324` menetapkan `cancelled_line_qty` sebagai kolom internal. T6 dan T15 hanya menambahkan `active_line_qty` pada respons alokasi.
  fix: Periksa pasangan nilai tersimpan langsung di database pada T79. Pada T80, periksa kuantitas yang ditampilkan dari respons detail PO sesuai kontrak.

- id: P1-R9-F2
  severity: medium
  rule: PK5, N17, AC23i, AC62
  path: docs/plans/2026-12-24-recommendation-approval.md:175
  evidence: T79 mengirim body buatan tes ke route asli. T80 memeriksa body dialog secara terpisah dan memakai skenario 409 sendiri. Kedua tes dapat lulus tanpa request dialog yang benar-benar mencapai route atau reload yang membaca PO hasil pembatalan tersebut.
  fix: Jalankan satu skenario setelah T73 yang meneruskan request dialog melalui transport asli ke route cancel. Hilangkan respons pertama setelah commit. Uji kirim ulang dengan body dan versi lama, 409 dari route, reload PO yang sama, dan satu pembatalan tersimpan.

- id: P1-R9-F3
  severity: medium
  rule: PK1, L115, L148
  path: docs/plans/2026-12-24-recommendation-approval.md:186
  evidence: T90 menghentikan task pada hit di luar daftar. Pencarian `RecommendationSignOffEndReason` dan `RMWorkOrderChangeType` juga menemukan `apps/api/prisma/schema.prisma:3124` dan `:35`, serta SQL migrasi. Selain itu, konstanta Zod yang perlu diaudit bernama `RECOMMENDATION_SIGN_OFF_END_REASON`. Nama itu dipakai oleh asersi persis di `sign-off.schema.test.ts:37`.
  fix: Tetapkan cakupan pencarian caller dan pisahkan deklarasi Prisma serta SQL yang memang diharapkan. Audit juga nama konstanta Zod yang sebenarnya. Hentikan task hanya untuk caller tak terduga dalam cakupan tersebut.

- id: P1-R9-F4
  severity: medium
  rule: PK5, FD04
  path: docs/plans/2026-12-24-recommendation-approval.md:114
  evidence: T18 menguji `parseProdevDetailSearch` secara langsung. T52 menguji filter yang dipilih pengguna. Keduanya belum membuktikan request dari URL langsung melalui `validateSearch` di `prodev/$id.tsx:11` dan pembentukan `queryParams` di `use.projection.ts:181–200`.
  fix: Di T52, jalankan URL dengan `priority` dan periode lengkap, tanpa periode, serta dengan masing-masing separuh periode. Periksa request aktual dan pastikan `priority` hanya dikirim bersama periode lengkap yang valid.

- id: P1-R9-F5
  severity: low
  rule: PS, N14, N16, N17
  path: docs/plans/2026-12-24-recommendation-approval.md:291
  evidence: N17 masih merangkum T79 sebagai bukti cancel terhadap penulis WO dan T80 sebagai navigasi saja. T79–T80 kini juga membawa AC23i, AC23l, dan AC62. Tabel Shared files pada baris 417 belum mencatat bahwa T18 kini mengubah `parseProdevDetailSearch` sebelum fungsi itu diserahkan ke T52.
  fix: Tambahkan bukti pembatalan ke N17. Catat perubahan parser oleh T18 dan kepemilikannya setelah fork di tabel Shared files.

Coverage: Seluruh rencana dan keempat slice putaran 8 diperiksa. Pemeriksaan mendalam mencakup T1–T23, T68–T90, kontrak, basis, fork, ownership, urutan merge, checkpoint keamanan, CODE review, ledger, slot tes, launch group, bukti AC/AB/BR, mutasi integrasi, rehearsal, records, dan QA.

Limitations: Review statis memakai checkout dan delta yang diberikan. SHA tidak diverifikasi melalui Git. Tidak ada file yang diubah, dan tidak ada tes, gate, atau rehearsal yang dijalankan.
## Slice P2

Verdict: REVISE
Summary: **[Certain]** Graf 90 tugas dan 139 dependensi mengikuti pembagian track yang disetujui. T32 belum membuktikan urutan lock supplier → PO pada writer yang sudah ada. Verifikasi juga belum membedakan batas WO untuk satu unit dari batas bulk, atau membuktikan seluruh perilaku import dan reset yang dipetakan ke be-core.

Round 8 findings now in this slice:
- P2-R8-F1 / PK4: fixed — T31 memasukkan dua WO saat request menunggu lock dan menguji replay ketika key baru tersimpan selama penantian.
- P2-R8-F2 / PK1: fixed — T90 memperbarui header dan kedua baris CSV. T29 menguji nilai Priority dari WO dan sel kosong tanpa WO. Perubahan tes web berada di T18, dan T16–T17 mencakup delta T90 sebelum fork.
- P2-R8-F3, P1-R8-F2, P3-R8-F1 / PK2: fixed — T78 menghapus satu-satunya link supplier setelah submit, mempertahankan fallback FP_IMPORT, lalu memulihkan supplier dan menguji key lama serta key baru.
- P2-R8-F4 / PK5: fixed — Sumber baca T26 dan T30 tercakup di Files dan Ownership. N9 menunjuk T37 untuk registrasi approve, dan N17 mencantumkan bukti gabungan AC8b di T77.
- PS: partly fixed — Graf dan referensi ronde 8 lolos. Beberapa sumber baca dan rujukan task masih perlu diselaraskan.

Findings:
- id: P2-R9-F1
  severity: medium
  rule: D14, T07, L233
  path: docs/plans/2026-12-24-recommendation-approval.md:128
  evidence: T32 mewajibkan revise mengambil supplier sebelum PO, tetapi audit writer hanya mensyaratkan adanya PO lock. Helper QC di `apps/api/src/modules/application/qc/incoming/internal/incoming-arrival.shared.ts:36–43` dan helper Purchase di `apps/api/src/modules/application/purchase/internal/purchase-order.shared.ts:777–786` memakai satu `FOR UPDATE OF po, supplier`. Keberadaan lock itu belum membuktikan urutan supplier → PO. Tes T32 yang memasukkan receipt dari koneksi pemegang supplier lock juga tidak menguji jalur ketika writer dan revise saling menunggu.
  fix: Jadikan urutan pengambilan kedua lock sebagai hasil audit. Tetapkan pemilik perubahan bila helper perlu diselaraskan. Uji revise terhadap writer QC dan Purchase yang mengambil lock melalui helper produksi. Catat writer yang sudah memenuhi urutan sebagai regresi.

- id: P2-R9-F2
  severity: medium
  rule: BR12, T07, L471
  path: docs/plans/2026-12-24-recommendation-approval.md:127
  evidence: T31 membuktikan penolakan dan replay di atas 2.000 WO untuk dua unit. Implementasi yang salah menerapkan batas itu pada satu unit masih bisa lulus. `api.md:276` secara eksplisit mengecualikan request satu unit.
  fix: Tambahkan kasus sukses satu unit dengan 2.001 WO untuk reject dan confirm-empty. Gunakan WAITING_APPROVAL dengan fingerprint yang cocok untuk reject, dan WO berkuantitas nol untuk confirm-empty.

- id: P2-R9-F3
  severity: medium
  rule: AC40e, A14, L471
  path: docs/plans/2026-12-24-recommendation-approval.md:122
  evidence: Verifikasi kedua bulk import merinci 409 untuk perpindahan dari unit terkunci. Kasus sukses item import yang dirinci adalah restore dengan grup tetap. Implementasi yang menolak setiap perpindahan lewat import, atau membolehkan perpindahan tanpa event dan tanpa mengakhiri konfirmasi kosong, masih bisa lulus.
  fix: Untuk kedua bulk import, uji perpindahan yang sah dari DRAFT atau REVISION_REQUIRED. Periksa `WO_MOVED_OUT` dan `WO_MOVED_IN`, serta bedakan tujuan CONFIRMED_EMPTY yang menerima WO positif dari tujuan yang menerima WO nol.

- id: P2-R9-F4
  severity: medium
  rule: AC52, BR16, L471
  path: docs/plans/2026-12-24-recommendation-approval.md:379
  evidence: Matriks AC52 menunjuk T52 dan T29. T29 membaca `has_allocation`. Penolakan reset dan discard ada di T24 melalui AC23c, tetapi verifikasinya tidak membedakan alokasi aktif dari alokasi yang sudah dibatalkan penuh. Pembaca bisa mengembalikan `has_allocation: true` sementara request paksa tetap lolos ketika sisa alokasi nol.
  fix: Tambahkan fixture `allocated_qty = cancelled_qty = 100` ke tes route reset dan discard di T24. Periksa 409 dan alokasi tetap tersimpan. Petakan bagian tersebut ke T24 pada AC52.

- id: P2-R9-F5
  severity: low
  rule: N14, PS
  path: docs/plans/2026-12-24-recommendation-approval.md:272
  evidence: T25 merujuk `sign-off-content.shared.ts` dan `rm-planning.item-scope.shared.ts` tanpa mencantumkannya di Files. T29 merujuk `rm-forecast.controller.ts` dengan celah yang sama. T78 menunjuk T26 sebagai pemilik item save, sedangkan `item.service.ts` ada di T25.
  fix: Cantumkan sumber tersebut sebagai baca-saja di Files dan Ownership yang relevan. Arahkan rujukan item save di T78 ke T25 dan pertahankan T26 sebagai rujukan helper supplier.

Coverage: Seluruh plan dan delta, semua slice serta disposisi ronde 8, dan pemeriksaan mendalam T24–T34 terhadap bagian relevan dari lima dokumen modul. Pemeriksaan split mencakup dependensi, ownership fungsi, urutan merge, bukti integrasi, launch group, checkpoint keamanan, CODE review, ledger, hand-off, slot tes, migrasi dua fase, rehearsal, dan QA.

Limitations: Review statis memakai checkout dan delta yang diberikan. SHA tidak diverifikasi lewat Git. Tidak ada file yang diubah, dan tes, gate, serta rehearsal tidak dijalankan.
## Slice P3

Verdict: REVISE
Summary: **[Certain]** Graf 90 tugas mengikuti pembagian trek, urutan fork, dan urutan merge yang disetujui. Bukti integrasi pembatalan masih meminta kolom internal dari respons PO dan berhenti sebelum langkah yang membedakan regresi pembulatan AC23l.

Round 8 findings now in this slice:

- P3-R8-F1, P1-R8-F2, P2-R8-F3: fixed — T78 menghapus satu-satunya tautan supplier setelah submit, mempertahankan planning group, lalu memulihkan supplier melalui item save.
- P3-R8-F2: fixed — T40 memakai payload simpan yang sama dan mengharapkan sukses dengan pembanding Recommendation serta 422 dengan pembanding biasa.
- P3-R8-F3: fixed — T76 menetapkan sisa terbuka nol untuk AC23d dan AC23e serta mempertahankan alokasi pada PO non-`CANCELLED`.
- P3-R8-F4, P1-R8-F4: fixed — N9 menunjuk T35 untuk preview dan T37 untuk approve. Matriks BR19 juga menunjuk T37.
- P1-R8-F5: fixed — T78 dan Ownership integrasi mencantumkan sumber fixture AC16e sebagai baca-saja.
- P2-R8-F4: fixed — Files dan Ownership mencatat sumber baca yang diminta. N9 menunjuk T37, dan N17 mencantumkan AC8b pada T77.
- P4-R8-F6: partly fixed — T79 dan T80 memakai payload yang sama, tetapi asersi reload meminta kolom internal dan bukti AC23l berhenti pada pembatalan pertama.
- PS: partly fixed — Graf dan urutan merge lolos pemeriksaan statis. Daftar bukti integrasi N17 belum sinkron dengan tugas.

Findings:

- id: P3-R9-F1  
  severity: medium  
  rule: AC62, BR29, PK5  
  path: docs/plans/2026-12-24-recommendation-approval.md:175  
  evidence: T79 meminta detail PO menampilkan pasangan `cancelled_line_qty` dan `cancelled_qty`. T80 meminta UI menampilkan pasangan itu setelah reload. Kontrak pada `api.md:216,323–324` hanya menambahkan `active_line_qty` ke respons alokasi. `cancelled_line_qty` adalah kolom internal. Mock yang menambahkan kolom itu dapat membuat tes UI lulus dengan respons yang tidak dikirim API.  
  fix: Periksa pasangan kolom tersimpan di database pada T79. Pada T80, gunakan respons detail sesuai kontrak dan periksa kuantitas yang dirender setelah reload.

- id: P3-R9-F2  
  severity: medium  
  rule: AC23l, G2, N17  
  path: docs/plans/2026-12-24-recommendation-approval.md:176  
  evidence: T79 dan T80 hanya menghubungkan payload pembatalan pertama sebesar 2 ROLL. Konversi dari `active_qty` yang dibulatkan baru menyimpang setelah langkah itu. Nilai 0,33 kg menghasilkan 0,99 ROLL, sedangkan `active_line_qty` masih 1 ROLL (`README.md:235`). Kedua tes integrasi dapat lulus tanpa membuktikan bahwa dialog mengirim sisa 1 ROLL ke route.  
  fix: Lanjutkan skenario dengan respons detail setelah pembatalan pertama. Periksa bahwa dialog mengirim 1 ROLL, route menyimpan total 3 ROLL dan 1,00 kg, serta mutasi yang memakai konversi `active_qty` gagal.

- id: P3-R9-F3  
  severity: low  
  rule: N17, PS  
  path: docs/plans/2026-12-24-recommendation-approval.md:291  
  evidence: T79, T80, dan matriks pada baris 357 mencantumkan pembuktian AC23i, AC23l, dan AC62. N17 masih mencatat T79 hingga AC23f dan T80 hanya untuk navigasi.  
  fix: Tambahkan ketiga kasus pembatalan ke ringkasan T79 dan T80 di N17.

Coverage: Seluruh rencana dan disposisi putaran 8, dengan pemeriksaan mendalam T35–T46, seam T14–T15, matriks AC/AB/BR, serta bukti integrasi terkait. Graf 139 dependensi tidak memiliki edge antartrek paralel. Kedua trek memiliki ownership fungsi, urutan merge, launch group, checkpoint keamanan, Codex CODE review, ledger, hand-off, dan slot tes. Pemeriksaan proses mencakup migrasi dua fase, rehearsal, dan QA.

Limitations: Review statis memakai checkout dan delta yang diberikan. SHA dan posisi sesi tidak diverifikasi karena pemeriksaannya menjalankan Git. Tidak ada berkas yang diubah. Git, tes, gate, dan rehearsal tidak dijalankan.
## Slice P4

Verdict: REVISE
Summary: **[Certain]** Rencana masih perlu membuktikan bahwa payload dialog pembatalan mencapai penyimpanan API dan bahwa URL Prodev dengan periode tidak lengkap menghasilkan request tanpa `priority`. Penanganan 409 untuk aksi legacy di layar Forecast dan Prodev juga belum dialokasikan secara eksplisit. Graf 90 tugas dan 139 dependensi asiklik, tanpa dependensi antartrack paralel.

Round 8 findings now in this slice:
- P1-R8-F1: fixed — T18 memperbarui asersi daftar kolom Discontinue dan menjalankan tesnya sebelum T23 menetapkan Fork SHA.
- P4-R8-F1: fixed — T47 mengubah draf sebelum replay, lalu memeriksa detail terkini serta memastikan key, versi, alokasi, dan activity log tetap sama setelah replay.
- P4-R8-F2: fixed — T53 dan T80 memakai enum `FRAGRANCE`, `IMPORT`, dan `LOCAL`. T80 memeriksa kategori yang dibuka router.
- P4-R8-F3: fixed — T53 merender fixture dengan dua token dan memeriksa bahwa setiap kategori memakai slug baris yang benar saat diizinkan.
- P4-R8-F4: partly fixed — T18 menguji parser dengan periode lengkap, tanpa periode, dan periode parsial. T52 belum mewajibkan pemeriksaan request untuk URL yang periodenya tidak lengkap.
- P4-R8-F5: fixed — T62 memeriksa pesan, refetch, dan jumlah request untuk keempat aksi Kandidat WO. Fixture Alert memakai `/candidates/general/local`.
- P4-R8-F6: partly fixed — T79 mengirim fixture ke rute nyata dan T80 memeriksa payload dialog. Kedua tes masih memakai request yang disiapkan terpisah.
- P4-R8-F7: fixed — Ownership mencatat `candidates.queries.ts` dan `po.service.ts` sebagai baca-saja di track masing-masing.
- PS: partly fixed — Graf dan entri baca-saja yang diminta sudah sesuai. Bukti request Prodev dan integrasi pembatalan masih memiliki celah.

Findings:
- id: P4-R9-F1  
  severity: medium  
  rule: PK5, FD04  
  path: docs/plans/2026-12-24-recommendation-approval.md:148  
  evidence: T18 membuktikan hasil `parseProdevDetailSearch`. Request dibuat terpisah oleh `use.projection.ts:196`. T52 menguji pengiriman `priority` dengan periode valid, sehingga regresi yang mengirim `priority` dari URL tanpa periode lengkap masih bisa lolos. API menolak request itu dengan 400 sesuai `api.md:203`.  
  fix: Di T52, mulai dari URL langsung dan periksa request aktual untuk periode lengkap, tanpa periode, hanya `month`, dan hanya `year`. Hanya periode lengkap yang boleh mengirim `priority`.

- id: P4-R9-F2  
  severity: medium  
  rule: PK5, N17, AC23i, AC23l, AC62  
  path: docs/plans/2026-12-24-recommendation-approval.md:175  
  evidence: T79 mengirim body yang ditulis di plan. T80 membandingkan body dialog dengan fixture dan memasok respons 409 untuk reload. Bukti ini belum meneruskan body yang diserialisasi dialog ke rute cancel atau merender hasil GET setelah pembatalan terminal yang sama. Untuk AC23l, T80 merujuk body literal T79, sementara T79 hanya menyebut jumlah pembatalan pertama dan pasangan nilai tersimpan.  
  fix: Teruskan body aktual dialog ke rute cancel pada database uji terisolasi setelah T73. Periksa kuantitas tersimpan, kirim ulang body yang sama setelah pembatalan terminal, lalu gunakan respons GET aktual untuk memeriksa nilai yang dirender.

- id: P4-R9-F3  
  severity: medium  
  rule: R37, BR27, L217  
  path: docs/plans/2026-12-24-recommendation-approval.md:158  
  evidence: `ui.md:424` menetapkan pesan penutupan dan refetch untuk aksi lama per-WO serta sign dan revoke. T62 menguji keempat aksi Kandidat WO, sedangkan T53 membuktikan kontrol tersembunyi saat `legacy_finished` sudah terbaca. Jika unit selesai setelah layar Forecast dibuka, `recommendation-work-order-panel.tsx:40` masih memetakan semua 409 ke pesan konflik umum. Hook sign dan revoke yang dipakai RM dan Prodev juga hanya menyegarkan sign-off dan Kandidat WO pada error (`use.sign-off.ts:40`).  
  fix: Alokasikan penanganan 409 pada aksi legacy Forecast dan Prodev ke task pemiliknya. Uji aksi dari layar yang masih menampilkan unit belum selesai, lalu periksa pesan penutupan, refetch bacaan WO dan PO yang diizinkan, serta satu request mutasi.

- id: P4-R9-F4  
  severity: low  
  rule: PK3, S11  
  path: docs/plans/2026-12-24-recommendation-approval.md:31  
  evidence: Ringkasan PJ2 masih menyatakan replay mengembalikan hasil pertama. T47 dan `flow.md:415` menetapkan detail PO terkini.  
  fix: Selaraskan ringkasan PJ2 dengan semantik replay PK3.

- id: P4-R9-F5  
  severity: low  
  rule: L009, T02  
  path: docs/plans/2026-12-24-recommendation-approval.md:158  
  evidence: T62 menandai retry dengan payload dan key yang sama sebagai `fail first`. Perilaku itu sudah dilindungi oleh `rm-supplier-compare-dialog.test.tsx:519`, dan service membaca detail dari respons saat ini.  
  fix: Pertahankan kasus replay sebagai tes regresi. Gunakan RED untuk penanganan 409 yang berubah, atau buktikan tes replay dengan mutasi yang mengganti key saat retry.

Coverage: T47–T67, keluaran fe-basis, disposisi putaran 8, bagian desain yang dirujuk, matriks AC/AB/BR, migrasi A/B, backfill, rehearsal, dan QA. Pemeriksaan split mencakup ownership fungsi, urutan merge, satu tugas backend besar per peluncuran, slot tes, checkpoint keamanan, review CODE, ledger, dan hand-off.

Limitations: Review statis memakai checkout dan delta yang diberikan. SHA dan posisi sesi tidak diverifikasi karena pemeriksaannya memanggil Git. Tidak ada file yang diubah dan tidak ada tes, gate, atau rehearsal yang dijalankan.
## Dispositions (orchestrator, 2026-12-24)

Rule: every finding is ACCEPTED, the low findings included. Duplicates share one fix.

Directions:
- PL1 Cancel proof inside the contract (P1-R9-F1, P3-R9-F1, P3-R9-F2): keep `cancelled_line_qty` internal (api.md:323-324);
  do not add it to a response. T79 asserts the stored column in the database and the response fields that the contract
  has (`active_line_qty`, `cancelled_qty`). T80 shows only those fields. Add a second cancel step that reaches the rounding
  case of README:235 (0.33 kg, 0.99 ROLL against `active_line_qty` 1 ROLL).
- PL2 Dialog to route without a browser (P1-R9-F2, P4-R9-F2): one shared fixture file holds the cancel body and the GET
  response after the cancel. T80 asserts that the dialog serializes exactly that body and renders that GET response. T79
  sends that same file to the real route and asserts that the real GET response equals the stored response fixture. The
  browser run of the whole path stays in the QA live check (T86); browser tests need the user's yes (testing policy).
- PL3 URL to request (P1-R9-F4, P4-R9-F1): a web logic test drives `validateSearch` of `prodev/$id.tsx` and the
  `queryParams` of `use.projection.ts` from a raw URL; a URL with `priority` and no full period sends no `priority`.
- PL4 Audits and bounds (P1-R9-F3, P2-R9-F1, P2-R9-F2, P2-R9-F3, P2-R9-F4, P4-R9-F3, and the low findings): T90 lists the
  expected Prisma schema and migration hits of each grep and the real Zod constant names; the T32 audit checks the
  supplier then PO order in the QC and Purchase helpers; a one-unit request above 2000 WOs succeeds; an import that moves an
  item between unlocked units succeeds with its event and history; AC52 separates an active allocation from a fully
  cancelled one; a legacy unit that finishes after the screen loaded gets the closing message and the refetch on the
  per-WO, sign, and revoke actions.
- PS Rerun the sweep with every check of round 3.
