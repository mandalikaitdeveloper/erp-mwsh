# DESIGN review r3 — rm-model-safety

- Reviewed commit: `0668c7f5b`; delta `8d7428727..0668c7f5b -- docs/modules docs/prd`
- Reviewer: Codex CLI 0.172.0 through Orca 1.4.283 `worker-start` (dispatch `ctx_dc5847874734`), model `gpt-6.2-sol`, effort `high`
- Review worktree: `mackerel-review`, detached at `0668c7f5b`; `git status --short` empty before and after in both worktrees
- Author: Claude Code, `claude-opus-5-5`
- Verdict: REVISE (5 medium, 4 low)

## Reviewer reply (verbatim) and dispositions

Verdict: REVISE
Summary: [Certain] SHA 0668c7f5b cocok dengan delta. AC9c dan AC19b bergantung pada grup anchor yang ditolak oleh validasi saat ini. Inventaris preview dan ekspor, fixture AC15, serta beberapa teks bantuan masih perlu dikoreksi.

- id: F3 · medium · BR7, H06 · api.md:22
  evidence: Baris preview memasukkan anchor.sheets dan anchor.packs sebagai nilai yang berubah akibat FG nonanggota. rm-planning.source.shared.ts:324–347 menambahkan kebutuhan nonanggota hanya ke monthlyExact. anchor-group.read.shared.ts:185–192 membaca sheets dan packs dari kebutuhan anggota, serta stock_unit_need dari monthly.
  fix: Catat stock_unit_need sebagai nilai preview yang berubah akibat FG nonanggota. Tempatkan sheets dan packs sebagai konteks keluaran preview yang tetap.

  Disposition: **accepted.** `monthlyExact` adds `own.monthly` only (`rm-planning.source.shared.ts:330`).
  api.md now names `stock_unit_need` as the changed value and `sheets`, `packs` as unchanged.

- id: F6 · medium · H06 · api.md:17
  evidence: rm-forecast.service.ts:102–112 juga mengekspor RECOMMENDATION_QUANTITY dari baris RM. Dengan AC6, suplai 0, dan bulan lain 0, rekomendasi berubah dari 300 menjadi 440. NEED_PURCHASE dihitung dari M1 sekali per RM dan disalin ke tiap baris bulan.
  fix: Tambahkan RECOMMENDATION_QUANTITY ke inventaris ekspor default dan jelaskan sumber M1 dari NEED_PURCHASE.

  Disposition: **accepted.** api.md adds `RECOMMENDATION_QUANTITY` and the source of `NEED_PURCHASE`.

- id: F11 · medium · BR2, BR4, BR8, BR10, FU08 · ui.md:121
  evidence: T1 dan T2 menghilangkan batas nol dari rumus bantuan. Pada AC8, 200 × (35 − 50)% menghasilkan −30, sedangkan BR2 menghasilkan 0. T3 menjanjikan pemindahan utuh dan angka berbeda saat % Safety manual bukan 0. Pada AC4, Final 50 hanya bisa berkurang 50, sementara safety tetap 80. Pada Base 200 dengan % sistem 35 dan % manual 0,01, nilai 70,02 dibulatkan ke 70, sama dengan Safety Stock FC 70. T3 juga menggeneralisasi perpindahan untuk anggota grup anchor, yang mengikuti BR8.
  fix: Selaraskan T1–T3 dan pemeriksaan AC13 dengan batas nol, pembulatan, dan lingkup BR1. Jelaskan bahwa dua angka dapat berbeda dan hindari janji bahwa seluruh safety selalu dipindahkan dari Final.

  Disposition: **accepted.** T1 and T2 add "minimal 0" and the rounding, and say the M1 need drops
  by the part, at least 0. T3 says the RM value "bisa berbeda", drops "pindah" and "tetap dihitung
  sekali", and names the anchor exception. AC13 lists the same statements.

- id: F21 · medium · BR7, BR8, T11 · README.md:201
  evidence: AC9c menempatkan FG Y di grup G yang valid sambil menambahkan RM N di luar grup ke resep Y. anchor-group.read.shared.ts:50–55 menandai resep itu tidak valid, dan :249–253 membuang grup dari pembacaan. Angka 270 dan 27 benar untuk jalur anggota dengan horizon 1, tetapi jalur itu tidak terjadi pada fixture ini. Pada RM N, pembacaan baru menjadi 200 dan 70 walau M ikut diminta. Maka pada AC19b di :211, T dengan 230 diurutkan sebelum N dengan 200.
  fix: Pakai grup valid untuk membandingkan baris anggota RM M dengan Komposisi bahan untuk FG Y. Pertahankan Q12. Ganti klaim perubahan urutan di AC19b dan Open questions dengan skenario yang memakai data valid dan bisa dibuktikan.

  Disposition: **accepted.** Confirmed at `anchor-group.read.shared.ts:50-55` and `:249-253`. A member
  FG of a valid group has lines only on its member RM and the anchor RM, so every RM planning read
  that reaches a member line loads the group. This also voids the r1 F2 scenario "a member FG that
  uses an RM outside the group" and the r2 F16 scenario. Fix: AC9 c uses a valid group and compares
  the member read with Komposisi bahan; AC19 b checks that sort and page agree; the Open question
  on sort and page is removed; README Codebase findings and flow.md state the validity rule.

- id: F22 · medium · BR7 · README.md:207
  evidence: Ketiadaan forecast anggota pada November hanya menjamin kontribusi kebutuhan anggota M1 nol. rm-planning.source.shared.ts:198–209,283–291,330–336 memasukkan safety anggota dari horizon cakupan. Dengan M1 anggota kosong, M2 100, horizon 2, safety grup 10%, suplai 0, serta pengali resep, yield, dan stock per unit masing-masing 1, safety anggota menambah 5. planning.safety_stock untuk R adalah 165 sesudah dan 5 sebelum.
  fix: Tetapkan kebutuhan anggota nol sepanjang horizon cakupan. Dengan kontribusi anggota nol, 440 dan 160 untuk R sesuai dengan AC1.

  Disposition: **accepted.** AC15 sets no member forecast rows in any month of the cover horizon.

- id: F23 · low · BR7 · README.md:84
  Disposition: **accepted** (fixed: batches of at most 1,000, `rm-planning.scope.shared.ts:315-320`, `:338-339`; flow.md aligned).
- id: F24 · low · DS-W02 · README.md:205
  Disposition: **accepted** (fixed: T4 is checked in the cell; T1–T3 and T5 through their trigger, keyboard reachable).
- id: F25 · low · DS-W02, UX writing · ui.md:125
  Disposition: **accepted** (fixed: `bomSafetySummary` returns the whole hint per source; no template around it).
- id: F26 · low · D07, H06 · README.md:88
  Disposition: **accepted** (fixed: Recipe cites `convertBomAmount`, materials cites `bomPeriodToAmount` and `bomValueToAmount` at `materials.service.ts:99-105`).

Fixed from round 2 (reviewer): F4, F5, F7, F10, F17–F20 fixed; F3, F6, F9, F11, F16 partly fixed (closed in this batch).

Coverage (reviewer): AGENTS.md, r1 and r2, the delta of the five docs, rule catalogs, DS-W01–W05,
UX writing; read and render paths; AC5, AC9 c, AC12, AC15, AC18 b, AC19 b recomputed; T1–T5.
Limitations (reviewer): static DESIGN review of the delta; plan, tests, gates, and browser out of scope.

## Candidate lessons

- Before a design writes a fixture for a validated entity (an anchor group), read its validity
  rules. A fixture that the validator rejects makes the example and its conclusion void (F21).
