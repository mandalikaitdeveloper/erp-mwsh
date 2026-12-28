# PLAN review r23 — Recommendation approval

- Reviewed commit: fc8f7c58dd (delta 7ec06568e8..fc8f7c58dd)
- Reviewer: Codex CLI 0.179.0, model gpt-6.2-sol, effort high, `codex exec -s read-only`, 4 parallel slices
  (P1 contract, basis, fork, merges, integration, QA; P2 be-core; P3 be-approve and be-cancel; P4 be-legacy and FE)
- Codex account: `CODEX_HOME=~/.codex` (the terminal account, promax plan), as the user chose (L658)
- Author: Claude Code (claude-opus-5-5), Orca worker ctx_abf03df84cad (dispatch ctx_1a6beba0dd8f)
- Verdict: REVISE (P1, P2, P3, P4); 1 high, 8 medium, 1 low
- Round: 23; the user lifted the cap at r5 and chose to continue at r13 ("Keep going until APPROVED")
- Review checkout: detached scratch checkout at fc8f7c58dd; `git status --short` empty before and after

## Slice P1

Verdict: REVISE  
Summary: **[Certain]** T11 sudah membatasi filter Trash ke alur Recommendation. Fixture regresi Discontinue masih mengharapkan tanda tangan approver berhasil saat satu WO berstatus `DRAFT`, sehingga verifikasi gagal meski filter benar.

Round 22 findings now in this slice:

- P1-R22-F1: partly fixed — T11 mempertahankan fingerprint dan tahap legacy, tetapi fixture belum memenuhi syarat tanda tangan approver.
- P1-R22-F2: fixed — Ledger baris 644 mencatat dua ID temuan low dan menjelaskan selisih dengan header review.
- P2-R22-F1: fixed — T11 membatasi filter berdasarkan `flow` dan membandingkan fingerprint serta tahap legacy Prodev dan Discontinue dengan hasil sebelum perubahan.
- P4-R22-F1: fixed — T11 mempertahankan hasil baca legacy, dan T47 menguji bahwa `approve-bulk` berhasil untuk WO aktif pada unit Discontinue yang sama-sama memuat WO item di Trash.
- PS: fixed — Graf 92 tugas dan 143 dependensi bebas siklus dan edge antartrek paralel. Empat dependensi bernomor lebih tinggi sesuai N14.

Findings:

- id: P1-R23-F1  
  severity: medium  
  rule: BR20, BR27, L268  
  path: docs/plans/2026-12-24-recommendation-approval.md:128  
  evidence: T11 menetapkan WO item aktif berstatus `DRAFT` dan mengharapkan tanda tangan `APPROVER` berhasil. `apps/api/src/modules/application/forecast/internal/sign-off/sign-off.approver.shared.ts:68–70` mensyaratkan semua WO dalam konten unit berstatus `APPROVED`. Dengan fingerprint valid, fixture itu tetap menghasilkan 422 `RECOMMENDATION_NOT_ALL_APPROVED`. T47 menjalankan `approve-bulk` setelah fork.  
  fix: Gunakan fixture terpisah di T11 untuk tanda tangan approver. Simpan MAKER yang valid, pertahankan WO item di Trash dalam konten legacy, dan siapkan semua WO sebagai `APPROVED`. Sisakan alokasi terbuka agar unit belum selesai. Pertahankan fixture dengan WO `DRAFT` untuk regresi `approve-bulk` di T47.

Coverage: Seluruh plan dan delta, dengan pemeriksaan mendalam T1–T23, T68–T89, dan T90. Pemeriksaan mencakup kontrak, migrasi dua fase, ownership fungsi, fork, urutan merge, bukti AC/AB/BR, mutasi integrasi, slot tes, batas peluncuran, checkpoint keamanan, CODE review, ledger, rehearsal, dan QA. `flow.md:188–193` dan T25 mendukung skenario item save tanpa unit lock saat planning group tetap. T78 menguji replay pada check 4, dan T12 menguji rollback serta pembacaan ulang setelah P2002 untuk permintaan tanpa unit bersama.

