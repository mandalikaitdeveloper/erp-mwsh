# DESIGN review r1 — rm-model-safety

- Reviewed commit: `38b87be51`
- Reviewer: Codex CLI 0.172.0 through Orca 1.4.283 `worker-start` (dispatch `ctx_f5d73c5ddcc0`), model `gpt-6.2-sol`, effort `high`
- Review worktree: `mackerel-review`, detached at `38b87be51`; `git status --short` empty before and after in both worktrees
- Author: Claude Code, `claude-opus-5-5`
- Verdict: REVISE (1 high, 10 medium, 4 low)

## Reviewer reply (verbatim)

Verdict: REVISE
Summary: [Certain] Desain belum menentukan filter baris Model dan pengecualian anggota anchor secara konsisten. Inventaris juga melewatkan beberapa keluaran API dan UI yang berubah, serta menjanjikan jumlah yang tetap untuk kasus yang menurut rumus dapat berubah.

Findings:
- id: F1
  severity: high
  rule: BR1, G12
  path: docs/modules/forecast/rm-model-safety/data.md:10
  evidence: Data, BR1, dan flow menyebut baris M1 `MODEL`. `packages/shared/src/enums.ts:33–44,60` membedakan `ForecastModel` dari `ForecastMethod`. Run menyimpan model konkret seperti `LINEAR_REGRESSION` di `forecast.run.shared.ts:209–218,496–504`. Filter literal `model_used === "MODEL"` melewatkan semua hasil run Model.
  fix: Definisikan Model sebagai metode baris M1. Nyatakan predikat yang sesuai dengan mapper di `forecast.mapper.utils.ts:185`. Uji dengan nilai `model_used` konkret ketika pengaturan metode global berbeda.

  Disposition: **accepted.** `FORECAST_MODEL` holds the concrete models and `PERCENTAGE`
  (`packages/shared/src/enums.ts:33-44`); `FORECAST_METHOD` holds `MODEL` (`enums.ts:61`).
  Fix: BR1 and data.md define a Model M1 row as `model_used` other than `PERCENTAGE`, the same
  predicate as `recipe-bom.shared.ts:165` and `forecast.mapper.utils.ts:185`. AC1 names
  `LINEAR_REGRESSION`; AC9 adds a global method of PERCENTAGE with a Model M1 row.

- id: F2
  severity: medium
  rule: BR1, BR7, BR8, D09
  path: docs/modules/forecast/rm-model-safety/flow.md:5
  evidence: BR1 mengecualikan anggota anchor, tetapi desain mengandalkan perubahan satu fungsi tanpa perubahan pemanggil. `rm-planning.source.shared.ts:80–85,119–136` hanya memuat grup valid yang tersentuh oleh RM pada permintaan. `recipe.service.ts:136,278` dan `materials.service.ts:75` tidak mengirim set anggota. FG anggota yang juga memakai RM di luar grup dapat lolos sebagai FG biasa pada salah satu pembacaan.
  fix: Tetapkan apakah pengecualian berlaku untuk keanggotaan global atau per konteks pembacaan. Dokumentasikan sumber keanggotaannya untuk setiap pemanggil. Pertahankan semantik stok net dan gross masing-masing. Jika perlu memuat keanggotaan, gunakan pembacaan batch dan uji FG yang juga memakai RM di luar grup.

  Disposition: **accepted; user decision 2026-11-30 (L022).** The user chose the read context:
  the member set that the caller passes as `grossFgIds` (`rm-planning.source.shared.ts:119-125`,
  `anchor-group.service.ts:181-187`). The same set already decides the gross forecast and the
  Toko and Gudang exclusion. Recipe and materials pass none, so every FG there follows BR2–BR5.
  No membership query is added. BR1, flow.md, and Clarifications Q12 record it; AC9 adds a member
  FG that also uses a non-anchor RM in the same read.

- id: F3
  severity: medium
  rule: BR7, S01, FS01
  path: docs/modules/forecast/rm-model-safety/README.md:58
  evidence: Preview anchor membaca anggota secara langsung pada `anchor-group.service.ts:180–190`. Preview juga memanggil `loadRmPlanningSource` pada :171–177. `rm-planning.source.shared.ts:324–332` menambahkan kebutuhan FG nonanggota ke kebutuhan anchor. `anchor-group.read.shared.ts:185–192` mengirimnya sebagai `anchor.stock_unit_need`, lalu `anchor-group-preview-dialog.tsx:163–167` menampilkannya. Tambahan nonanggota dari AC1 dapat turun dari 600 ke 440 meski angka anggota tetap.
  fix: Catat kedua jalur preview dan tambahkan endpoint, layar, serta AC untuk angka anchor dan anggota. Catat bahwa API menerima `forecast:read` atau `forecast:rm:read` dan layar Settings memakai guard `forecast:read`.

  Disposition: **accepted.** `GET /forecast/rm/anchor-groups/:id/preview` uses
  `requireAnyPerm("forecast:read", "forecast:rm:read")` (`anchor-group.route.ts:20-25`); the Settings
  route guards `forecast:read` (`app/(application)/forecast/settings.tsx:11`). Fix: the README
  finding is corrected, api.md and ui.md add the preview, AC15 covers the anchor need.

