# DESIGN review r2 — rm-model-safety

- Reviewed commit: `8d7428727`; delta `38b87be51..8d7428727 -- docs/modules docs/prd`
- Reviewer: Codex CLI 0.172.0 through Orca 1.4.283 `worker-start` (dispatch `ctx_59333111b8a7`), model `gpt-6.2-sol`, effort `high`
- Review worktree: `mackerel-review`, detached at `8d7428727`; `git status --short` empty before and after in both worktrees
- Author: Claude Code, `claude-opus-5-5`
- Verdict: REVISE (9 medium, 3 low)

## Reviewer reply (verbatim) and dispositions

Verdict: REVISE
Summary: [Certain] SHA 8d7428727 dan delta cocok. Desain masih menjanjikan keluaran yang tidak bisa diberikan oleh preview anchor, pengurutan RM, dan jalur overflow RM biasa. Teks bantuan juga belum memenuhi AC13.

- id: F3 · medium · BR7, H06 · README.md:195
  evidence: AC15 dan api.md:21 menempatkan safety anchor di preview. anchor-group.read.shared.ts:185–192 dan anchor-group.schema.ts:141–148 hanya mengirim sheets, packs, dan stock_unit_need. Nilai 160 adalah kontribusi internal pada safety, sesuai rm-planning.source.shared.ts:324–336.
  fix: Uji perubahan kontribusi 600 menjadi 440 lewat total stock_unit_need dengan fixture anggota yang tetap. Uji kontribusi safety 0 menjadi 160 lewat planning.safety_stock pada baca RM anchor. Hapus safety dari inventaris wire preview.

  Disposition: **accepted.** AC15 now fixes the members (no forecast rows), asserts
  `anchor.stock_unit_need` 440, and asserts the anchor safety through `planning.safety_stock` of
  `GET /forecast/rm`. api.md and ui.md state that the preview has no safety field.

- id: F4 · medium · BR7, H06 · api.md:13
  evidence: Inventaris melewatkan total_need tingkat atas, yang ditulis rm-planning.read.shared.ts:213. Kebutuhan nonanggota juga dapat mengubah planning.anchor.coverage_months lewat :86–98 dan :209. Baris Recipe di api.md:18 melewatkan calculation.forecast, yang dikirim recipe.service.ts:47–53 dan ditampilkan recipe-bom-columns.tsx:33–43. Pada AC1, M1 tingkat FG berubah dari 300 ke 220.
  fix: Tambahkan field tersebut ke inventaris API serta kolom Forecast tingkat FG ke inventaris UI. Tambahkan ekspektasi calculation.forecast M1 ke AC5.

  Disposition: **accepted.** `recipe.service.ts:52` sends `projection.forecast` as `calculation.forecast`.
  Fix: api.md adds top-level `total_need`, `planning.anchor.coverage_months`, and
  `calculation.forecast`; ui.md adds the FG forecast cells; AC5 asserts M1 220 (before 300).

- id: F5 · medium · FS01, FD01 · ui.md:58
  evidence: Baris aksi dialog hanya mencatat forecast:rm:read. recommendation-columns.tsx:246–251 memerlukan forecast:rm:workorder-write untuk menampilkan tombol pembuka. Pembaca dengan izin baca saja mendapat teks. Baris ringkasan Materials di ui.md:90 merujuk AC5, tetapi AC5 belum menguji total_requirement atau stock_gap. Dengan horizon empat bulan, materials.service.ts:109–123 memberi 1.160 dan −160 dari stok 1.000.
  fix: Catat izin baca data dan izin membuka dialog. Pakai keduanya pada skenario QA. Tambahkan total kebutuhan 1.160, stock gap −160 dan status Stok tidak cukup ke AC5.

  Disposition: **accepted.** `PERMISSIONS.forecastRm.workOrderWrite` is `forecast:rm:workorder-write`
  (`packages/shared/src/rbac/permissions.ts:96`). Fix: ui.md Elements row and permission matrix
  name both keys; AC12 names the reader; AC5 asserts 1,160, −160, and "Stok tidak cukup".

