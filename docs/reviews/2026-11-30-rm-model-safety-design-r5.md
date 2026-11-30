# DESIGN review r5 (cap) — rm-model-safety

- Reviewed commit: `f4b0e4a7f`; delta `1da738780..f4b0e4a7f -- docs/modules docs/prd`
- Reviewer: Codex CLI 0.172.0 through Orca 1.4.283 `worker-start` (dispatch `ctx_07c974555fe6`), model `gpt-6.2-sol`, effort `high`
- Review worktree: `mackerel-review`, detached at `f4b0e4a7f`; `git status --short` empty before and after in both worktrees
- Author: Claude Code, `claude-opus-5-5`
- Verdict: REVISE (2 medium, 2 low). This is the cap round (5, Full). Every accepted finding is
  fixed below, so one `fix-only` round r6 may close the loop (`review-loop.md` step 7). A high or
  medium finding in r6 goes to the user.

## Reviewer reply (verbatim) and dispositions

Verdict: REVISE
Summary: [Certain] Pada f4b0e4a7f, AC19b menghasilkan urutan M 270, T 230, A 135, dengan Safety Stock M 27. T1–T3 masih memberi hasil yang salah pada beberapa kondisi, dan catatan sort salah menunjuk pemilik suplai Prodev.

- id: F11 · medium · BR1, BR2, BR3, BR4, BR8, BR10 · ui.md:121
  evidence: T1 menghitung S pada bulan pertama lalu memakai S untuk pengurangan M1. Kalimat “Tanpa Safety Stock FC, safety FG bernilai 0” hanya membatasi hasil safety dan tidak membatasi pengurangan. Dengan data AC1 tanpa baris FC, BR2 memberi S = 0 dan M1 tetap 300. T1 masih dapat dibaca sebagai pengurangan 80 hingga M1 menjadi 220. Kalimat nol juga tidak membatasi diri pada FG reguler. Anggota AC9c tanpa baris FC tetap mendapat safety 27 dari grup (rm-planning.source.shared.ts:128–136). T2 mewarisi teks ini. T3 di ui.md:123 menyatakan “Forecast M1 Model memuat S”, tetapi pada AC4 Final M1 bisa 0 saat S tetap 80. AC13 (README.md:214) belum menguji kondisi tanpa baris FC dan kondisi Final M1 lebih kecil dari S.
  fix: Batasi perhitungan S pada FG Model reguler dengan baris FC dan pada bulan pertama run. Nyatakan S = 0 tanpa baris tersebut. Tuliskan sumber grup sebagai kasus tersendiri. Di T3, jelaskan S sebagai nilai yang dihitung, lalu tambahkan kedua kasus itu ke AC13.

  Disposition: **accepted.** T1 limits S to a non-member Model FG on the first month with a Safety
  Stock FC row, and says "Selain itu, S bernilai 0". The zero sentence names non-member FG only;
  members get their own sentence. T3 says the RM computes S, S = 0 without a row, and the M1 need
  can be 0 while the safety stays. AC13 names both cases; AC18 c adds the no-row example.

- id: F27 · low · BR7 · api.md:14
  Disposition: **accepted** (fixed: the Prodev supply is of the member RM, `rm-planning.source.shared.ts:231-239`).
- id: F29 · low · BR7 · README.md:92
  Disposition: **accepted** (fixed: "for each RM that both reads hold, both load the same group").

- id: F30 · medium · BR6, BR8, BR10 · ui.md:121
  evidence: Kalimat baru “Safety Stock bahan adalah safety tiap FG dikali resep BOM, lalu dijumlah” juga berlaku pada T2 tanpa batasan untuk baris anchor. Dalam AC19b, FG Y masih dapat memakai resep anchor dengan pengali 1. Rumus itu memberi anchor A safety 27. Backend membuang baris resep anggota ke anchor (rm-planning.source.shared.ts:84–85,104) dan memakai safety anggota yang belum tertutup dibagi yield (anchor-group.calc.utils.ts:43,52). Dengan suplai nol dan konversi 1, safety anchor adalah 13,5 (rm-planning.source.shared.ts:330–332).
  fix: Batasi rumus BOM pada kontribusi yang berasal dari resep. Jelaskan sumber tambahan untuk baris anchor dan masukkan pengecualian itu ke AC13.

  Disposition: **accepted.** Confirmed at `anchor-group.calc.utils.ts:43`, `:52`. T1 says each recipe
  line gives safety FG × recipe, an anchor RM skips member FG lines and adds the uncovered member
  safety divided by yield. README Codebase findings and AC13 name it.

Fixed from round 4 (reviewer): F21, F28 fixed; F11, F27 partly fixed (closed in this batch).

Coverage (reviewer): AGENTS.md, r4, the delta of README, api, ui; T1–T3 and AC13 against BR1–BR4,
AC1, AC4, AC6, AC8, AC17, DS-W01–W05, UX writing; AC19 b recomputed (M 270, T 230, A 135, M safety 27);
group validity, preview 409, horizon.
Limitations (reviewer): static review of the delta and its references.

## Candidate lessons

- A help text that explains a server rule tends to grow one clause per review round. Write it from
  the rule table (each condition and its fallback) in one pass, not from the main case (F11, F30).