- id: F4
  severity: medium
  rule: BR7, H06
  path: docs/modules/forecast/rm-model-safety/api.md:21
  evidence: Klaim bahwa semua endpoint lain tetap bertentangan dengan detail RM dan laporan planning. `rm-forecast.read.shared.ts:817–851` memasang proyeksi pada `GET /forecast/rm/:rm_slug`. `rm-forecast.service.ts:125–129` dan `rm-planning.report.shared.ts:26–45` meneruskan `GET /forecast/rm/planning/report` ke pembacaan daftar yang sama. Dialog bulk memakai hasilnya melalui `bulk-horizon-material-dialog.tsx:12`. Sort `need_produce` juga membaca proyeksi pada `rm-planning.scope.shared.ts:303–339`. `rm-planning.read.shared.ts:197–208,229–247` mengubah lebih banyak field dari daftar API, termasuk `monthly_data`, `safety_stock`, `need_produce`, dan `planning.total_need_two_months`.
  fix: Tambahkan jalur detail, laporan planning, dampak sort, dan field turunan pada inventaris. Catat consumer detail berdasarkan bukti yang tersedia. Lacak hasil yang berubah sampai ke tampilan atau consumer API yang sesuai.

  Disposition: **accepted.** Routes exist (`rm-forecast.route.ts:223-226`, `:257-259`); the web
  calls the planning report from `planning.service.ts:45`; no web call of `GET /forecast/rm/:rm_slug`
  exists in `apps/web/src/features/forecast/rm/rm.service.ts`. Fix: api.md lists both, the sort,
  and the derived fields.

- id: F5
  severity: medium
  rule: H06, FD01
  path: docs/modules/forecast/rm-model-safety/ui.md:48
  evidence: Field Safety Stock Master RM membaca `planning.safety_stock` dengan fallback `safety_stock` di `rm/components/columns.tsx:246–249`. Rekomendasi menampilkan `planning.total_need` dan `planning.recommendation_quantity` di `recommendation-columns.tsx:205–208,224–229`. Komposisi bahan membaca `calculation.ingredients[].monthly` dan `safety_stock` di `recipe-material-details.tsx:9–23`. Materials membaca `allocations[].monthly`, `allocations[].safety_stock` dan `totals` di `material-allocations.tsx:21–32`. UI dan API memakai `projection.*` sebagai nama wire untuk Recipe dan Materials. `materials.service.ts:109–127` juga mengubah total kebutuhan dan stock gap yang dipakai untuk status persediaan di `material-summary.tsx:17–22,35–47`. `work-order-dialog.tsx:62,160–170` juga menampilkan rekomendasi dan Net Stock dari baris yang berubah, serta mengisi kuantitas awal Work Order baru dari rekomendasi.
  fix: Tautkan elemen UI ke nama field respons yang sebenarnya. Tambahkan ringkasan dan status Materials serta penggunaan nilai di dialog Work Order. Bedakan nilai dialog yang dihitung saat baca dari kuantitas Work Order yang sudah tersimpan. Masukkan rute `/forecast/recipe/materials/$rm_slug` ke AC5. Rute terdaftar pada `apps/web/src/app/(application)/forecast/recipe/materials/$rm_slug.tsx:10` dan dibuka dari tautan bahan.

  Disposition: **accepted.** `work-order-dialog.tsx:62-63` fills a new Work Order from
  `recommendation_quantity`; `:164-169` shows it and `net_stock`. Fix: ui.md names the wire fields
  and adds the Materials summary and the Work Order dialog.

