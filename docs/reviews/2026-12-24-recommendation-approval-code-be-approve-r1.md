# CODE review r1 — Recommendation approval, track be-approve

- Reviewed commit: 789d3104a4 (range 635ad3cbfe..789d3104a4, apps and packages, branch feature/recommendation-approval-v3-be-approve)
- Reviewer: Codex CLI, model gpt-6.2-sol, effort high, `codex exec -s read-only`, 3 parallel slices (A1 preview and approve write T35 T36; A2 POST approve T37; A3 Purchase side T38 T39 T40)
- Codex account: `CODEX_HOME=~/.codex` (promax), as the user chose (L658)
- Author: Claude Code (claude-sonnet-5-5), Orca workers
- Verdict: REVISE (A1: 1 high, 6 medium, 3 low; A2: 6 medium, 7 low; A3: 6 medium, 3 low)
- Round: 1
- Review checkout: detached scratch checkout at 789d3104a4; `git status --short` empty before and after

## Slice A1

Verdict: REVISE
Summary: [Certain] Approve dapat mengalami deadlock dengan penulis WO Prodev pada bulan berbeda dalam satu Projection. Klasifikasi juga dapat salah mengenali perubahan supplier, melewatkan periode finalized, dan membulatkan kuantitas alokasi.

Findings:
- id: A1-R1-F1
  severity: high
  rule: D14 (design)
  path: apps/api/src/modules/application/purchase/po/recommendation-approval/recommendation-approval.write.shared.ts:64
  evidence: Approve Januari mengunci item X lalu menyisipkan APPROVER. Foreign key pada `schema.prisma:1192` meminta `KEY SHARE` pada Projection P. Upsert Februari untuk item X mengambil `FOR UPDATE` pada P lebih dulu, lalu menunggu item X (`prodev/work-order/work-order.service.ts:94-108`, `prodev/internal/prodev.lock.shared.ts:33-39`). Kunci unit Januari dan Februari berbeda, sehingga kedua transaksi bisa saling menunggu.
  fix: Masukkan kunci Projection ke urutan global. Ambil `FOR KEY SHARE` untuk semua Projection yang relevan, dalam urutan ID, sebelum kunci item dan WO. Tambahkan tes konkurensi Januari dan Februari.

- id: A1-R1-F2
  severity: medium
  rule: D14, AC55
  path: apps/api/src/modules/application/purchase/po/recommendation-approval/recommendation-approval.service.ts:162
  evidence: Set kunci dan peta supplier berasal dari baris Draft PO yang tersisa. WO 100 dengan alokasi aktif 100 tidak menyumbang item atau supplier ke peta. Jika supplier berubah A ke B, perbandingan atas daftar baris kosong tetap lolos. Jika Purchase membatalkan 10 sebelum approve mengunci WO, baris sisa 10 muncul dan salah diberi `SUPPLIER_CHANGED` walaupun supplier tetap A.
  fix: Bangun set kunci dan peta supplier dari semua item WO positif yang lolos pemeriksaan tahap, ID, dan fingerprint. Bandingkan peta itu setelah kunci diambil, lalu hitung sisa dari alokasi yang sudah stabil.

- id: A1-R1-F3
  severity: medium
  rule: BR8
  path: apps/api/src/modules/application/purchase/po/recommendation-approval/recommendation-approval.classify.shared.ts:150
  evidence: `flow.md:311` menetapkan `RM_PERIOD_FINALIZED` jika periode salah satu WO finalized. Filter `quantity > 0` membuang WO nol sebelum pemeriksaan periode. Unit dengan WO X sebesar 10 di periode terbuka dan WO Y sebesar 0 di periode finalized tetap lolos.
  fix: Periksa dan kunci periode semua WO dari entri `SIGNED` yang mencapai pemeriksaan tersebut. Terapkan filter positif untuk pemeriksaan supplier, persetujuan WO, dan pembuatan baris Draft PO.

