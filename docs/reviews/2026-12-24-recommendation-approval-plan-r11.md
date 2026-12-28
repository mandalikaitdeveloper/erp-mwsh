# PLAN review r11 — Recommendation approval

- Reviewed commit: 69621c0bd1 (delta c0a4929b42..69621c0bd1)
- Reviewer: Codex CLI 0.179.0, model gpt-6.2-sol, effort high, `codex exec -s read-only`, 4 parallel slices
  (P1 contract, basis, fork, merges, integration, QA; P2 be-core; P3 be-approve and be-cancel; P4 be-legacy and FE)
- Codex account: `CODEX_HOME=~/.codex` (the terminal account, promax plan), as the user chose (L658)
- Author: Claude Code (claude-opus-5-5), Orca worker ctx_abf03df84cad (dispatch ctx_4b633f175950)
- Verdict: REVISE (P1, P2, P3, P4); 0 high, 10 medium, 5 low
- Round: 11; the user lifted the cap at r5 ("fixed review hingga approve")
- Review checkout: detached scratch checkout at 69621c0bd1; `git status --short` empty before and after

## Slice P1

Verdict: REVISE
Summary: **[Certain]** Graf 91 task asiklik dan tidak memiliki dependensi langsung antartrek paralel. Fixture T79 sudah mencakup ketiga kasus pecahan, tetapi T80 masih perlu membuktikan pengisian otomatis bucket. Bukti perhitungan BR29 juga belum memiliki golden fixture yang diwajibkan T13.

Round 10 findings now in this slice:
- P1-R10-F1, P2-R10-F1, P3-R10-F1: fixed — T75 memisahkan baris alokasi yang masih terbuka dari baris manual pada PO yang sama, dengan hasil dan observasi lock untuk masing-masing kasus.
- P1-R10-F2: fixed — T90 memasukkan komentar `enums.ts:414` sebagai hasil audit yang diharapkan dan mencatat sumber audit sebagai baca-saja.
- P1-R10-F3, P4-R10-F3: partly fixed — T79–T80 mencakup ketiga kasus pecahan dan body bersama. Langkah pengisian otomatis dan mutasi kasus `1/300` masih perlu diperjelas.
- P3-R10-F2: fixed — T79 membandingkan GET asli dengan fixture sebelum dan sesudah setiap pembatalan.
- P1-R10-F4, P4-R10-F1: fixed — Nama `use.prodev-priority-request.test.tsx` cocok dengan glob `test:logic`, dan T52 meminta bukti RED dan GREEN per skenario.
- P2-R10-F2: fixed — T26 memisahkan perpindahan biasa dari tujuan `CONFIRMED_EMPTY`. T28 membaca riwayat kedua import asli dalam trek yang sama.
- P2-R10-F3, P2-R10-F4: fixed — T26 menguji dua urutan race supplier–General save. T32 memeriksa kolom persetujuan dan alokasi segera setelah revise.
- P2-R10-F5, P3-R10-F3, P4-R10-F4: fixed — Sumber baca yang disebut ronde 10 tercantum pada task dan Ownership terkait.
- P4-R10-F2: fixed — T91 mencakup empat aksi Discontinue dan menguji refetch PO dengan serta tanpa izin baca.
- PS: partly fixed — Graf dan pemetaan ID lolos pemeriksaan statis. Beberapa sumber baca yang dirujuk masih belum konsisten dengan N14.

Findings:
- id: P1-R11-F1
  severity: medium
  rule: AC23i, AC23l, G2, L009
  path: docs/plans/2026-12-24-recommendation-approval.md:180
  evidence: T80 meminta pengisian kuantitas dan pemeriksaan body. Pengisian langsung dapat melewati `distributeAllocationFirst`. Pada kode sekarang, aksi “Batalkan sisa” memanggil helper itu dengan `item.open_qty`, lalu helper membatasi alokasi dengan `Math.min` (`cancel-dialog.tsx:59–69,142–159`). Pada kasus `1/300`, hasil konversi 3 dengan sisa baris 2 tetap menghasilkan body 2. Mutasi yang disebut T80 tidak menghasilkan body 3.
  fix: Jalankan aksi pengisian otomatis melalui kontrol dialog dan periksa nilai bucket serta body hasil submit. Untuk kasus `1/300`, uji kapasitas atau batas input yang dirender dengan mutasi tersendiri. Pertahankan fixture asli untuk pengujian route T79.