- id: F6
  severity: medium
  rule: H06, Consumer rule
  path: docs/modules/forecast/rm-model-safety/api.md:14
  evidence: `ui.md:53` mencantumkan `GET /forecast/rm/export` sebagai aksi layar. Tombol di `rm/components/index.tsx:219–223,271` memakai `use.planning-report.ts:40–55` dan kedua POST. Pemanggil GET di frontend yang ditemukan hanya tes `rm.service.test.ts:27,240–245`. GET lama mengirim bentuk baris per bulan tanpa kolom Safety Stock secara default di `rm-forecast.service.ts:87–114`. Recipe POST hanya mengeluarkan safety FG melalui kolom `bom-safety-stock` bila diminta pada `recipe.service.ts:265–291`. Dokumen menyebut laporan Recipe memuat nilai yang sama dengan komposisi bahan.
  fix: Hapus GET lama dari aksi layar, dan catat sebagai API warisan tanpa consumer layar yang terverifikasi. Bedakan kolom GET lama, POST RM, dan POST Recipe. Tambahkan ekspektasi laporan Recipe untuk safety tingkat FG yang benar.

  Disposition: **accepted.** `rm.service.ts:72-74` defines `exportCsv` on the GET; no RM component
  calls it. Fix: api.md records it as a legacy read without a screen consumer; ui.md drops it.

- id: F7
  severity: medium
  rule: BR6, BR7
  path: docs/modules/forecast/rm-model-safety/README.md:138
  evidence: BR6 menyatakan Net Stock selalu berawal dari Stok fisik. Untuk PS1, `rm-forecast.read.shared.ts:644–647` mengganti `current_stock` dengan jumlah stok RM dan kontribusi FG dari `rm-planning.paired-stock.shared.ts:59–69`. `rm-planning.read.shared.ts:162–164,213–216` memakai stok planning itu. `paired-fg-stock.labels.ts:11–24` menampilkan rincian RM dan FG. Tidak ada AC yang menguji jalur gross PS1 yang dijanjikan BR7.
  fix: Nyatakan Net Stock memakai stok planning yang berlaku dan jelaskan kapan labelnya Stok fisik. Tambahkan AC untuk satu FG Model yang punya baris RM pasangan PS1 dan baris RM biasa dengan stok FG positif. Verifikasi kebutuhan gross dan net, safety, serta rincian stok.

  Disposition: **accepted.** BR6 described the code wrongly for PS1; it is corrected to the
  planning stock. AC16 adds the PS1 case.

- id: F8
  severity: medium
  rule: BR2, BR3, BR4, BR5, D07
  path: docs/modules/forecast/rm-model-safety/README.md:29
  evidence: Sinyal sukses menyatakan jumlah kebutuhan dan safety sama dengan sebelumnya. AC6 memulihkan 70 FG safety, dan AC7 memberi total 70 ketika kebutuhan net lama dan baru sama-sama nol. AC4 memberi total RM 720 dari 660. Konversi juga membulatkan bagian terpisah pada `recipe-bom.utils.ts:30–37,57–61,141–143`. Dengan Final 10, S 0,5, stok 0 dan BOM 1, total lama 10 dan baru ROUND(9,5) + ROUND(0,5) = 11. Klaim selisih kurang dari 0,5 pada :232 juga mengecualikan tepat setengah. Override RM dapat mempertahankan kebutuhan efektif lama karena `rm-planning.utils.ts:16–33` memprioritaskannya.
  fix: Batasi klaim kesamaan ke fixture AC1 dan AC14. Jelaskan dampak fallback, clamp, stok, pembulatan dan override pada total. Tambahkan contoh pecahan dan bedakan kebutuhan sumber dari kebutuhan efektif.

  Disposition: **accepted.** `allocateBomForecast` rounds each net month (`recipe-bom.utils.ts:142-143`);
  an override wins (`rm-planning.utils.ts:16`). Fix: the success signal names AC1 and AC14 only,
  the README lists the cases where the total changes, and AC17 adds the fraction case.

- id: F9
  severity: medium
  rule: BR1, BR8, BR9, T11
  path: docs/modules/forecast/rm-model-safety/README.md:164
  evidence: AC3, AC4, AC6, dan AC8 menyebut nilai internal proyeksi dengan target tes API RM. Sebagai contoh, AC3 terlihat sebagai kebutuhan RM 640 dan safety 160, bukan 320 dan 80. AC9 tidak menetapkan persentase atau horizon grup. AC10 meminta layar RM mengikuti BR8b, padahal RM biasa memakai `RM_ENGINE` ketika FG Forecast nonaktif di `rm-forecast.read.shared.ts:657–679`. AC12 tidak menyebut apakah FG, RM, atau keduanya FINALIZED. `forecast.mutation.shared.ts:602–605` dan `rm-planning.read.shared.ts:43–54` memeriksa status dari tabel berbeda. AB2 dan AB3 mengutip AC dengan input berbeda, yaitu −100 versus −50 dan Final 0 versus 50.
  fix: Pilih tes proyeksi langsung atau nyatakan angka wire RM untuk tiap AC. Isi fixture anchor AC9. Uji BR8b di Recipe atau proyeksi dan uji hasil RM_ENGINE terpisah. Tetapkan status awal AC12 serta angka Work Order. Tambahkan input AB2 dan AB3 ke cakupan tes yang dirujuk.

  Disposition: **accepted.** Mode selection confirmed at `rm-forecast.read.shared.ts:660`. Fix: each
  AC names its layer (projection or RM wire) with both numbers; AC9 has the group fixture; AC10 is
  split into AC10a (projection, BR8b) and AC10b (RM_ENGINE); AC12 fixes the statuses and the Work
  Order quantity; AB2 and AB3 point to their own inputs in AC8 and AC4.