- id: A1-R1-F4
  severity: medium
  rule: D14, BR10
  path: apps/api/src/modules/application/purchase/po/recommendation-approval/recommendation-approval.service.ts:159
  evidence: Kedua klasifikasi memakai snapshot kurs yang dibaca sebelum kunci supplier, item, periode, dan WO. Jika refresh menyimpan USD 16.200 ketika approve menunggu kunci item, transaksi tetap menyimpan USD 16.000. `flow.md:391` menetapkan snapshot yang berlaku saat WO disetujui.
  fix: Pilih snapshot sekali setelah kunci diperoleh. Gunakan snapshot itu untuk `RATE_MISSING`, persetujuan WO, dan Draft PO.

- id: A1-R1-F5
  severity: medium
  rule: S12, BR10, BR11
  path: apps/api/src/modules/application/purchase/po/recommendation-approval/recommendation-approval.write.shared.ts:208
  evidence: WO 80.000.000.000.000 dengan alokasi aktif 0,01 menyisakan 79.999.999.999.999,99. Konversi `.toNumber()` pada baris dan alokasi menghasilkan 79.999.999.999.999,98. Pemeriksaan batas alokasi menerima nilai yang lebih kecil itu, sehingga 0,01 hilang dari Draft PO.
  fix: Teruskan `Decimal` atau teks desimal eksak dari grouping plan sampai penyimpanan baris dan alokasi. Tambahkan tes regresi untuk sisa tersebut.

- id: A1-R1-F6
  severity: medium
  rule: D14, BR8
  path: apps/api/src/modules/application/purchase/po/recommendation-approval/recommendation-approval.service.ts:67
  evidence: Snapshot preview berakhir sebelum klasifikasi membaca alokasi melalui `prisma`. Jika approve lain menyetujui WO 40 dan mengalokasikan semuanya di antara kedua pembacaan, preview menggabungkan tahap `WAITING_APPROVAL` lama dengan sisa nol yang baru. Hasilnya satu unit lolos dengan nol Draft PO. Sebelum commit hasilnya satu Draft PO, dan sesudah commit unitnya `ALREADY_APPROVED`.
  fix: Jalankan pembacaan tahap, batas WO, dan klasifikasi preview dalam satu transaksi baca-saja `RepeatableRead`.

- id: A1-R1-F7
  severity: medium
  rule: S11, BR12
  path: apps/api/src/modules/application/purchase/po/recommendation-approval/recommendation-approval.service.ts:346
  evidence: Hash menormalkan huruf pada ID tanda tangan, tetapi klasifikasi membandingkan ID mentah di `recommendation-approval.classify.shared.ts:89-97`. GUID huruf besar lolos skema. Dalam batch, entri itu dapat tersimpan sebagai `SIGN_OFF_STALE`. Pengiriman ulang dengan ID huruf kecil dan key yang sama mengembalikan hasil stale tersebut.
  fix: Gunakan normalisasi GUID yang sama untuk validasi tahap dan ID, klasifikasi preview, serta hash request.

- id: A1-R1-F8
  severity: low
  rule: T01
  path: apps/api/src/test/purchase/po/recommendation-approval/recommendation-approval.approve.test.ts:479
  evidence: Tes menyebut kegagalan pada statement terakhir. Total yang melampaui batas berhenti di `prepareDraftPos` sebelum insert PO. Kasus kedua melempar error setelah seluruh writer selesai. Keduanya membuktikan rollback transaksi, tetapi belum menguji kegagalan pada batch penulisan terakhir yang diminta T36.
  fix: Buat batch penulisan terakhir gagal melalui fixture database dan periksa bahwa batch yang lebih awal ikut dibatalkan.

- id: A1-R1-F9
  severity: low
  rule: T01
  path: apps/api/src/test/purchase/po/recommendation-approval/recommendation-approval.preview.test.ts:98
  evidence: Tes mengklaim membuktikan bahwa ID diperiksa sebelum fingerprint. Kedua request menguji satu kegagalan dan sama-sama mengharapkan `SIGN_OFF_STALE`. Membalik urutan kedua pemeriksaan tetap membuat tes lulus.
  fix: Namai tes sesuai dua penolakan yang dibuktikannya.