- id: P1-R11-F2
  severity: medium
  rule: T13, ADR 0019
  path: docs/plans/2026-12-24-recommendation-approval.md:179
  evidence: T79 menetapkan contoh perhitungan BR29 untuk nilai uang dan kuantitas PO, termasuk pembulatan bertahap dan nilai yang disimpan. Fixture yang direncanakan hanya memuat body dan respons GET di folder tes integrasi. `docs/conventions/testing-policy.md:76–83` mewajibkan golden fixture untuk perhitungan kritis dengan contoh yang disetujui bisnis. ADR 0019 menetapkan lokasi, runner, dan metadata persetujuannya.
  fix: Tambahkan golden fixture untuk perhitungan pembatalan BR29 dan tetapkan pemilik runner serta verifikasinya. Gunakan nilai bisnis yang sudah disetujui sebagai ekspektasi. Pertahankan fixture body dan GET untuk bukti integrasi T79–T80.
- id: P1-R11-F3
  severity: low
  rule: N14, PS
  path: docs/plans/2026-12-24-recommendation-approval.md:175
  evidence: Verifikasi T75 merujuk pemeriksaan outstanding di `po.service.ts` dan memakai helper produksi di `purchase-order.shared.ts`. Keduanya belum tercantum sebagai sumber baca di Files T75 atau Ownership integrasi. `apps/web/vitest.logic.config.ts` sudah tercantum sebagai sumber baca di T52, tetapi belum di Ownership `fe-recommendation`.
  fix: Tambahkan sumber baca tersebut pada entri Files dan Ownership yang terkait. Pertahankan hak tulis pada pemilik fungsi masing-masing.

Coverage: Seluruh plan, delta yang diberikan, empat slice ronde 10 beserta disposisinya, dan bagian dokumen modul yang dirujuk P1. Pemeriksaan mendalam mencakup T1–T23, T68–T90, matriks AC/AB/BR, kepemilikan, urutan merge, grup peluncuran, slot tes, checkpoint keamanan, CODE review, ledger, migrasi dua fase, rehearsal, records, dan QA.

Limitations: Review statis memakai checkout dan delta yang diberikan. SHA tidak diverifikasi secara independen. Git, tes, gate, mutasi, dan rehearsal tidak dijalankan. Tidak ada file yang diubah.
## Slice P2

Verdict: REVISE  
Summary: **[Certain]** Graf 91 tugas dan 141 dependensi bebas siklus dan tidak memiliki dependensi langsung antartrek paralel. Bukti yang masih terbuka mencakup alokasi setelah revise, mutasi urutan lock revise–cancel, dan penolakan import saat unit tujuan terkunci.

Round 10 findings now in this slice:

- P2-R10-F1, P1-R10-F1, P3-R10-F1: fixed — T75 memisahkan cancel pada baris yang terhubung (`open_qty` 10 → 6, revise 409) dari cancel pada baris manual saat baris yang terhubung sudah tertutup.
- P2-R10-F2: fixed — T26 memisahkan fixture menurut stage. T28 membaca riwayat asal dan tujuan setelah kedua import sungguhan serta memeriksa efek WO positif dan WO nol.
- P2-R10-F3: fixed — T26 menjalankan writer supplier dan General save untuk WO Maret dalam dua urutan lock. Matriks AB15 menunjuk ke T26.
- P2-R10-F4: partly fixed — T32 memeriksa empat kolom persetujuan dan dua kuantitas alokasi segera setelah revise. Bukti belum mencakup seluruh alokasi.
- P2-R10-F5: fixed — Files T32 dan Ownership be-core mencantumkan kedua sumber audit sebagai baca-saja.
- PS: partly fixed — Graf dan urutan merge konsisten. Referensi sumber baru di Verification T26 dan T75 belum lengkap di Files dan Ownership.