- id: F10
  severity: medium
  rule: BR3, D07, H06
  path: docs/modules/forecast/rm-model-safety/data.md:25
  evidence: Data menyatakan row safety yang hilang berarti tidak pernah run, padahal `forecast.mutation.shared.ts:594–616` menangani forecast yang sudah ada tanpa row safety. Invarian M1 ≤ Final tersimpan gagal untuk Final −5, yang diakui sebagai data lama pada `recipe-bom.shared.ts:148–150`. BR3 mengembalikan 0. Di batas atas, Base 1.000, % sistem 35, % manual 999,99, Final hasil edit 1 dan BOM 999.999.999.999 menghasilkan safety × BOM 10.349.999.999.989.650. Kombinasi input lolos skema pada `forecast.schema.ts:18–24,39–42` dan `recipe.schema.ts:8–15`. Guard di `recipe-bom.utils.ts:9,22–37` kini dapat menjawab 400 untuk resep yang sebelumnya terbaca.
  fix: Nyatakan fallback row safety sebagai kondisi data. Tulis invariant dengan batas Final yang sudah di-clamp. Dokumentasikan kapan guard magnitudo yang ada dapat aktif dan tambahkan fixture untuk data lama serta batas itu.

  Disposition: **accepted.** Guard confirmed: `MAX_BOM_MAGNITUDE = Number.MAX_SAFE_INTEGER`, 400
  `BadRequestError` (`recipe-bom.utils.ts:9`, `:24-25`). Fix: data.md states the missing-row case
  as a data state, writes the invariant against max(0, Final), and names the guard; AC18 adds the
  legacy negative Final and the guard bound.

- id: F11
  severity: medium
  rule: BR10, DS-W02, FU08
  path: docs/modules/forecast/rm-model-safety/ui.md:98
  evidence: Formula Master RM dan Recommendation menyamakan safety Model dengan Safety Stock FC. AC1 mencatat FC 70 dan safety line 80. Kalimat tentang pemindahan dari M1 juga gagal pada AC6, saat M1 tidak memuat safety dan safety line memakai 70 dari FC Safety. Recipe dan Materials masih merujuk ke `bom-safety-text.ts:9–19`, yang menyatakan selalu FC Safety. AC13 hanya memeriksa hilangnya kalimat lama, sehingga teks kosong atau penjelasan yang salah dapat lolos.
  fix: Jelaskan perbedaan M1 awal run, M1 lanjutan, dan pengecualian lingkup dalam teks Indonesia yang singkat. Perbarui caption Recipe dan ringkasan Materials melalui sumber teks yang sudah dipakai. Selaraskan komentar metadata FORECAST di `recipe.schema.ts:58–60` dengan arti barunya. Gunakan kalimat utuh tanpa tanda kurung pada deskripsi baru. Uji bahwa teks baru menyampaikan hasil AC1 dan AC6. Pertahankan akses keyboard pada pemicu bantuan.

  Disposition: **accepted.** `bom-safety-text.ts:9-19` is used by `recipe-bom-columns.tsx:59` and
  `material-summary.tsx:37`; the shared comment is at `recipe.schema.ts:58-59`. Fix: ui.md rewrites
  five texts without parentheses, adds both captions, and AC13 asserts the AC1 and AC6 statements.