- id: F6 · medium · H06 · api.md:28
  evidence: GET /forecast/rm/export dikelompokkan sebagai endpoint dengan nilai tetap. Mode default memakai getForecastRm dan menyalin BASE_FORECAST serta FINAL_FORECAST di rm-forecast.service.ts:98–112. Pada AC1 keduanya berubah dari 600 ke 440 untuk M1, dan NEED_PURCHASE berubah dari −400 ke −560.
  fix: Pindahkan endpoint warisan ke tabel nilai yang berubah. Catat kolom yang berubah pada mode default dan bedakan dari pilihan kolom mode table. Pertahankan catatan tentang consumer layar.

  Disposition: **accepted.** Headers and copy confirmed at `rm-forecast.service.ts:102-110`. Fix:
  the row moves to "values change" with the default-mode columns and the AC1 values.

- id: F7 · medium · BR6 · README.md:160
  evidence: BR6 menyebut stok fisik atau jumlah stok RM dan FG untuk PS1. Untuk baris member anchor, rm-planning.source.shared.ts:267–275 memakai stok FG dikali pengali resep, dan rm-planning.read.shared.ts:162–164 memakainya sebagai planning stock. Contoh stok fisik RM 100, stok FG 250, pengali 1 menghasilkan planning stock 250.
  fix: Tambahkan jalur stok member anchor yang sudah berlaku. Pertahankan AC16 untuk jalur PS1.

  Disposition: **accepted.** Confirmed at `rm-planning.source.shared.ts:271-273`. BR6 adds the member path.

- id: F9 · medium · BR1, BR8, BR9 · README.md:189
  evidence: AC9c menetapkan 10% tanpa horizon efektif atau pengali resep untuk M. rm-planning.source.shared.ts:198–209 memberi safety FG 27, 19, 16, atau 14 pada horizon 1–4. AC12 di :192 belum menetapkan horizon dan suplai untuk nilai awal dialog. Pada AC1 dengan horizon 4 dan suplai tambahan 0, rm-planning.utils.ts:29–39 memberi rekomendasi 160, sama seperti baseline.
  fix: Tetapkan horizon dan pengali M di AC9c, lalu tulis angka wire kedua RM. Tetapkan horizon dan suplai AC12, lalu tulis kuantitas awal yang diharapkan. Jika QA perlu membuktikan nilai rekomendasi berubah, gunakan varian dengan total yang berubah, seperti AC6.

  Disposition: **accepted.** `memberFgSafety` = ROUND(mean gross × % ÷ 100) (`:205-210`). Fix: AC9 c fixes
  member horizon 1 and multiplier 1 (safety 27) and gives RM N values in both reads with the
  before values. RM M keeps its member values; the existing anchor tests prove them. AC12 fixes
  horizon 4, Open PO 0, Di QC 0, no Prodev supply, and the dialog quantities 600 and 160.

- id: F10 · medium · D07, H06, T11 · README.md:198
  evidence: AC18b dan AB5 menjanjikan 400 dari GET /forecast/rm. S 10.349,9 dibulatkan ke 10.350 dan produk BOM 10.349.999.999.989.650 melampaui MAX_SAFE_INTEGER. Untuk RM biasa, rm-planning.source.shared.ts:145–161 menyimpan Decimal dan rm-forecast.read.shared.ts:676–679 langsung memakai toNumber. Guard rm-planning.read.shared.ts:178–184 hanya berlaku jika ctx.anchor ada. Recipe dan Materials memakai guard konversi di recipe-bom.utils.ts:22–37,66–74,109–138.
  fix: Arahkan AC18b dan AB5 ke endpoint BOM yang sudah menerapkan guard, atau dokumentasikan perubahan jalur RM jika 400 juga disyaratkan di sana. Selaraskan api.md:30 dengan kondisi baru yang bisa memicu 400.

  Disposition: **accepted.** Recipe converts with `convertBomAmount` (`recipe.service.ts:63-67`). Fix:
  AC18 b and AB5 target the recipe and materials reads; api.md and data.md name the guarded paths;
  README Open questions records the unguarded regular RM read as an existing gap.

