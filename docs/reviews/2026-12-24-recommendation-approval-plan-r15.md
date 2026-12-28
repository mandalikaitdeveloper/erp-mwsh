# PLAN review r15 — Recommendation approval

- Reviewed commit: a807b0b0c9 (delta be93d0270a..a807b0b0c9)
- Reviewer: Codex CLI 0.179.0, model gpt-6.2-sol, effort high, `codex exec -s read-only`, 4 parallel slices
  (P1 contract, basis, fork, merges, integration, QA; P2 be-core; P3 be-approve and be-cancel; P4 be-legacy and FE)
- Codex account: `CODEX_HOME=~/.codex` (the terminal account, promax plan), as the user chose (L658)
- Author: Claude Code (claude-opus-5-5), Orca worker ctx_abf03df84cad (dispatch ctx_eb2d19cfb711)
- Verdict: REVISE (P1, P2, P3, P4); 0 high, 8 medium, 3 low
- Round: 15; the user lifted the cap at r5 and chose to continue at r13 ("Keep going until APPROVED")
- Review checkout: detached scratch checkout at a807b0b0c9; `git status --short` empty before and after

## Slice P1

Verdict: REVISE  
Summary: **[Certain]** Graf 92 tugas dan 143 dependensi bebas siklus dan tidak memiliki dependensi langsung antartrek paralel. Pemulihan cancel setelah 409 kini memiliki mutasi tersendiri. Bukti RED masih perlu dilengkapi untuk beberapa alur integrasi dan fixture `approvers`.

Round 14 findings now in this slice:

- P1-R14-F1: partly fixed — N18 menetapkan salinan scratch dan pemilik kode, tetapi beberapa alur masih belum memiliki sasaran mutasi yang bisa diperiksa.
- P1-R14-F2: fixed — T80 melewati reload setelah `STALE_PURCHASE_ORDER_VERSION` dan mengharuskan assertion reload atau kuantitas yang tampil gagal.
- P1-R14-F3: fixed — T80 memeriksa parameter `category` pada URL sebelum navigasi dan kategori yang dibuka sesudahnya.
- P1-R14-F4: fixed — Files dan Ownership T77 mencantumkan writer dan fixture tanda tangan. Files T90 mencantumkan `discontinue-search.test.ts`.
- P3-R14-F3: fixed — N18 menyalin tes dan fixture yang belum dikomit untuk tugas integrasi. Mutasi `findMergeDrafts` menjadi tanggung jawab `be-approve`.
- P3-R14-F4: fixed — Files dan Ownership mencantumkan `rm-work-order.shared.ts` untuk T77 dan `rate.limit.ts` untuk T37.
- P4-R14-F2: partly fixed — T77 dan T48 mengisi snapshot WO untuk `loadApprovers` dan memisahkan kedua mutasi filter. Fixture masih belum menjamin dua entri `approvers` yang berbeda.
- P4-R14-F3: fixed — Ownership mencantumkan `sign-off.shared.ts` untuk T48 dan `rm-work-order.shared.ts` untuk T77 sebagai sumber baca.
- PS: partly fixed — Graf dan referensi matriks valid. Beberapa sasaran mutasi belum tercantum di Files atau belum memiliki skenario RED.

Findings:

- id: P1-R15-F1
  severity: medium
  rule: L009, N18, PF5, PQ1
  path: docs/plans/2026-12-24-recommendation-approval.md:329
  evidence: N18 mengharuskan satu mutasi per aturan atau race. T76 menjanjikan mutasi untuk setiap alur, tetapi N18 hanya menargetkan perhitungan kuantitas Draft PO. Mutasi tersebut tidak membuktikan AC22, AC36, atau total Kandidat WO AC49. T78 juga menguji replay submit AB12, sedangkan N18 hanya menunjuk replay approve dan filter READY.
  fix: Cantumkan file, fungsi, pemilik, dan assertion RED untuk setiap alur integrasi yang dijanjikan. Jalankan setiap mutasi secara terpisah dan catat GREEN dengan kode asli.

- id: P1-R15-F2
  severity: medium
  rule: L009, N18
  path: docs/plans/2026-12-24-recommendation-approval.md:316
  evidence: Prosedur sebelum commit menyalin tes dan fixture ke worktree dari HEAD. T48 menambah filter `approvers` dan memutasinya dalam tugas yang sama. HEAD sebelum T48 belum memiliki filter itu. RED dari salinan tersebut tidak dapat menunjukkan bahwa melewati filter baru menyebabkan kegagalan.
  fix: Untuk mutasi kode yang baru ditulis dalam tugas yang sama, salin juga perubahan produksi yang relevan ke scratch. Buktikan tes lulus di scratch sebelum menerapkan satu mutasi.