- id: F12
  severity: low
  rule: D01, D07, D09, FA10
  path: docs/modules/forecast/rm-model-safety/README.md:187
  evidence: Baris D07 mengesankan S ikut dibulatkan, sedangkan `data.md:22–23` mempertahankan S dan gross M1 tanpa pembulatan. C10 pada :210 menyebut pembacaan safety per FG, sedangkan `recipe-bom.shared.ts:112–118` menunjukkan satu batch. D01 mengatur migrasi bila ada. Keputusan arsitektur tanpa ID belum mencatat FA10, padahal istilah UI “× BOM” dapat terbaca sebagai instruksi hitung ulang.
  fix: Perjelas lokasi pembulatan dan penggunaan kembali `allocateBomForecast`, konversi BOM, serta batch yang ada. Tandai D01 tidak berlaku dan catat FA10 untuk penayangan nilai hasil server. Ubah C10 menjadi satu query bagi semua FG yang memenuhi syarat per panggilan.

  Disposition: **accepted** (cheap; fixed in this batch).

- id: F13
  severity: low
  rule: Codebase findings
  path: docs/modules/forecast/rm-model-safety/README.md:41
  evidence: Sitasi run :209 membuktikan `is_actionable`, sementara perhitungan dan persistensi Final ada di `forecast.run.shared.ts:452–460,496–511`. `forecast.formula.utils.ts:27–36,121–127` memakai faktor lead time 1 saat setting nonaktif dan clamp Final di :74–88. `forecast.run.shared.ts:564–573,595–611` hanya menulis safety untuk baris yang berhasil ditulis. Klaim tentang ekspor resep dan Work Order pada README :60,72 belum menyertakan nomor baris.
  fix: Perbaiki sitasi dan ruang lingkup klaim. Rujuk jalur ekspor warisan di `recipe-export.service.ts:92–111` serta angka Work Order tersimpan di `rm-forecast.read.shared.ts:773–776`. Tambahkan referensi route untuk dua PATCH.

  Disposition: **accepted** (cheap; fixed in this batch).

- id: F14
  severity: low
  rule: Module documentation status
  path: docs/modules/forecast/rm-model-safety/api.md:11
  evidence: Status per endpoint belum dicatat, sehingga GET Forecast FG yang nilainya tetap dan endpoint dengan perubahan planned tidak mudah dibedakan. `docs/prd/README.md:105` menggunakan Next SA dan README :238 masih meminta SA menulis UI, tetapi `ui.md` sudah ada pada commit desain.
  fix: Bedakan status endpoint yang ada dan nilai yang direncanakan. Pertahankan status PRD Ready selama review desain berjalan dan selaraskan hand-off sesuai posisi yang sedang bertindak.

  Disposition: **accepted** (cheap; fixed in this batch). PRD stays `ready` with `Next: ARC`
  until the DESIGN loop closes.

- id: F15
  severity: low
  rule: BR1, BR8
  path: docs/modules/forecast/fg-safety-stock/README.md:63
  evidence: BR8a lama kini menyatakan setiap FG regular Model memindahkan “the safety part of M1”. Teks itu tidak menyebut anggota anchor atau M1 lanjutan yang mengambil Safety FC meski S = 0. AC5 lama masih menyebut tiga tes yang ada. Kasus Model pada `recipe-bom.shared.test.ts:205–215` masih mengharapkan 0.
  fix: Ringkas perubahan sebagai pengecualian yang mengikuti BR1–BR5 dari modul baru. Bedakan tiga tes baseline dari AC Model baru yang berstatus planned.

  Disposition: **accepted** (cheap; fixed in this batch).

Coverage: Review read-only commit 38b87be51. Saya memeriksa lima dokumen rm-model-safety, BR8a dan AC5 fg-safety-stock, indeks Forecast dan PRD, AGENTS.md, CLAUDE.md, dan product context. Saya menelusuri klasifikasi Model, run, mapper, kedua edit, proyeksi, alokasi stok, konversi BOM, pemanggil langsung dan tidak langsung, route, schema, UI, matriks izin, dan katalog SOP backend/frontend serta DS-W dan UX writing. AC1 dan AC14 cocok pada 1.160 dan 660. AC2 menghasilkan 840. AC3–AC8 menghasilkan nilai proyeksi yang tertulis dengan fixture yang sesuai. AC9 dan AC10 kurang input untuk seluruh hasil. AC11 menghasilkan M1 300, Safety FC 70, Total Demand 580 dan Need Produce 300. AC12 menghasilkan safety 160. AC13 dinilai sebagai kriteria teks. Matriks yang ada terisi seluruhnya.
Limitations: Review statis tahap DESIGN. Tes, gate, browser dan screenshot sumber tidak digunakan. Sumber eksternal diperiksa sebagai referensi tertulis dalam dokumen.

## Candidate lessons

- An inventory of a shared read function must follow each caller to the screen and the report,
  not stop at the direct callers (F3, F4, F5). Existing L104 covers direct callers only.
- A design that names a stored enum value must check whether the column stores the method or
  the concrete model (F1).