Findings:

- id: P2-R11-F1  
  severity: medium  
  rule: BR16, BR29, L471  
  path: docs/plans/2026-12-24-recommendation-approval.md:132  
  evidence: T32 hanya membandingkan `allocated_qty` dan `cancelled_qty` setelah revise. Regresi yang mengosongkan `cancelled_line_qty` masih lulus, padahal kolom itu menentukan kapasitas pembatalan di `data.md:91` dan `data.md:100`. T32 juga melewatkan `exchange_rate_history_id`, yang dikosongkan oleh transisi WO ke DRAFT di `rm-forecast.service.ts:301`.  
  fix: Isi fixture dengan snapshot kurs dan total pembatalan nonnol. Segera setelah revise, periksa snapshot kurs kosong dan baris alokasi yang sama tetap utuh.

- id: P2-R11-F2  
  severity: medium  
  rule: D14, T07, N18  
  path: docs/plans/2026-12-24-recommendation-approval.md:175  
  evidence: Mutasi kasus B mengembalikan helper satu statement dengan asumsi PO terkunci lebih dahulu. T32 menyatakan urutan helper itu harus diaudit dan dapat ditemukan supplier-first. Jika hasil audit supplier-first, mutasi tersebut dapat tetap lulus di langkah `NOWAIT`.  
  fix: Buat mutasi mengambil PO lock secara eksplisit sebelum supplier lock. Pastikan cancel sedang menunggu supplier sebelum koneksi ketiga mencoba `FOR UPDATE NOWAIT`.

- id: P2-R11-F3  
  severity: medium  
  rule: AC40e, BR3, L471  
  path: docs/plans/2026-12-24-recommendation-approval.md:126  
  evidence: T26 menguji kedua import saat WO keluar dari unit terkunci. AC40e juga mewajibkan penolakan saat unit tujuan terkunci. Import yang hanya memeriksa stage asal masih bisa lulus kasus penolakan T26 dan tes riwayat sukses T28.  
  fix: Untuk masing-masing import, gunakan asal DRAFT dan tujuan WAITING_APPROVAL atau APPROVED. Periksa 409 `RECOMMENDATION_LOCKED`, rollback perubahan, dan ketiadaan event perpindahan.

- id: P2-R11-F4  
  severity: low  
  rule: N14, L228  
  path: docs/plans/2026-12-24-recommendation-approval.md:175  
  evidence: Verification T75 merujuk `po.service.ts` dan helper Purchase milik T43. Keduanya belum tercantum sebagai sumber baca di Files T75 atau Ownership integrasi. Verification T26 juga merujuk `rm-forecast.service.ts:272–273`, yang sudah ada di Ownership be-core tetapi belum ada di Files T26.  
  fix: Cantumkan ketiga referensi sebagai baca-saja pada sel Files terkait. Tambahkan dua sumber Purchase ke Ownership integrasi.

Coverage: Struktur seluruh plan, delta, keempat irisan ronde 10 dan disposisinya, serta pemeriksaan mendalam T24–T34 dan bukti integrasi terkait. Saya memeriksa pemetaan AC/AB/BR, urutan lock, idempotensi, N+1, kepemilikan fungsi, urutan merge, grup peluncuran, checkpoint keamanan, Codex CODE review, ledger, hand-off, slot tes, migrasi dua fase, rehearsal, dan QA.

Limitations: Pemeriksaan statis memakai checkout dan delta yang diberikan. SHA dan identitas posisi belum diverifikasi secara independen. Git, tes, gate, dan rehearsal tidak dijalankan.
## Slice P3

Verdict: REVISE
Summary: **[Certain]** T75 dan T79–T80 menutup temuan ronde 10 tentang fixture race dan pembatalan. Verifikasi preview masih dapat lulus saat token `submit` saja diterima, dan tes rate limit dapat lulus dengan kode respons yang berbeda dari kontrak.