- id: P1-R15-F3
  severity: medium
  rule: AC27e, BR27, L471, PQ4
  path: docs/plans/2026-12-24-recommendation-approval.md:186
  evidence: T77 mewarisi fixture T48, yang membedakan nama dan tanda tangan tetapi tidak menetapkan `approved_by` yang berbeda. `apps/api/src/modules/application/forecast/internal/sign-off/sign-off.shared.ts:71` mengelompokkan hasil berdasarkan `approved_by`. Jika kedua WO memakai akun yang sama dan persetujuan unit yang disaring lebih lama, meneruskan semua ID ke `loadApprovers` tetap hanya menampilkan entri yang diharapkan.
  fix: Gunakan dua akun berbeda untuk WO yang tampil dan WO yang disaring. Pastikan koleksi tanpa filter memuat kedua akun sebelum memeriksa bahwa respons route hanya memuat akun yang diizinkan.

- id: P1-R15-F4
  severity: low
  rule: L228, N14, PS
  path: docs/plans/2026-12-24-recommendation-approval.md:189
  evidence: T80 merujuk guard kategori dan memutasi hook cancel, tetapi Files hanya mencantumkan dialog dan fixture sebagai sumber baca. Ownership mencantumkan `po-capability-guard.tsx` dan `use.po.ts`, tetapi belum mencantumkan komponen tautan yang dimutasi. T79 juga memakai `po.service.ts` sebagai sasaran mutasi cancel tanpa mencantumkannya di Files T79.
  fix: Sinkronkan Files dan Ownership dengan sumber baca dan sasaran mutasi T79 serta T80. Tandai bahwa perubahan kode produksi untuk mutasi hanya berlaku di scratch.

Coverage: Seluruh plan dan disposisi r14 dari empat slice. Pemeriksaan mendalam mencakup T1–T23, T68–T89, dan T90, termasuk kontrak, basis, fork, kepemilikan fungsi, urutan merge, peluncuran, slot tes, checkpoint keamanan, CODE review, ledger, bukti AC/AB/BR, rehearsal, records, dan QA.

Limitations: Pemeriksaan statis memakai checkout dan delta yang diberikan. SHA dan ketersediaan dump produksi belum diverifikasi secara independen. Git, tes, gate, mutasi, dan rehearsal tidak dijalankan. Tidak ada file yang diubah.
## Slice P2

Verdict: REVISE
Summary: **[Certain]** T24 membuktikan batas kuantitas positif Discontinue, tetapi belum mencakup penghapusan WO dengan alokasi yang sudah batal penuh. T30 sudah menambahkan race perubahan supplier, tetapi fixture belum menjamin submit mencapai lock item sebelum perubahan commit.

Round 14 findings now in this slice:

- P2-R14-F1: fixed — T24 menguji rute Discontinue dengan sisa alokasi 60 kg, target 50 kg ditolak, dan target 60 kg disimpan dengan alokasi tetap utuh.
- P2-R14-F2: fixed — T25 menguji perpindahan FG yang sah lewat jalur bulk, riwayat kedua unit, dan efek berbeda untuk WO nol dan positif.
- P2-R14-F3: fixed — T30 dan matriks AC20a mencakup 422 `RECOMMENDATION_EMPTY` tanpa baris MAKER, action request, atau activity log baru.
- P2-R14-F4: partly fixed — T30 menetapkan race terpisah dari AC40f, tetapi belum menentukan set supplier dan penghalang commit untuk mencapai lock item secara deterministik.
- P1-R14-F4, P3-R14-F4, P4-R14-F3: fixed — Untuk bagian yang menyentuh `be-core`, Files T77 dan Ownership integrasi mencantumkan `rm-work-order.shared.ts` sebagai sumber baca dan target mutasi scratch.
- PS: partly fixed — Graf 92 tugas dan 143 dependensi bebas siklus. Cakupan AC52 untuk Discontinue masih terbuka.

Findings:

- id: P2-R15-F1
  severity: medium
  rule: BR16, AC52, T07
  path: docs/plans/2026-12-24-recommendation-approval.md:133
  evidence: T24 menguji alokasi batal penuh hanya pada General reset dan Prodev discard. `ui.md:144` juga menetapkan 409 untuk Hapus pada Discontinue. Di `material.service.ts:238–248`, target nol mengarah ke penghapusan jika guard alokasi lolos. Jika guard hanya memeriksa sisa `100 − 100 = 0`, penghapusan mencapai FK `Restrict` di `schema.prisma:2382` tanpa membuktikan respons 409 yang disyaratkan.
  fix: Tambahkan kasus `POST /api/app/forecast/discontinue/materials/work-orders` dengan target nol dan alokasi 100 yang batal penuh. Periksa 409 serta WO dan alokasi yang tetap utuh. Cantumkan kasus itu pada baris AC52.

- id: P2-R15-F2
  severity: medium
  rule: D14, AC55b, L471
  path: docs/plans/2026-12-24-recommendation-approval.md:139
  evidence: T30 mengharuskan submit membaca supplier A lalu menunggu lock item. Jika item save mempertahankan A sebagai supplier non-preferred, `item-supplier.service.ts:223–232` mengunci A `FOR SHARE`. Submit mengambil `FOR UPDATE` atas A sebelum mengunci item menurut `flow.md:221–235`. Dalam fixture itu, submit berhenti di lock supplier dan pengamatan lock item tidak tercapai.
  fix: Gunakan perubahan dari supplier A saja ke supplier B saja dalam planning group yang sama. Tetapkan penghalang setelah item save memperoleh lock item. Buktikan submit membaca A dan menunggu lock item sebelum melepas penghalang. Periksa 409 tanpa perubahan dan pastikan mutasi yang melewati pembacaan ulang membuat tes gagal.

Coverage: Rencana lengkap, delta r15, seluruh slice dan disposisi r14, serta pemeriksaan mendalam T24–T34 terhadap dokumen modul dan sumber terkait. Pemeriksaan mencakup graf dependensi, kepemilikan fungsi, urutan merge, bukti integrasi, checkpoint keamanan, CODE review, ledger, hand-off, slot tes, grup peluncuran, rehearsal, dan QA.

Limitations: SHA mengikuti checkout dan delta yang diberikan. `team:whoami` pada awal sesi memanggil Git secara internal, dan percobaan fetch `origin/staging` gagal. Saya tidak menjalankan tes, gate, mutasi, atau rehearsal.
## Slice P3

Verdict: REVISE
Summary: **[Certain]** T37 memperbaiki bukti isolasi kuota, dan fixture pecahan T44 sekarang mencapai migrasi C. N18 masih dapat menghasilkan bukti RED yang keliru jika salinan scratch dibuat sebelum kode tugas yang diuji ikut disalin.

Round 14 findings now in this slice:
- P3-R14-F1: fixed — T44 memasukkan nilai yang lolos CHECK lama dan menetapkan `cancelled_line_qty = 3.01` setelah B.
- P3-R14-F2: fixed — T37 memberi aktor kedua izin `forecast:rm:approve`, unit yang siap, dan key baru. Preview dan approve dari IP yang sama wajib menjawab 200.
- P3-R14-F3 dan P1-R14-F1: partly fixed — N18 menyalin tes baru dan menunjuk pemilik mutasi `findMergeDrafts`. T74, T76, dan T78 masih menunjuk folder sebagai sasaran mutasi.
- P3-R14-F4, P1-R14-F4, dan P4-R14-F3: fixed — T37 dan T77 mencantumkan sumber baca yang diminta. Ownership mencatat sumber tersebut, termasuk fixture tanda tangan T48.
- P1-R14-F2: fixed — T80 menguji mutasi yang melewati reload setelah 409 dan memeriksa permintaan reload atau jumlah batal yang tampil.
- P4-R14-F2: fixed — T77 mengisi snapshot approver pada WO dan menguji filter `loadApprovers` secara terpisah dari filter kotak tanda tangan.
- PS: partly fixed — Graf 92 tugas dan 143 dependensi bebas siklus dan tanpa dependensi antartrek paralel. Daftar berkas mutasi masih belum lengkap.

Findings:
- id: P3-R15-F1
  severity: medium
  rule: L009, N18
  path: docs/plans/2026-12-24-recommendation-approval.md:317
  evidence: N18 membuat salinan dari HEAD dan hanya menyalin tes serta fixture yang belum dikomit. T40 menambahkan pengecualian BR26 dan meminta mutasi yang menghapus pengecualian itu dalam Verification yang sama. HEAD saat itu belum memuat pengecualian, sehingga tes dapat gagal di salinan tanpa mutasi.
  fix: Salin juga perubahan kode tugas yang sedang diverifikasi. Buktikan skenario lulus di salinan sebelum mutasi, lalu gagal pada assertion yang dituju setelah mutasi.