Limitations: Review statis baca-saja. SHA mengikuti input review. Git, tes, gate, mutasi, dan rehearsal tidak dijalankan. Ketersediaan dump produksi belum diverifikasi.
## Slice P2

Verdict: REVISE
Summary: **[Certain]** Rencana sudah melindungi Prodev discard dan Discontinue save saat item masuk Trash. T29 masih perlu membuktikan bahwa PATCH Priority juga menolak WO tersebut, dan T11 perlu memisahkan fixture untuk dua tahap approval legacy.

Round 22 findings now in this slice:
- P2-R22-F1: partly fixed — T11 mempertahankan fingerprint dan tahap legacy, tetapi fixture Discontinue masih memiliki WO DRAFT saat tes mengharapkan tanda tangan APPROVER berhasil.
- P2-R22-F2: partly fixed — T24 memeriksa Trash di bawah lock item dan T25 membuktikan restore setelah discard ditolak. Urutan itu memakai fixture konfirmasi, sedangkan endpoint `confirm-empty` diuji terpisah di T31.
- P2-R22-F3: fixed — T24 menguji target positif sebelum Trash commit, baik tanpa WO maupun dengan WO yang kuantitasnya akan berubah.
- PS: fixed — Graf berisi 92 tugas dan 143 dependensi, tanpa siklus atau edge antar-track paralel. Empat dependensi ke nomor yang lebih tinggi sesuai N14.

Findings:
- id: P2-R23-F1  
  severity: medium  
  rule: BR3, PY2, D14, L268  
  path: docs/plans/2026-12-24-recommendation-approval.md:146  
  evidence: BR3 melarang perubahan WO saat item berada di Trash. T29 menguji versi dan keanggotaan unit, tetapi AB7 hanya mengirim WO dari unit lain. PATCH dengan ID dan versi lama untuk WO Prodev yang masih tersimpan setelah Trash dapat lolos bila handler hanya memeriksa scope, proyeksi, dan periode.  
  fix: Wajibkan pemeriksaan `deleted_at` di bawah lock item sebelum perubahan Priority. Tambahkan tes PATCH setelah Trash commit yang membuktikan Priority, versi, dan riwayat WO tetap sama.
- id: P2-R23-F2  
  severity: medium  
  rule: PY1, BR20, BR27, L268  
  path: docs/plans/2026-12-24-recommendation-approval.md:128  
  evidence: Fixture Discontinue T11 menyisakan WO aktif berstatus DRAFT, lalu mengharapkan tanda tangan APPROVER berhasil. `sign-off.approver.shared.ts:68–70` menjawab 422 `RECOMMENDATION_NOT_ALL_APPROVED` selama satu WO dalam fingerprint masih DRAFT.  
  fix: Gunakan fixture T11 dengan semua WO berstatus APPROVED, MAKER valid, dan tanpa tanda tangan APPROVER. Pertahankan WO DRAFT dalam fixture terpisah untuk `approve-bulk` di T47.
- id: P2-R23-F3  
  severity: low  
  rule: PY2, AC40g, L268  
  path: docs/plans/2026-12-24-recommendation-approval.md:142  
  evidence: T25 memasang fixture `CONFIRMED_EMPTY` sebelum discard dan restore. T31 menjalankan `confirm-empty` setelah Trash, tetapi tesnya berhenti sebelum discard dan restore.  
  fix: Tambahkan urutan melalui endpoint nyata di T31. Buktikan discard versi lama menjawab 404, restore mengembalikan WO, dan konfirmasi berakhir dengan `EMPTY_ENDED`.

Coverage: T24–T34, matriks AC/AB/BR terkait, seam basis, ownership fungsi, urutan merge, bukti integrasi, grup peluncuran, slot tes, checkpoint keamanan, CODE review, ledger, hand-off, migrasi dua fase, rehearsal, dan QA. `flow.md:188–193` mendukung skenario T30 dan T74 tanpa unit lock saat planning group tetap. Replay dengan unit yang sama selesai di check 4. T12 tetap membuktikan rollback dan read-back P2002 untuk permintaan tanpa unit bersama.