- id: A1-R1-F10
  severity: low
  rule: "-"
  path: apps/api/src/modules/application/purchase/po/recommendation-approval/recommendation-approval.service.ts:36
  evidence: Pemetaan nama grup dan label unit diulang di `po.service.ts:142` dan `deleted-draft/deleted-draft.service.ts:133`. Approve dan detail menampilkan `FP Local Januari 2027`. Log delete menampilkan `FP Local 01/2027`.
  fix: Pakai satu pembentuk label unit dengan format periode yang dipilih secara eksplisit oleh pemanggil.

Coverage: T35–T36 pada `789d3104a4`, termasuk klasifikasi, `SUPPLIER_MISSING` beserta baris item, batas 2.000 WO, grouping Merge dan Separate, draft core, alokasi dan Priority, event `DRAFT_PO_CREATED`, konfirmasi kosong, replay, penguncian, dan jumlah query. Slot SKU → ID item → ID WO konsisten dengan aturan grouping. `ALREADY_APPROVED` sebagai skip preview dan hitungan WO positif untuk ringkasan preview konsisten dengan pemakaiannya. Bukti riwayat create tersedia lewat `DRAFT_PO_CREATED`. Enum audit PO yang ada tidak memiliki tipe create.

Limitations: Pemeriksaan statis memakai diff, berkas lokal, dan bukti keamanan yang disediakan. Git, tes, dan gate tidak dijalankan. Pemisahan kunci PO dan supplier milik T32 serta alur koreksi–hapus–revisi AC36 dinilai terhadap dokumen integrasi. Tes komponen AC36 hanya membuktikan aturan delete pada status yang disiapkan fixture.

## Slice A2

Verdict: REVISE
Summary: [Certain] Slice A2 dapat mengakhiri konfirmasi kosong tanpa log aktivitas. Pemeriksaan supplier, periode, kurs, dan idempotensi juga masih dapat menghasilkan keputusan yang berbeda dari kontrak.

Findings:
- id: A2-R1-F1
  severity: medium
  rule: S02, BR25, AC32
  path: apps/api/src/modules/application/purchase/po/recommendation-approval/recommendation-approval.service.ts:367
  evidence: `runRecommendationAction` mengakhiri konfirmasi kedaluwarsa sebelum memanggil `run`, yang mengabaikan `endedEmptyConfirmationIds`. Jika unit A memiliki konfirmasi aktif dan sudah berisi WO 5 kg, batch dapat menyimpan `EMPTY_ENDED` untuk A sambil mengembalikan `SKIPPED`. Controller baris 17–25 hanya membuat log untuk `APPROVED` dan `CONFIRMED_EMPTY`.
  fix: Teruskan identitas unit yang mengalami `EMPTY_ENDED` ke controller. Catat perubahan itu dalam log batch dan uji bahwa replay tidak menambah log.

- id: A2-R1-F2
  severity: medium
  rule: D14, AC55, AC55b
  path: apps/api/src/modules/application/purchase/po/recommendation-approval/recommendation-approval.service.ts:162
  evidence: Lock item dan perbandingan supplier di baris 164–180 memakai `outcome.lines`. Jika WO X berjumlah 100 kg dan sudah teralokasi 100 kg, X tidak punya baris Draft PO. Perubahan supplier utama X dari A ke B bisa lolos dan unit tetap disetujui meskipun `flow.md:242` mewajibkan pemeriksaan setiap item.
  fix: Bentuk peta supplier dan set lock dari seluruh item WO positif yang perlu diperiksa. Bandingkan peta setelah lock item, sebelum memutuskan `RATE_MISSING` atau membuang baris bersisa nol.