Round 10 findings now in this slice:

- P1-R10-F1: fixed — T75 kasus B memakai satu PO dengan baris alokasi tertutup dan baris manual yang masih bisa dibatalkan.
- P2-R10-F1: fixed — T75 kasus A membuktikan revise membaca `open_qty` 6 setelah cancel commit, lalu menjawab 409.
- P3-R10-F1: fixed — Kedua kasus T75 menetapkan kuantitas, urutan tunggu, dan hasil transaksi. Kasus B juga memeriksa PO lock dengan `NOWAIT`.
- P1-R10-F3: fixed — Fixture T79–T80 mencakup ketiga rasio pecahan dalam AC23l.
- P3-R10-F2: fixed — T79 membandingkan GET asli dengan fixture sebelum dan sesudah setiap pembatalan.
- P4-R10-F3: fixed — T80 memeriksa bucket dan body untuk sisa 2 unit dan 0,01 ROLL. T79 mengirim body yang sama ke route asli.
- P3-R10-F3: fixed — Keempat sumber baca yang disebut kini tercantum di Files dan Ownership.
- PS: partly fixed — Graf dan urutan merge lolos pemeriksaan statis. Entri sumber baca T35, T37, dan T75 masih perlu dilengkapi.

Findings:

- id: P3-R11-F1  
  severity: medium  
  rule: H06, S10  
  path: docs/plans/2026-12-24-recommendation-approval.md:135  
  evidence: T35 dan T37 memeriksa status 429 saja. `api.md:278` menetapkan `TOO_MANY_REQUESTS`, sedangkan limiter yang dirujuk mengirim `RATE_LIMIT_EXCEEDED` pada `apps/api/src/middleware/rate.limit.ts:163`. `error.handler.ts:32` meneruskan kode tersebut.  
  fix: Tetapkan cara kedua route menghasilkan kode yang disetujui. Periksa status 429 dan `code: TOO_MANY_REQUESTS` saat preview maupun approve menghabiskan kuota bersama.

- id: P3-R11-F2  
  severity: medium  
  rule: S01, T02  
  path: docs/plans/2026-12-24-recommendation-approval.md:135  
  evidence: T35 menyebut tes 403 tanpa menetapkan token. `api.md:297` mewajibkan kasus token yang hanya punya `forecast:rm:submit`. Tes dengan token tanpa izin apa pun bisa lulus meski preview menerima token `submit` saja.  
  fix: Uji preview dengan body valid dan token yang hanya punya `forecast:rm:submit`, lalu periksa 403. Uji juga body yang sama dengan token `forecast:rm:approve`.

- id: P3-R11-F3  
  severity: low  
  rule: N14, PS  
  path: docs/plans/2026-12-24-recommendation-approval.md:403  
  evidence: T35 dan T37 mencantumkan `apps/api/src/test/middleware/rate.limit.test.ts` sebagai sumber baca. Ownership `be-approve` belum mencantumkannya. T75 juga merujuk `po.service.ts:1645–1658`, tetapi sumber itu belum ada di Files T75 atau Ownership integrasi.  
  fix: Tambahkan kedua sumber sebagai baca-saja pada baris yang merujuknya.

- id: P3-R11-F4  
  severity: low  
  rule: PL1, PL2  
  path: docs/plans/2026-12-24-recommendation-approval.md:179  
  evidence: T79 menyatakan parsing akan menggagalkan field di luar kontrak. Objek `allocations[]` di `packages/shared/src/purchase/po/po.schema.ts:412–421` memakai `z.object()` yang membuang field tak dikenal. Perbandingan setelah parsing dapat melewatkan `cancelled_line_qty` yang bocor ke respons.  
  fix: Bandingkan JSON GET mentah dengan fixture sebelum parsing. Periksa langsung bahwa setiap entri alokasi dalam JSON mentah tidak memuat `cancelled_line_qty`.

