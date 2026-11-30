# DESIGN review r4 — rm-model-safety

- Reviewed commit: `1da738780`; delta `0668c7f5b..1da738780 -- docs/modules docs/prd`
- Reviewer: Codex CLI 0.172.0 through Orca 1.4.283 `worker-start` (dispatch `ctx_ac9b49fb2a78`), model `gpt-6.2-sol`, effort `high`
- Review worktree: `mackerel-review`, detached at `1da738780`; `git status --short` empty before and after in both worktrees
- Author: Claude Code, `claude-opus-5-5`
- Verdict: REVISE (3 medium, 1 low)

## Reviewer reply (verbatim) and dispositions

Verdict: REVISE
Summary: [Certain] SHA 1da738780 cocok dengan delta. T1–T3 masih mencampur pengurangan M1 dengan pembulatan Safety Stock. AC19b belum menetapkan urutan yang dapat diuji, dan klaim pengurutan gagal untuk anchor dengan suplai Prodev di M3.

- id: F11 · medium · BR1, BR2, BR3, BR4, BR8, BR10 · ui.md:121
  evidence: T1 membulatkan bagian safety sebelum menyebut pengurangan oleh "bagian itu". T2 dan AC13 (README.md:211) mengulangnya. Pada AC17, S = 0,5 dan Final = 10. BR3 mengurangi 0,5 sebelum alokasi, sehingga kebutuhan M1 dibulatkan menjadi 10. Jika bagian yang sudah dibulatkan (1) dikurangi, kebutuhan menjadi 9. Keduanya memberi Safety Stock 1. T3 (ui.md:123) menghilangkan batas nol pada S dan mengklaim bagian itu menjadi Safety Stock RM. Pada AC8, rumus teks memberi −30, sedangkan S dan Safety Stock sama-sama 0. Pada AC1, S = 80 FG dan Safety Stock RM = 160 karena resep 2. T2 juga mewariskan klaim bahwa FG tanpa baris Safety Stock FC memberi 0. Anggota grup bisa memberi 27 tanpa baris tersebut karena rm-planning.source.shared.ts:128–136 menghitung safety grup dari forecast. Pada FG Forecast nonaktif, resep FG nonanggota yang memakai RM anchor memakai sumber AVG_SALES (recipe-bom.shared.ts:45–54,165–172; rm-forecast.read.shared.ts:658–660).
  fix: Selaraskan T1–T3 dan AC13 dengan BR1–BR4. Jelaskan bahwa Final M1 dikurangi S sebelum pembulatan dan alokasi stok. Bulatkan S hanya untuk baris safety, lalu gunakan resep untuk konversi ke RM. Nyatakan pengecualian grup dan sumber saat FG Forecast nonaktif pada teks yang berlaku untuk mode tersebut.

  Disposition: **accepted.** T1 names S with "minimal 0", subtracts the unrounded S from Final M1
  before the FG stock allocation, rounds S only for the safety FG, and converts with the recipe.
  The "without FC gives 0" sentence now follows the member sentence that overrides it. T1 names
  both FG Forecast inactive sources; T2 reuses T1. T3 adds "minimal 0", the recipe conversion,
  the inactive mode, and the member exception. AC13 lists the same statements.

- id: F21 · medium · BR7, BR8 · README.md:217
  evidence: Grup AC9c kini valid. Pada M, faktor resep 1 dan horizon 1 memberi kebutuhan M1 270 dan safety 27. Di Komposisi bahan, baris M memberi 200 dan 70. AC19b hanya menetapkan take=1 dan menyebut M muncul "on the page that the sort ranks it on". Nilai kedua bahan lain dan posisi M belum ditetapkan. Pemeriksaan itu dapat lulus dengan urutan salah selama M akhirnya muncul.
  fix: Tetapkan kandidat, sortBy, sortOrder, dan hasil tiap halaman. Contoh dengan tanpa suplai atau override, yield 2, konversi anchor 1, dan pesaing T dengan kebutuhan 230. Harapkan M 270, lalu T 230, lalu A 135 dengan take=1. Periksa planning.safety_stock M = 27.

  Disposition: **accepted.** AC19 b takes the reviewer's fixture and expected pages.

- id: F27 · medium · BR7 · api.md:14
  evidence: Urutan diklaim mengikuti need_produce yang tampil. Sort memakai horizon 2 (rm-planning.scope.shared.ts:315–326), sedangkan baris hasil memakai horizon permintaan (rm-forecast.read.shared.ts:600–610). Kebutuhan anchor memperhitungkan suplai selesai Prodev dalam horizon itu (rm-planning.source.shared.ts:277–289; rm-open-po.shared.ts:131–145). Dengan kebutuhan M1 anggota 270, stok dan suplai lain 0, yield dan konversi 1, serta suplai Prodev selesai 100 pada M3, sort memberi A 270 dan halaman horizon 4 memberi A 170. A masih diurutkan sebelum T dengan 230 pada sort desc tanpa filter grup, walau keduanya membaca grup G yang sama.
  fix: Dokumentasikan horizon sort dan batas kesesuaiannya dengan nilai halaman. Pertahankan Q12. Catat penyelarasan horizon sebagai perubahan terpisah jika diperlukan.

  Disposition: **accepted.** Confirmed: the sort reads with `horizon: 2` (`rm-planning.scope.shared.ts:317`).
  The gap exists before this change. README Codebase findings, api.md, and Open questions record
  it as a separate change; this design keeps it.

- id: F28 · low · - · README.md:84
  Disposition: **accepted** (fixed: the anchor line is optional; only `loadValidAnchorGroups` drops an
  invalid group; the preview answers 409, `anchor-group.service.ts:165-167`).

Fixed from round 3 (reviewer): F3, F6, F22–F26 fixed; F11, F21 partly fixed (closed in this batch).

Coverage (reviewer): AGENTS.md, earlier dispositions, the delta of README, api, flow, ui; group
validity, preview, export, sort, BOM conversion, help triggers; AC9 c, AC13, AC15, AC19 b recomputed;
T1, T2, T3, T5 against DS-W01–W05 and UX writing. AC15 matched (440 from 600, Safety Stock 160 from 0).
Limitations (reviewer): static review of the delta; plan, tests, gates, and browser out of scope.

## Candidate lessons

- A help text that explains a formula must follow the order of the formula: subtract, then round,
  then convert. A text that names the rounded value first states a wrong number (F11).