- id: F11 · medium · BR10, DS-W02, FU08 · ui.md:119
  evidence: T1 mengubah deskripsi tetapi meninggalkan formula lama di rm/components/columns.tsx:241 yang masih menyebut Safety Stock FC. AC13 mewajibkan tiap teks menjelaskan fallback M1 lanjutan, tetapi T3–T5 di ui.md:121–123 tidak menyatakannya. T3 juga menyiratkan angka FC di kolom FG dipindah, padahal AC1 membedakan FC 70 dan bagian M1 80. T1–T3 menyebut jumlah persentase sebagai kuantitas tanpa Basis M1. T2 menyatakan FG Forecast nonaktif selalu memakai engine RM, sedangkan rm-forecast.read.shared.ts:657–679 mempertahankan FG_BOM untuk grup valid. T3 juga mempertahankan kalimat Toko dan Gudang pada bantuan Model, meski forecast.mapper.utils.ts:68–82 hanya menambahkannya untuk M1 Percentage.
  fix: Tentukan formula Master RM yang sesuai. Nyatakan bahwa rasio sistem dan manual diterapkan ke Base M1 pada bulan awal. Jelaskan fallback FC dan pengecualian yang berlaku pada masing-masing layar. Buat AC13 memeriksa kalimat hasil render dan pemicu bantuan yang ada.

  Disposition: **accepted.** Fix: T1 and T2 change the formula to "safety FG" and name Base M1,
  the later-month fallback, and the screen exceptions; T2 names the anchor case for FG Forecast
  inactive; T3 separates the FC column from the moved part, adds the fallback, and replaces the
  false Toko and Gudang sentence; T4 and T5 name the Model case and its condition. AC13 lists the
  statements per text, checked on the rendered hint.

- id: F16 · medium · BR1, BR7 · api.md:14
  evidence: Sort memakai batch kandidat sebelum pagination (rm-planning.scope.shared.ts:303–339). Pembacaan nilai memakai ID halaman (rm-forecast.read.shared.ts:511–514,600–610). Dengan fixture AC9c, override M menjadi 0, RM lain tetap 230, dan take 2, batch sort melihat M dan memberi N nilai 270. Halaman berisi N dan RM 230 tanpa anggota grup. Pembacaan halaman memberi N nilai 200, sehingga urutan desc terlihat sebagai 200 lalu 230.
  fix: Pertahankan keputusan Q12. Nyatakan perbedaan konteks antara sort dan pembacaan halaman serta hasil yang diharapkan. Tambahkan skenario pagination dari AC9c ke AC19.

  Disposition: **accepted.** The sort calls `loadRmPlanningSource` per batch of candidates
  (`rm-planning.scope.shared.ts:315-317`). Fix: BR7, flow.md, and api.md state the two contexts;
  AC19 b records the expected order and values; README Open questions records it as a consequence
  of Q12. The choice itself stays.

- id: F17 · low · BR2, D09 · flow.md:23
  Disposition: **accepted** (fixed: grouping and the missing safety row on the first branch).
- id: F18 · low · BR2, T11 · README.md:210
  Disposition: **accepted** (fixed: AB2 names % sistem 35 and the non-positive sum).
- id: F19 · low · DS-W02 · ui.md:123
  Disposition: **accepted.** T5 moves out of the parentheses: the hint becomes two sentences in
  `material-summary.tsx`. T4 wraps; it keeps "=" for the formula style of the `AVG_SALES` caption.
- id: F20 · low · - · README.md:46
  Disposition: **accepted** (fixed: `enums.ts:60`).

Fixed from round 1 (reviewer): F1, F2, F8, F12–F15 fixed; F3–F7, F9–F11 partly fixed (closed in this batch).

Coverage (reviewer): AGENTS.md, the r1 report, the full delta of the five rm-model-safety docs, the
two fg-safety-stock rows, and the PRD row; catalogs, DS-W01–W05, UX writing; AC1–AC19 recomputed.
Limitations (reviewer): static DESIGN review; plan not opened; no tests, gates, or browser.

## Candidate lessons

- A per-read membership (Q12) makes a sorted page read twice with different contexts. A design that
  keeps a per-read rule must check every two-pass read: sort, then page (F16).
- An overflow guard claim must name the conversion function of each read path (F10).