- id: A2-R1-F3
  severity: medium
  rule: BR16, AC23d
  path: apps/api/src/modules/application/purchase/po/recommendation-approval/recommendation-approval.classify.shared.ts:191
  evidence: Kode memeriksa mata uang semua item WO positif sebelum menghitung sisa alokasi. WO 100 kg yang sudah teralokasi 100 kg dan memakai link USD mendapat 422 `RECOMMENDATION_RATE_MISSING` saat snapshot tidak tersedia. `flow.md:316–320` mensyaratkan kurs untuk baris non-IDR dan tetap menyetujui unit tanpa baris baru.
  fix: Hitung sisa alokasi terlebih dahulu. Wajibkan kurs hanya untuk baris non-IDR dengan sisa positif.

- id: A2-R1-F4
  severity: medium
  rule: D14, H05
  path: apps/api/src/modules/application/purchase/po/recommendation-approval/recommendation-approval.classify.shared.ts:148
  evidence: Filter `quantity > 0` juga menentukan WO yang diperiksa periodenya di baris 164–181. Unit `SIGNED` dengan WO 30 kg pada periode terbuka dan WO 0 kg pada periode `FINALIZED` lolos. `flow.md:311` memeriksa periode setiap WO, sedangkan batas kuantitas positif berlaku pada penulisan di baris 333–335.
  fix: Periksa dan kunci periode seluruh WO unit `SIGNED` yang lolos pemeriksaan tahap, ID, dan fingerprint. Terapkan batas kuantitas positif pada penulisan WO.

- id: A2-R1-F5
  severity: medium
  rule: E03, H05
  path: apps/api/src/modules/application/purchase/po/recommendation-approval/recommendation-approval.service.ts:263
  evidence: Projection yang tidak ada terbaca sebagai unit DRAFT kosong. Entri `EMPTY` dengan `lifecycle_id: null` dan fingerprint kosong mencapai `createMany`. FK di `schema.prisma:1192` menolak insert dan transaksi batch berakhir dengan 500. `api.md:271` mendokumentasikan 404 `NOT_FOUND` untuk Projection yang tidak ada.
  fix: Validasi keberadaan Projection secara batch setelah pemeriksaan replay dan sebelum menulis. Petakan kegagalan FK Projection yang relevan ke respons `NOT_FOUND`.

- id: A2-R1-F6
  severity: medium
  rule: S11, BR12
  path: apps/api/src/modules/application/purchase/po/recommendation-approval/recommendation-approval.service.ts:346
  evidence: Hash mengubah ID sign-off ke huruf kecil. Schema menerima GUID huruf besar, tetapi `classify.shared.ts:89,95,97` membandingkan string apa adanya. Untuk MAKER yang tersimpan dalam huruf kecil, versi huruf besar mendapat `SIGN_OFF_STALE` pada key baru tetapi dapat menerima replay 200 dengan key yang sudah tersimpan.
  fix: Gunakan bentuk ID yang sama untuk hashing, perbandingan, dan penulisan. Uji perubahan kapitalisasi pada permintaan pertama dan pada replay.

- id: A2-R1-F7
  severity: low
  rule: N9
  path: apps/api/src/test/purchase/po/recommendation-approval/recommendation-guard.routes.test.ts:208
  evidence: Regex hanya mencari nama `requireApprovalReleased`. Ia tetap lulus jika nama itu hanya muncul pada import, komentar, atau registrasi route lain dalam file yang sama.
  fix: Periksa pemasangan guard pada setiap registrasi route. Tambahkan kasus negatif dengan import yang masih ada dan satu route tanpa guard.

- id: A2-R1-F8
  severity: low
  rule: T08, AC16k
  path: apps/api/src/test/purchase/po/recommendation-approval/recommendation-approval.approve.order.test.ts:118
  evidence: Tes yang menyebut replay hanya mengirim satu request dengan key baru di baris 125. Ia membuktikan `ALREADY_APPROVED`, tetapi tidak memeriksa replay dari hasil yang tersimpan.
  fix: Kirim ulang body dan key yang sama. Tegaskan `replayed: true`, hasil pertama yang sama, dan jumlah penulisan yang tetap.