Coverage: Seluruh plan, delta, semua slice ronde 10, dan disposisi terkait diperiksa. Pemeriksaan mendalam mencakup T35–T46, seam basis, matriks AC/AB/BR, bukti integrasi terkait, migrasi dua fase, rehearsal, dan QA. Graf 91 tugas dan 141 dependensi asiklik. Tidak ada dependensi antartrek paralel. Kedua trek memiliki checkpoint keamanan, Codex CODE review, ledger, hand-off, dan slot tes. Setiap peluncuran memuat paling banyak satu tugas backend besar.

Limitations: Review statis memakai checkout dan delta yang diberikan. SHA dan posisi sesi tidak diverifikasi karena pemeriksaannya memanggil Git. Tidak ada file yang diubah. Git, tes, gate, dan rehearsal tidak dijalankan.
## Slice P4

Verdict: REVISE  
Summary: **[Certain]** Graf 91 tugas dan 141 dependensi asiklik, tanpa dependensi antartrek paralel. Bukti T91 belum membedakan izin baca per kategori atau membuktikan pesan sign-off yang tampil. T80 sudah mencakup ketiga kasus pecahan, tetapi belum menetapkan interaksi yang menjalankan pengisian alokasi otomatis.

Round 10 findings now in this slice:
- P1-R10-F3, P4-R10-F3: partly fixed — T79 dan T80 memakai fixture bersama untuk ketiga kasus AC23l. T80 belum menentukan cara memicu pengisian otomatis pada dialog.
- P1-R10-F4, P4-R10-F1: fixed — T52 memakai `use.prodev-priority-request.test.tsx` dan meminta output RED serta GREEN untuk empat skenario URL.
- P3-R10-F2: fixed — T79 membandingkan GET asli dengan fixture sebelum dan sesudah setiap pembatalan.
- P4-R10-F2: partly fixed — T91 mencakup Discontinue, query sign-off, dan refetch PO. Verifikasi belum membedakan kategori yang diizinkan dari kategori lain atau merender pesan sign-off.
- P4-R10-F4: fixed — Ownership `fe-recommendation` mencantumkan `candidates.queries.ts` sebagai baca-saja.
- PS: partly fixed — Graf dan urutan merge konsisten. Sumber baca konfigurasi Vitest yang baru dirujuk T52 belum tercantum di Ownership.

Findings:
- id: P4-R11-F1
  severity: medium
  rule: BR27, R37, FD05
  path: docs/plans/2026-12-24-recommendation-approval.md:191
  evidence: T91 menguji satu daftar PO untuk token dengan izin `LOCAL` dan satu token tanpa izin PO. Pemeriksaan `hasAnyPoRead` yang menyegarkan seluruh `purchasePoKeys.all` akan lulus kedua kasus, meski ikut menyegarkan query `IMPORT` untuk token `LOCAL`. `po.queries.ts:14–24` menempatkan daftar lintas kategori dan detail berdasarkan slug di bawah root yang sama.
  fix: Uji query `LOCAL` dan `IMPORT` dalam cache yang sama dengan token yang hanya memiliki izin `LOCAL`. Periksa bahwa query `LOCAL` dimuat ulang dan `IMPORT` tidak mengirim permintaan. Pertahankan kasus token tanpa izin PO.

- id: P4-R11-F2
  severity: medium
  rule: L217, R37, PL4
  path: docs/plans/2026-12-24-recommendation-approval.md:191
  evidence: Tes UI T91 hanya menjalankan persetujuan WO dari panel RM. Tes sign dan revoke berhenti di hook dan pemetaan pesan. Pesan sign-off melewati jalur render tersendiri melalui `errorAtom` dan `ErrorToastProvider` di `apps/web/src/components/providers/error.tsx:7–35`, sehingga tes hook dapat lulus saat pesan tidak tampil.
  fix: Tambahkan tes UI untuk aksi sign dan revoke melalui panel yang memakai hook bersama, termasuk caller Discontinue. Periksa pesan penutupan yang tampil setelah 409 dan pastikan hanya satu permintaan mutasi dikirim.