- id: P3-R15-F2
  severity: low
  rule: N14, L228, PQ1
  path: docs/plans/2026-12-24-recommendation-approval.md:329
  evidence: N18 menunjuk folder untuk T74, T76, dan T78. N18 juga mengaitkan replay approve dengan T36, sementara T36 menempatkan pemeriksaan key di T37. `Files` T79 belum mencantumkan `po.service.ts`, meski N18 menamainya sebagai sasaran mutasi cancel.
  fix: Cantumkan berkas dan fungsi yang dimutasi untuk setiap skenario. Rujuk tugas pemilik replay yang benar dan catat sasaran sebagai sumber baca di `Files` serta Ownership.

Coverage: Seluruh plan, delta, dan disposisi putaran 14. Pemeriksaan mendalam mencakup T35–T46 dan T92, seam basis, bukti AC/AB/BR, integrasi terkait, kepemilikan fungsi, urutan merge, grup peluncuran, slot tes, checkpoint keamanan, CODE review, ledger, hand-off, rehearsal migrasi, dan QA.

Limitations: Review statis memakai checkout dan delta yang diberikan. SHA `a807b0b0c9` dan ketersediaan dump produksi belum diverifikasi secara independen. Git, tes, gate, mutasi, dan rehearsal tidak dijalankan. Tidak ada berkas yang diubah.
## Slice P4

Verdict: REVISE  
Summary: **[Certain]** T47 memperbaiki urutan validasi approve tunggal Kandidat WO, tetapi jalur Forecast RM masih bisa mengembalikan status closure untuk WO dari periode lain. Prosedur mutasi sebelum commit juga belum menyalin perubahan produksi yang perlu diuji oleh T48.

Round 14 findings now in this slice:

- P4-R14-F1: fixed — T47 memvalidasi ID WO, item URL, bulan, dan tahun sebelum memakai hasil closure guard Kandidat WO.
- P4-R14-F2: fixed — T48 dan T77 mengisi snapshot pada WO `APPROVED` dan meminta mutasi terpisah untuk koleksi `approvers` dan kedua kotak tanda tangan.
- P4-R14-F3: fixed — Ownership mencatat `sign-off.shared.ts` untuk `be-legacy`, serta `rm-work-order.shared.ts` sebagai sumber baca dan sasaran mutasi scratch T77.
- P1-R14-F1: fixed — N18 menetapkan salinan scratch, pemilik kode, dan pencatatan RED serta GREEN untuk mutasi integrasi.
- P1-R14-F2: fixed — T80 memutasi cabang reload setelah 409 dan memeriksa permintaan reload atau kuantitas batal yang tampil.
- P1-R14-F3: fixed — T80 memeriksa enum `category` pada URL sebelum navigasi dan kategori yang dibuka router.
- P1-R14-F4: fixed — T77 mencantumkan sumber writer dan fixture tanda tangan. T90 mencantumkan `discontinue-search.test.ts` sebagai sumber baca.
- P3-R14-F3: fixed — N18 menyalin tes dan fixture integrasi sebelum RED serta menetapkan pemilik `be-approve` untuk mutasi `findMergeDrafts`.
- P3-R14-F4: fixed — Files T77 dan Ownership integrasi mencatat `rm-work-order.shared.ts`. Files T37 mencatat `rate.limit.ts`.
- PS: partly fixed — Graf memiliki 92 tugas dan 143 dependensi, bebas siklus dan tanpa dependensi antartrek paralel. Beberapa entri Files dan Ownership masih kurang.

Findings:

- id: P4-R15-F1  
  severity: medium  
  rule: S05, BR27  
  path: docs/plans/2026-12-24-recommendation-approval.md:156  
  evidence: T47 memerintahkan kedua jalur approve tunggal menjalankan closure guard sebelum `approveWorkOrderWithClient`. Validasi periode baru hanya ditetapkan untuk Kandidat WO. Pada jalur Forecast RM, `rm-forecast.service.ts:449–458` mencocokkan ID, item, dan sumber General. Kecocokan bulan dan tahun baru diperiksa di `rm-work-order.shared.ts:140–148`. Jika request Februari membawa ID WO Januari dari item yang sama, guard bisa mengembalikan 409 yang mengungkap status unit Januari sebelum writer mencapai 404.  
  fix: Pada jalur Forecast RM, cocokkan ID, item, sumber General, bulan, dan tahun dalam transaksi sebelum memakai hasil closure guard. Uji bahwa ID dari periode lain dan ID yang tidak ada sama-sama menghasilkan 404 tanpa perubahan.

