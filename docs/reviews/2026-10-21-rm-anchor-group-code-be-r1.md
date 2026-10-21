# CODE review r1 — track be — forecast anchor groups

- Reviewed commit: `4a3aedcba7874beb836bdf1c32b84b6c9bf24f49` (feature/rm-paper-tester-be)
- Reviewer: codex-cli 0.163.0, model `gpt-6.1-sol`, effort medium, `codex exec -s read-only`
- Builder: claude:sonnet

## Reviewer reply

Verdict: REVISE
Summary: [Certain] Review SHA `4a3aedcba7874beb836bdf1c32b84b6c9bf24f49` menemukan risiko kebutuhan anchor berubah menjadi nol saat overflow, sort salah di RM_ENGINE, dan salah satuan preview. Masih ada celah guard angka, concurrency, backfill, serta biaya baca.

Findings:

- id: C1
  severity: high
  rule: BR7, BR11, BR12, AC11
  path: apps/api/src/modules/application/forecast/rm/internal/rm-forecast.read.shared.ts:537
  evidence: List mengaktifkan fallback overflow. Dengan anchor tanpa recipe line, forecast anggota 1e12, yield 0.000001, dan konversi 1, perhitungan 1e18 memicu retry tanpa grup. Scope tetap TESTER, tetapi source anchor hilang; baris anchor akhirnya mengembalikan kebutuhan dan rekomendasi 0 dengan HTTP 200. Tes overflow hanya memeriksa status 200. BR12/AC11 mensyaratkan 400, bukan angka nol.
  fix: Pertahankan 400 sesuai kontrak. Jika isolasi error per baris disetujui, tampilkan status unavailable secara eksplisit; jangan mengganti kebutuhan dengan nol. Selaraskan scope, source, dan tes nilai respons.

- id: C2
  severity: medium
  rule: BR7, AC6, AC8, T10
  path: apps/api/src/modules/application/forecast/rm/internal/rm-planning.scope.shared.ts:198
  evidence: Sort source hanya berjalan ketika input.activeMode true. Dalam RM_ENGINE, grouped RM memakai FG_BOM untuk nilai respons tetapi sort memakai persisted_need. Contoh descending: anchor A memiliki kebutuhan FG 100 dan persisted_need 0; B memiliki kebutuhan FG 1 dan persisted_need 50. B tampil sebelum A. Pagination dan report mengikuti urutan salah ini.
  fix: Gunakan source FG untuk grouped RM saat sort dalam kedua mode. Pertahankan sort RM_ENGINE lama bagi RM di luar grup. Tambahkan tes nilai source berbeda dari nilai tersimpan.

- id: C3
  severity: medium
  rule: BR7, H04, T11
  path: apps/api/src/modules/application/forecast/rm/anchor-group/anchor-group.service.ts:149
  evidence: fgNetDemand diambil dari source monthly RM setelah konversi recipe. Forecast net FG 100 pcs dengan recipe anggota 2 unit menghasilkan fg_net_demand 200, padahal demand FG tetap 100. Tes preview memakai multiplier 1 sehingga kesalahan satuan tersembunyi.
  fix: Ambil demand net dari projection FG sebelum konversi recipe. Uji multiplier selain 1 dan use_size_calc.

- id: C4
  severity: medium
  rule: BR12, S12, D07
  path: apps/api/src/modules/application/forecast/rm/internal/rm-planning.source.shared.ts:274
  evidence: pairedFgStock dan coverageMonths langsung dikonversi ke number tanpa BOM guard. Contoh legal: stok anchor 1e9, stock_per_anchor_unit 0.000000001, dan mean kebutuhan 1 lembar menghasilkan coverage 1e18; respons tetap mengembalikannya. Penjumlahan kebutuhan non-member setelah convertGroupSheets juga tidak diperiksa ulang.
  fix: Terapkan bomDecimalToNumber pada seluruh hasil akhir, termasuk equivalent FG stock, coverage, serta kebutuhan dan safety setelah penjumlahan.

- id: C5
  severity: medium
  rule: BR6, D14
  path: apps/api/src/modules/application/forecast/rm/anchor-group/anchor-group.service.ts:205
  evidence: prepareItems membaca atribut RM pada baris 181 sebelum mengambil FOR SHARE. Urutan: transaksi A membaca is_others=false; B mengubahnya menjadi true lalu commit; A mengambil lock tetapi memvalidasi objek lama. Grup tetap tersimpan, meskipun BR6 seharusnya menolak save.
  fix: Ambil lock sebelum membaca atribut yang menentukan eligibility, lalu validasi hasil baca setelah lock. Tambahkan tes held-lock untuk perubahan Others atau soft delete.

- id: C6
  severity: medium
  rule: D12, D14, T12
  path: apps/api/scripts/backfill-paired-rm.ts:85
  evidence: Apply tidak memeriksa ulang is_others, status deleted FG, keanggotaan grup, kecocokan kode, atau ambiguitas. Contoh: plan menerima pasangan; RM kemudian berubah menjadi Others; apply tetap mengisi paired_fg_id. Guard hanya melindungi pairing sebelumnya, deleted RM, dan FG yang sudah terpakai.
  fix: Periksa ulang seluruh syarat kandidat dalam transaksi apply dengan lock yang sesuai. Uji perubahan eligibility antara plan dan apply.