- id: P4-R11-F3
  severity: medium
  rule: AC23i, AC23l, G2, N18
  path: docs/plans/2026-12-24-recommendation-approval.md:180
  evidence: T80 meminta pengisian kuantitas dan pemeriksaan body. Input manual tidak menjalankan `distributeAllocationFirst`. Fungsi itu dipanggil lewat checkbox “Batalkan sisa” di `cancel-dialog.tsx:142–160` dan `:233–238`. Pada kasus rasio `1/300`, distributor membatasi alokasi dengan `Math.min` di `:59–69`. Dengan target 2 unit, kapasitas yang keliru sebesar 3 masih dapat menghasilkan body berisi 2.
  fix: Gunakan “Batalkan sisa” pada AC23i dan langkah terakhir setiap kasus pecahan. Periksa kapasitas yang dirender serta pembagian alokasi dan manual sebelum submit. Pada kasus `1/300`, arahkan mutation check ke kapasitas yang tampil.

- id: P4-R11-F4
  severity: low
  rule: N14, L228
  path: docs/plans/2026-12-24-recommendation-approval.md:406
  evidence: Files T52 mencantumkan `apps/web/vitest.logic.config.ts` sebagai sumber baca untuk pemilihan suite. Ownership `fe-recommendation` belum mencantumkan file tersebut.
  fix: Tambahkan `apps/web/vitest.logic.config.ts` sebagai baca-saja pada Ownership `fe-recommendation`.

Coverage: Seluruh plan dan disposisi putaran 10, dengan pemeriksaan mendalam T47–T67, T91, keluaran fe-basis, dan bukti integrasi yang terkait. Pemeriksaan mencakup pemetaan AC/AB/BR, caller legacy, kepemilikan fungsi, urutan merge, grup peluncuran, slot tes, checkpoint keamanan, Codex CODE review, ledger, hand-off, migrasi dua fase, backfill, rehearsal, dan QA.

Limitations: Review statis memakai checkout dan delta yang diberikan. Identitas SHA tidak diverifikasi lewat Git. Tidak ada file yang diubah. Git, tes, gate, dan rehearsal tidak dijalankan.
## Dispositions (orchestrator, 2026-12-24)

Rule: every finding is ACCEPTED, the low findings included. Duplicates share one fix.

Directions:
- PN1 Golden fixture for BR29 (P1-R11-F2): the BR29 examples of README:235 are a critical calculation with approved
  examples (D9, user decision). be-cancel adds a golden fixture set by T13 and ADR 0019 with the values computed by hand
  from BR29. The start bundle asks the user to approve each value; the plan records the approver, the date, and the reason
  as PENDING until then. The PR needs the `golden-fixture-approved` label; `bun run check:golden` joins the be-cancel
  Verification. The integration fixture of T79–T80 stays for the dialog-to-route proof.
- PN2 Cancel dialog path (P1-R11-F1, P4-R11-F3): T80 drives both inputs: manual quantity, and the "Batalkan sisa" checkbox
  that calls `distributeAllocationFirst` (cancel-dialog.tsx:59-69, :142-160, :233-238); the 1/300 case asserts the
  distributor bound.
- PN3 Codes and tokens (P3-R11-F1, P3-R11-F2): api.md uses the code that the shared limiter really sends
  (`RATE_LIMIT_EXCEEDED`, rate.limit.ts:163), so no new code; T35 and T37 assert it. The T35 403 case uses the token with
  only `forecast:rm:submit` (api.md:297).
- PN4 Proof detail (P2-R11-F1, P2-R11-F2, P2-R11-F3, P4-R11-F1, P4-R11-F2, and the low findings): T32 also keeps
  `cancelled_line_qty` and clears `exchange_rate_history_id`; the case B mutation in T75 matches the order that the T32 audit
  finds (write the mutation for both possible audit results); T26 refuses a move into a locked target unit; T91 asserts
  that a LOCAL token refreshes only the LOCAL PO queries, not IMPORT; the sign and revoke cases render the message through
  `errorAtom` and `ErrorToastProvider`.
- PS Rerun the sweep with every check of round 3.