Limitations: Review statis baca-saja. SHA mengikuti input review. Git, tes, gate, mutasi, dan rehearsal tidak dijalankan. `team:whoami` memanggil Git secara internal sehingga tidak dijalankan.
## Slice P3

Verdict: REVISE  
Summary: **[Certain]** Batas baru di T43 menutup celah yang ditemukan pada ronde 22. Namun, batas manual memblokir pembatalan lanjutan pada sebagian data lama dan membuat sisa yang valid pada PO dengan rasio pecahan tidak bisa dibatalkan.

Round 22 findings now in this slice:
- P3-R22-F1: partly fixed — T43 dan G9 menambahkan batas manual dan memeriksa bahwa PO tidak berubah, tetapi fixture rute tanpa rasio hanya bisa memakai baris RM lama.
- P3-R22-F2: fixed — T43 dan G10 menguji batas potong pada presisi penyimpanan. Amend dari 9 ke 6 unit menghasilkan 422 pada `ordered_qty` dan mempertahankan seluruh baris PO.
- PS: fixed — Graf berisi 92 tugas dan 143 dependensi. Tidak ada siklus atau edge antartrek paralel. Empat dependensi bernomor lebih tinggi sesuai N14.

Findings:
- id: P3-R23-F1  
  severity: high  
  rule: design, BR29, AC23i  
  path: docs/plans/2026-12-24-recommendation-approval.md:160  
  evidence: PO biasa dapat menyimpan 0,02 unit pada rasio 3/2 kg per unit dengan tiga alokasi WO masing-masing 0,01 kg dan bagian manual 0. Jumlahnya tepat 0,03 kg dan lolos pemeriksaan `po.service.ts:1046–1058`. BR29 membulatkan kapasitas setiap alokasi dari 0,00666… menjadi 0 unit. Pembatalan minimum 0,01 unit melampaui kapasitas setiap alokasi. Dialog menaruh seluruh sisa 0,02 unit ke bagian manual (`cancel-dialog.tsx:59–69,154–160`), lalu T43 menolaknya dengan 422. PO yang valid ini tidak memiliki distribusi pembatalan yang dapat diterima.  
  fix: Tetapkan penanganan sisa pecahan pada baris yang sudah tersimpan. Tambahkan kasus ini ke T43 serta bukti rute dan dialog di T79–T80. Pertahankan batas eksak per alokasi dan kapasitas manual.

- id: P3-R23-F2  
  severity: medium  
  rule: BR29, D11  
  path: docs/plans/2026-12-24-recommendation-approval.md:160  
  evidence: Pada baris item rasio 1/1 dengan 200 PCS teralokasi, tanpa penerimaan dan tanpa bagian manual, penulis lama bisa menyimpan pembatalan manual 50 PCS. `purchase-order.shared.ts:240–253` hanya memeriksa jumlah distribusi. Migrasi B dan C mempertahankan `cancelled_qty` baris sebesar 50 dan total pembatalan alokasi sebesar 0. Rumus T43 lalu menghasilkan kapasitas manual −50. Pembatalan 150 PCS yang seluruhnya dibebankan ke alokasi tetap ditolak karena `manual_cancel_qty: 0` melebihi −50. Pemeriksaan rehearsal T81 tidak mendeteksi kondisi ini.  
  fix: Tambahkan fixture data lama di T43 dan pemeriksaan kapasitas manual negatif di T81. Tetapkan penanganan sebelum deploy agar pembatalan murni alokasi tetap dapat diproses dan selisih lama tidak diam-diam dialihkan.

- id: P3-R23-F3  
  severity: medium  
  rule: T07, L268  
  path: docs/plans/2026-12-24-recommendation-approval.md:160  
  evidence: Fixture rute G9 menetapkan baris tanpa rasio. CHECK di `apps/api/prisma/migrations/20261214140000_po_qc_item_key/migration.sql:85` hanya mengizinkannya pada baris RM lama. Jika penulis lama menerima pembatalan, transaksi sudah commit sebelum `resolveDetail` dipanggil (`po.service.ts:1789–1791`). Pembacaan itu menolak baris RM lama dengan 404 (`po.service.ts:186–187`). Tes ini dapat gagal karena jalur respons legacy dan belum membuktikan regresi pada PO item yang aktif.  
  fix: Gunakan baris item dengan rasio 1/1 di tes rute. Buktikan mutasi tanpa guard menerima pembatalan pada fixture yang sama. Pertahankan faktor 1 tanpa rasio pada tes helper.