- id: A2-R1-F9
  severity: low
  rule: T02, AC8, AC20f
  path: apps/api/src/test/purchase/po/recommendation-approval/recommendation-approval.approve.order.test.ts:132
  evidence: AC8 mengubah WO sehingga fingerprint request dan MAKER sama-sama berbeda dari fingerprint kini. Tes masih lulus jika perbandingan fingerprint request dihapus. AC20f di baris 193–201 memakai fingerprint terkini pada kasus `NOT_EMPTY`, sehingga tes juga lulus jika pemeriksaan fingerprint dipindahkan ke depannya.
  fix: Uji AC8 dengan MAKER dan isi yang tetap cocok serta fingerprint request yang salah. Uji AC20f dengan ID valid, WO positif, dan fingerprint yang salah.

- id: A2-R1-F10
  severity: low
  rule: T02, T37
  path: apps/api/src/test/purchase/po/recommendation-approval/recommendation-approval.approve.route.test.ts:344
  evidence: Kasus semua unit `SKIPPED` menjanjikan tidak ada WO change row. `writtenRows()` di baris 42–50 hanya menghitung WO berstatus `APPROVED`. Setelah replay, tes hanya memeriksa jumlah row idempotensi.
  fix: Bandingkan WO change row dan seluruh hitungan penulisan sebelum request, setelah respons pertama, dan setelah replay.

- id: A2-R1-F11
  severity: low
  rule: T02, AC54
  path: apps/api/src/test/purchase/po/recommendation-approval/recommendation-approval.approve.bound.test.ts:97
  evidence: Kasus 2.500 WO memeriksa jumlah statement untuk Draft PO, line, dan allocation. Ia tidak memeriksa tiga chunk update WO dan tiga chunk insert WO change yang ditentukan `flow.md:326–340`.
  fix: Tegaskan jumlah statement serta jumlah WO dan WO change yang tersimpan.

- id: A2-R1-F12
  severity: low
  rule: A04, A05
  path: apps/api/src/modules/application/purchase/po/recommendation-approval/recommendation-approval.guard.shared.ts:2
  evidence: Middleware fitur mengimpor singleton Prisma langsung untuk menjalankan pemeriksaan release. A04 menempatkan impor itu pada service.
  fix: Pertahankan middleware pada route. Panggil pemeriksaan release melalui service yang menyediakan Prisma kepada helper be-basis.

- id: A2-R1-F13
  severity: low
  rule: "-"
  path: apps/api/src/modules/application/purchase/po/recommendation-approval/recommendation-approval.service.ts:42
  evidence: Format label unit sudah ada di `candidates.units.shared.ts:32` dan diulang di sini serta `po.service.ts:143`. Ketiganya memetakan grup, nama Projection, dan bulan dengan cara yang sama.
  fix: Gunakan satu formatter label di modul Purchase untuk ketiga pemanggil.

Coverage: Saya memeriksa diff T37, mount URL publik, `requirePerm`, `forbidActAs`, gate N9, schema, body limit 64 KiB, dan kuota per aktor. Saya menelusuri replay pertama, lock unit eksklusif, replay kedua, batas WO, tahap, ID, fingerprint, pemeriksaan supplier dan periode, versi WO, penyimpanan hasil, error satu unit, dan log aktivitas. Saya juga membaca tes route, order, dan bound serta bukti keamanan. Deadlock pada fixture AC55 berasal dari insert link setelah lock item. Jalur item save yang tersedia mengambil lock supplier sebelum lock item.

Limitations: Review statis memakai diff yang disediakan. Saya tidak menjalankan tes atau gate. Bukti keamanan mencatat source `e8b4d9b8c8` dan hasil scan `6909cc90ab`. Perilaku lintas track, termasuk perubahan `lockPurchaseOrder` milik T32, dinilai dari kontrak integrasi. Saya menjalankan `team:whoami` dari boot sequence, yang memanggil Git secara tidak langsung dan gagal membaca `origin/staging`. Tidak ada perubahan file.

## Slice A3