- id: P4-R15-F2  
  severity: medium  
  rule: L009, N18  
  path: docs/plans/2026-12-24-recommendation-approval.md:317  
  evidence: Prosedur sebelum commit membuat salinan dari `HEAD` dan hanya menyalin tes serta fixture. Filter produksi yang baru ditulis T48 masih berada di working tree. Salinan itu dapat gagal karena filter belum ada, sebelum mutasi yang seharusnya membuktikan masing-masing filter. Opsi memakai commit tugas baru tersedia setelah tahap Verification yang dijadwalkan sebelum commit.  
  fix: Untuk mutasi sebelum commit, salin perubahan produksi yang sudah lulus tes bersama tes dan fixture. Pastikan salinan lulus sebelum mutasi, lalu jalankan setiap mutasi secara terpisah.

- id: P4-R15-F3  
  severity: low  
  rule: N14, L228  
  path: docs/plans/2026-12-24-recommendation-approval.md:189  
  evidence: Verification T80 dan N18 merujuk `use.po.ts`, `po-capability-guard.tsx`, serta komponen tautan T53. Files T80 hanya mencantumkan `cancel-dialog.tsx` dari ketiga sumber produksi tersebut. Ownership integrasi mencatat hook dan guard, tetapi belum mencatat komponen tautan.  
  fix: Cantumkan ketiga sumber di Files T80. Tambahkan komponen tautan T53 ke Ownership integrasi sebagai sumber baca dan sasaran mutasi scratch.

Coverage: Seluruh rencana, delta, dan empat irisan putaran 14 beserta disposisinya. Pemeriksaan mendalam mencakup T47–T67, T91, keluaran `fe-basis`, bagian dokumen modul terkait, dan bukti integrasi T76–T80. Saya memeriksa cakupan AC/AB/BR, kepemilikan fungsi, urutan merge, grup peluncuran, slot tes, checkpoint keamanan, CODE review, ledger, hand-off, migrasi dua fase, rehearsal, dan QA.

Limitations: Pemeriksaan statis memakai checkout dan delta yang disediakan. SHA `a807b0b0c9` dan ketersediaan dump produksi belum diverifikasi secara independen. Git, tes, gate, mutasi, dan rehearsal tidak dijalankan. Tidak ada file yang diubah.
## Dispositions (orchestrator, 2026-12-24)

Rule: every finding is ACCEPTED, the low findings included. Duplicates share one fix.
Directions labels: PR1–PR4

Directions:
- PR1 Scratch copy content (P1-R15-F2, P3-R15-F1, P4-R15-F2): the scratch copy holds the whole working tree of the task
  (its new production code and its new tests), not HEAD plus tests. Take it after GREEN in the task worktree (for example
  `git stash create` or a file copy of the changed paths onto a detached HEAD), apply the one mutation there, run the test,
  record RED, and discard the copy. For a task that mutates its own new code, the plain revert in its own worktree also
  works; say which way per task.
- PR2 One mutation per rule (P1-R15-F1): T76 and T78 name one mutation per claimed rule or race (AC22, AC36, AC49 totals;
  AB12 submit replay), each with its target file, or reword the Verification to the rules the mutations really prove.
- PR3 Fixtures (P1-R15-F3, P2-R15-F2): the T48 and T77 approvers fixture uses two different `approved_by` accounts
  (sign-off.shared.ts:71 groups by it); the AC55b race in T30 removes A from the item suppliers (or uses a supplier that the
  item save does not lock `FOR SHARE`) so the lock order of flow.md:221-235 allows the interleave.
- PR4 Writer and period checks (P2-R15-F1, P4-R15-F1, and the low findings): T24 adds Discontinue Hapus against a fully
  cancelled allocation → 409 (ui.md:144, material.service.ts:238-248); the Forecast RM single approve checks the WO month and
  year before the closure guard result, with a test for a WO of another period, like the Kandidat WO path.
- PS Rerun the sweep with every check of round 3.