- id: C7
  severity: medium
  rule: D09, S22
  path: apps/api/src/modules/application/forecast/rm/internal/rm-planning.source.shared.ts:68
  evidence: Setiap AnchorGroupOverflowError mengulang seluruh readRmPlanningSource dan seluruh query turunannya. N grup overflow menyebabkan N+1 rangkaian baca. Dengan cap 200 grup, satu request dapat menjalankan 201 rangkaian baca, termasuk reload recipe, forecast, stok, dan PO.
  fix: Hindari retry seluruh dataset per grup. Propagasikan 400 sesuai kontrak, atau evaluasi kegagalan per grup dari satu hasil baca batch.

- id: C8
  severity: medium
  rule: C01, S22, plan N2
  path: apps/api/src/modules/application/forecast/rm/anchor-group/anchor-group.read.shared.ts:38
  evidence: Setiap anggota memfilter seluruh recipeLines gabungan lalu menjalankan pencarian global lagi. Pada batas 200 grup × 200 anggota dengan 40.000 recipe lines, filter pertama saja melakukan sekitar 1,6 miliar pemeriksaan sinkron. fetchRmPlanningScope menjalankan ini juga untuk daftar FFO/FP_IMPORT/FP_LOCAL.
  fix: Indeks recipe lines sekali berdasarkan fg_id dan rm_id. Validasi tiap anggota melalui Map/Set, sehingga biaya mendekati linear.

- id: C9
  severity: medium
  rule: BR13, D03
  path: apps/api/src/modules/application/forecast/rm/anchor-group/anchor-group.service.ts:135
  evidence: Preview membaca konfigurasi, validity, dan source melalui query terpisah tanpa snapshot. Jika yield berubah dari 256 menjadi 128 setelah findGroup, source memakai yield baru tetapi respons menampilkan yield lama. Demand 512 dapat tampil sebagai yield 256 dan 4 lembar, padahal konfigurasi tersebut menghasilkan 2 lembar.
  fix: Jalankan seluruh preview dalam satu RepeatableRead snapshot, termasuk pembacaan konfigurasi dan projection. Tambahkan tes perubahan konfigurasi di antara pembacaan.

- id: C10
  severity: low
  rule: T12, flow One-off script
  path: apps/api/scripts/backfill-paired-rm.ts:44
  evidence: INNER JOIN menghilangkan RM tanpa FG cocok. RM dengan barcode UNMATCHED tidak masuk pairs maupun skipped, padahal flow mewajibkan laporan unmatched dan ambiguous.
  fix: Sertakan kandidat unmatched dan alasan skip. Tambahkan tes keluaran plan untuk RM tanpa FG cocok.

- id: C11
  severity: low
  rule: T02, backend-auth checklist C
  path: apps/api/src/test/forecast/rm/anchor-group/anchor-group.routes.test.ts:88
  evidence: GET list dan preview memiliki tes 403, tetapi GET /anchor-groups/:id tidak diuji dengan token tanpa read key. Tes 401 detail dan happy path sudah ada.
  fix: Tambahkan tes 403 detail dengan is_system=false dan tanpa kedua read key.

- id: C12
  severity: low
  rule: T01, plan T9–T10
  path: apps/api/src/test/forecast/rm/rm-planning.anchor.test.ts:188
  evidence: AC8 hanya membandingkan source read dan jumlah baris RMForecast; tidak menjalankan engine atau membandingkan output/history sebelum dan sesudah grup. Tes BR13 di anchor-group.read.test.ts:188 hanya memeriksa perubahan source; tidak membuktikan override dan Work Order tetap sama.
  fix: Tambahkan perbandingan output/history engine untuk AC8 serta assertion persisted override dan Work Order untuk BR13.

- id: C13
  severity: low
  rule: D10, H01
  path: apps/api/src/modules/application/forecast/rm/anchor-group/anchor-group.service.ts:77
  evidence: List menghitung skip sendiri dan mengembalikan bentuk lokal tanpa query. Catalog mewajibkan GetPagination dan PaginatedResponse<T,Q>.
  fix: Gunakan primitive pagination dan tipe respons kanonis, termasuk echoed query.

Coverage:
| DESIGN r7 | – | codex:gpt-6.1-sol (medium) | `96eba116` | `codex exec -s read-only` | 1 → 0 | first run usage limit (no verdict); retry APPROVED, `…-design-r7.md` |


## Dispositions

All 13 accepted.
- C1 accepted. The orchestrator's disposition of security finding M2 (skip an overflowing group, answer 200) contradicted the approved design: BR12 and AB6 say overflow returns 400 with no partial response. Revert the M2 behavior: the read throws 400, and the message names the group, so a planning admin can fix the configuration. Security M2 is re-dispositioned as an accepted availability risk within BR12 (a planning admin with `forecast:rm:anchor-groups` can make the list answer 400 until the group is fixed).
- C7 falls away with the C1 revert (no retry loop).
- C2–C6, C8–C13: be fix dispatch with the reviewer's fix text.
- Added to the same dispatch: FE CODE review r1 C5 — `GET /forecast/rm/anchor-groups/lookup/materials` for the group form RM picker.

## Fix result (be, head 9ffb73df)

C1/C7 `0bc78779`, `1e050153`; C2 `76db7d4b`; C3 `a4f27125`; C4 `a764dfa8`; C5 `fd428002`; C6 `46c560f1`; C8 `0e4bbfc7`; C9 `f975a34d`; C10 `75420217`; C11 `95f4d445`; C12 `84865e42`; C13 `22c01f23`; FE C5 lookup endpoint `9ffb73df`. Orchestrator check on 9ffb73df: apps/api typecheck 0 error; check:conventions 0; `test src/test/forecast/rm/` 338 pass.