Verdict: REVISE
Summary: [Certain] Slice A3 pada `789d3104a4` memiliki konflik urutan lock antara amend dan approval Rekomendasi. Pemeriksaan BR26 saat amend memakai kondisi sebelum perubahan, dan draft delete masih memiliki celah pada izin kategori serta pencatatan audit.

Findings:

- id: A3-R1-F1
  severity: medium
  rule: D14
  path: apps/api/src/modules/application/purchase/po/amend/amend.service.ts:323
  evidence: Amend mengunci WO sebelum `item_suppliers` pada baris 380. Approval Rekomendasi mengunci semua link supplier untuk item sebelum WO (`po.service.ts:1273`, `recommendation-approval.service.ts:164–171`). Misalnya, PO supplier B masih dapat di-amend karena baris lain terbuka, meski baris X sudah ditutup. Saat approval ulang membuat draft sisa X untuk supplier A, approval dapat memegang link X–B dan menunggu WO X. Amend yang mengubah jumlah dan menyinkronkan harga X dapat memegang WO X dan menunggu link X–B.
  fix: Samakan urutan lock link harga dan WO pada kedua jalur. Uji dua supplier dengan lock yang ditahan secara deterministik.

- id: A3-R1-F2
  severity: medium
  rule: BR26
  path: apps/api/src/modules/application/purchase/po/amend/amend.service.ts:176
  evidence: Amend mengecualikan baris berdasarkan alokasi yang masih tersimpan. Amend yang sama dapat menghapus alokasi itu pada baris 516. Contohnya, baris X berisi 10 unit alokasi Rekomendasi dan 5 unit manual yang sudah dibatalkan. Amend yang memindahkan tanggal dan menurunkan `ordered_qty` dari 15 ke 5 menghapus alokasi X setelah pemeriksaan BR26 melewati X. Jika baris lain menjaga PO tetap aktif, X tersimpan sebagai baris biasa di bulan yang sudah memiliki PO biasa untuk X.
  fix: Tentukan pengecualian BR26 dari alokasi yang akan tersisa setelah amend. Pertahankan urutan lock item dan WO saat memvalidasi hasilnya.

- id: A3-R1-F3
  severity: medium
  rule: BR28, AC41c, H06
  path: apps/api/src/modules/application/purchase/po/po.service.ts:2232
  evidence: `assertAllocationStage` memeriksa penutupan unit legacy sebelum guard BR28. Jika replace menambah baris dengan alokasi dari WO legacy berkuantitas 6 yang sudah teralokasi 6, responsnya `RECOMMENDATION_LEGACY_CLOSED`. Kontrak di `docs/modules/forecast/recommendation-approval/api.md:227` menetapkan `RECOMMENDATION_ALLOCATION_LOCKED` untuk kasus tersebut.
  fix: Periksa larangan BR28 sebelum penutupan unit legacy. Pertahankan prioritas `RECOMMENDATION_FLOW_UNIT` untuk alokasi baru atau yang dinaikkan dari WO alur baru.

- id: A3-R1-F4
  severity: medium
  rule: S05
  path: apps/api/src/modules/application/purchase/po/deleted-draft/deleted-draft.service.ts:183
  evidence: Delete membaca alokasi dan mengambil lock unit sebelum memeriksa izin kategori pada baris 191. Token dengan izin hapus LOCAL saja dapat menahan lock unit milik PO IMPORT sambil menunggu lock PO atau supplier, sebelum akhirnya menerima 403. Replace memiliki urutan yang sama pada `po.service.ts:2187–2190`.
  fix: Setelah mengambil `SUPPLIER_CATEGORY` shared, periksa kategori PO sebelum membaca alokasi atau mengambil lock unit. Ulangi pemeriksaan izin setelah PO terkunci.