Coverage: Seluruh plan dan delta, seluruh slice dan disposisi ronde 22, serta pemeriksaan mendalam T35–T46 dan T92. Saya memeriksa matriks AC/AB/BR, seam basis, ownership fungsi, urutan merge, bukti lintas trek, grup peluncuran, checkpoint keamanan, CODE review, ledger, hand-off, slot tes, migrasi, rehearsal, dan QA. `flow.md:188–193` mendukung asumsi T30/T74 bahwa item save dengan planning group tetap tidak mengambil unit lock. Replay dengan unit yang sama selesai di check 4, dan T12 mempertahankan pembacaan ulang setelah `P2002`.

Limitations: Review statis baca-saja. SHA mengikuti input review. Tidak ada file yang diubah. Git, tes, gate, mutasi, dan rehearsal tidak dijalankan. Keberadaan data produksi yang cocok dengan skenario F2 belum diverifikasi.
## Slice P4

Verdict: REVISE  
Summary: **[Certain]** T11 sudah membatasi filter Trash ke alur baru. Bukti sign-off legacy di T11 masih memakai WO berstatus DRAFT, dan T47 belum membuktikan urutan pemeriksaan penutupan pada bulk approve.

Round 22 findings now in this slice:
- P1-R22-F1: partly fixed — T11 mempertahankan fingerprint dan tahap legacy, tetapi fixture Discontinue masih memiliki WO DRAFT saat sign-off APPROVER diharapkan berhasil.
- P2-R22-F1: fixed — T11 membatasi filter Trash ke alur baru dan membandingkan fingerprint serta tahap Prodev dan Discontinue legacy dengan baseline.
- P4-R22-F1: partly fixed — T47 menambahkan kasus `approve-bulk` untuk WO aktif, tetapi mengharapkannya gagal sebelum perubahan T47 meski perbaikannya sudah masuk di T11.
- PS: fixed — Graf berisi 92 tugas dan 143 dependensi. Tidak ada siklus atau dependensi antartrek paralel. Empat dependensi ke nomor lebih tinggi sesuai N14.

Findings:
- id: P4-R23-F1  
  severity: medium  
  rule: BR20, BR27, L268  
  path: docs/plans/2026-12-24-recommendation-approval.md:128  
  evidence: T11 mengharapkan sign-off APPROVER berhasil pada fixture Discontinue yang masih memiliki WO aktif berstatus DRAFT. `sign-off.approver.shared.ts:68–70` mengembalikan 422 `RECOMMENDATION_NOT_ALL_APPROVED` selama ada WO DRAFT, meski fingerprint valid.  
  fix: Pakai fixture terpisah dengan seluruh WO berstatus APPROVED untuk menguji sign-off. Pertahankan fixture WO DRAFT untuk kasus `approve-bulk` T47.

- id: P4-R23-F2  
  severity: medium  
  rule: L009, L268, PY1  
  path: docs/plans/2026-12-24-recommendation-approval.md:164  
  evidence: T47 menempatkan kasus `approve-bulk` Discontinue dalam kelompok *fail first*. Setelah T11, WO aktif dalam unit `DIAJUKAN` sudah lolos pemeriksaan tahap di `candidates.service.ts:205–230` sebelum perubahan T47.  
  fix: Jadikan kasus ini regresi. Buktikan kegagalannya dengan mutasi filter Trash T11 di salinan terpisah sesuai N18, lalu periksa kode kegagalan per baris dan WO yang tetap DRAFT.