- id: A3-R1-F5
  severity: medium
  rule: BR17, AB6
  path: apps/api/src/modules/application/purchase/po/deleted-draft/deleted-draft.service.ts:207
  evidence: Alasan yang hanya berisi `U+0007` lolos `.trim().min(1)` pada skema dan pemeriksaan `!body.reason`. Delete menyimpan alasan tanpa teks yang dapat dibaca, lalu controller membuang karakter tersebut sehingga activity log mencatat alasan kosong.
  fix: Bersihkan karakter kontrol dan validasi hasilnya sebelum menghapus draft. Gunakan alasan hasil validasi untuk event, audit, dan activity log.

- id: A3-R1-F6
  severity: medium
  rule: S26, L139
  path: apps/api/src/modules/application/purchase/po/deleted-draft/deleted-draft.controller.ts:33
  evidence: Controller membersihkan `reason`, tetapi memasukkan `label` langsung ke activity log. Label Prodev memuat nama grup dari database (`deleted-draft.service.ts:135`), dan skema nama grup menerima baris baru di tengah nama (`packages/shared/src/prodev/projection.schema.ts:47`).
  fix: Bersihkan label dengan `withoutControlChars` sebelum mencatatnya, seperti pada controller approval Rekomendasi.

- id: A3-R1-F7
  severity: low
  rule: T01, T40
  path: apps/api/src/test/purchase/po/amend/amend.recommendation.test.ts:118
  evidence: Tes amend hanya mengubah tanggal dan menghitung dua link yang masih terisi. Tes ini tidak menjalankan penulisan kuantitas alokasi pada `amend.service.ts:506–516` atau memeriksa nilai kedua kolom snapshot setelah penulisan itu.
  fix: Tambahkan kasus amend yang mengurangi sebagian alokasi. Periksa kuantitas baru, `recommendation_sign_off_id`, dan `work_order_priority`.

- id: A3-R1-F8
  severity: low
  rule: AC32
  path: apps/api/src/test/purchase/po/po.publish-recommendation.test.ts:90
  evidence: Tes berlabel AC32 memanggil service dan memeriksa `PO_ALLOCATED`. Tes itu tidak memeriksa activity log yang ditetapkan AC32.
  fix: Hapus label AC32 dari tes publish. Kaitkan AC32 dengan tes route yang memeriksa activity log.

- id: A3-R1-F9
  severity: low
  rule: DRY
  path: apps/api/src/modules/application/purchase/po/deleted-draft/deleted-draft.service.ts:133
  evidence: Pemetaan nama grup dan pembentukan label unit ditulis ulang di `po.service.ts:117–146` serta `recommendation-approval.service.ts:36–45`. Detail dan preview memakai nama bulan, sedangkan log delete memakai `MM/YYYY`.
  fix: Gunakan satu pembentuk label dengan pilihan format periode yang eksplisit.

Coverage: T38–T40, termasuk alasan dan audit delete, pembacaan ulang alokasi dan respons 409, kedua jalur publish, BR26 dan BR28, pengecualian target merge, kompatibilitas respons L034, jumlah statement, serta tes terkait. Fixture AC36 sesuai untuk membuktikan bagian delete. Perubahan flag pada AC55 menghindari inversi lock pada fixture, dan jalur item save mengambil lock supplier sebelum item.

Limitations: Review statis berdasarkan diff dan source yang tersedia. Git, tes, dan gate tidak dijalankan. Urutan supplier sebelum PO pada helper satu statement bergantung pada perubahan T32 milik `be-core`. Verifikasi helper tersebut dan alur koreksi–delete–revise penuh memerlukan branch integrasi.


## Dispositions (orchestrator, ARC)

All findings are accepted with the fix line of each finding as the direction. The fix owner is the be-approve track. Lows are fixed on this branch too. If a finding is wrong when the fix owner reads the code, the owner rejects it with path:line evidence in the report instead of changing the code.

- A1-R1-F1 (high, design D14): accepted. The Projection rows join the global lock order: take `FOR KEY SHARE` on every relevant Projection, in id order, before the item and WO locks, in the approve path (and in every path of this track that inserts a row with a foreign key to a Projection). Add the January and February concurrency test of the finding. The orchestrator updates flow.md → Lock order at the records task (T81/T82).