- id: P4-R23-F3  
  severity: medium  
  rule: BR27, AC45, L268  
  path: docs/plans/2026-12-24-recommendation-approval.md:164  
  evidence: Kasus bulk T47 tidak mencakup periode finalized. `candidates.service.ts:221–226` mengembalikan `RM_PERIOD_FINALIZED` sebelum pemeriksaan tahap. Jika guard baru ditambahkan di pemeriksaan tahap itu, sebuah WO alur baru dalam periode finalized mendapat `RM_PERIOD_FINALIZED`, sementara `flow.md:429–430` mensyaratkan `RECOMMENDATION_FLOW_UNIT` pada baris bulk.  
  fix: Setelah validasi scope kategori, uji WO alur baru dan WO legacy tertutup dalam periode finalized. Pastikan masing-masing mengembalikan kode penutupan yang ditetapkan dan tidak mengubah data.

Coverage: Plan dan delta `fc8f7c58dd`, seluruh slice dan disposisi putaran 22, T47–T67 dan T91, keluaran basis, serta pemetaan AC/AB/BR terkait. Pemeriksaan mencakup kepemilikan fungsi, urutan merge, bukti lintas trek, slot tes, launch L215, checkpoint keamanan, CODE review, ledger, hand-off, migrasi dua fase, rehearsal, dan QA. `flow.md:188–193` mendukung asumsi T30 dan T74 tentang item save yang mempertahankan planning group. Replay dengan unit yang sama selesai di check 4, dan T12 tetap membuktikan pembacaan ulang setelah P2002.

Limitations: Review statis baca-saja. SHA mengikuti input. Git, tes, gate, mutasi, dan rehearsal tidak dijalankan. Ketersediaan dump produksi belum diverifikasi.
## Dispositions (orchestrator, 2026-12-24)

Rule: every finding is ACCEPTED. Duplicates share one fix.
User decisions (2026-12-24), asked because BR29 did not cover them:
- Q-R23a fractional remainder (P3-R23-F1): "Close-cancel uses exact". When a cancel closes the whole open remainder of the
  line, the split across the allocations uses the exact conversion without the per-allocation rounding; a partial cancel
  keeps the rounded bound per allocation. A line can always be closed.
- Q-R23b legacy manual excess (P3-R23-F2): "Capacity floor 0 + report". A negative manual capacity counts as 0, so a cancel
  charged to the allocations still works; the rehearsal on the production dump counts and lists these lines in the
  rehearsal report; no stored data changes.
Directions labels: PZ1–PZ4

Directions:
- PZ1 BR29 text (Q-R23a, Q-R23b): add both rules to README BR29 and the flow.md cancel row, and record Q-R23a and Q-R23b in
  README Clarifications. T43 implements and tests both (the 0.02 unit 3/2 kg case closes; a partial cancel on it is refused;
  the 200/0/50 legacy case accepts a 150 PCS allocation cancel). T79-T80 add the close-cancel route and dialog proof. T81 adds
  the negative-capacity count to the rehearsal report. Add both cases to the T92 golden set (G11, G12), approval PENDING.
- PZ2 APPROVER fixtures (P1-R23-F1, P2-R23-F2, P4-R23-F1): the T11 legacy fixture sets every WO of the unit content to
  APPROVED before the APPROVER sign-off, as `sign-off.approver.shared.ts:68-70` requires; a second case keeps one DRAFT WO and
  expects 422 RECOMMENDATION_NOT_ALL_APPROVED.
- PZ3 Prodev PATCH on a trashed item (P2-R23-F1): T29 adds the PATCH of a stored Prodev WO of an item in Trash with its old id
  and version → the endpoint's not-found answer, no write (PY2).
- PZ4 Fixtures and order (P3-R23-F3, P4-R23-F2, P4-R23-F3, and the low finding): the G9 route fixture uses an item line with
  ratio 1/1 (the CHECK of migration 20261214140000 line 85); the no-ratio factor 1 stays in the helper test. T47 lists the
  Discontinue approve-bulk case as a regression of T11, not fail first. T47 adds a new-flow WO in a finalized period: the
  answer stays RM_PERIOD_FINALIZED (candidates.service.ts:221-226), as flow.md says. Apply the low finding as written.
- PS Rerun the sweep with every check of round 3.
