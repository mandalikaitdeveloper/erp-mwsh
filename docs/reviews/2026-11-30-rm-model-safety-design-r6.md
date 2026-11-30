# DESIGN review r6 (scope: fix-only) — rm-model-safety

- Reviewed commit: `67c4b74b4`; delta `f4b0e4a7f..67c4b74b4 -- docs/modules docs/prd`
- Reviewer: Codex CLI 0.172.0 through Orca 1.4.283 `worker-start` (dispatch `ctx_e6b7df0dcb55`), model `gpt-6.2-sol`, effort `high`
- Review worktree: `mackerel-review`, detached at `67c4b74b4`; `git status --short` empty before and after in both worktrees
- Author: Claude Code, `claude-opus-5-5`
- Verdict: REVISE (2 medium). Per `review-loop.md` step 7, a medium finding in the fix-only round
  goes to the user, not to another round. Status: **waiting for the user decision.**

## Reviewer reply (verbatim)

Verdict: REVISE
Summary: [Certain] Delta 67c4b74b4 memperbaiki atribusi suplai Prodev dan klaim grup pada dua pembacaan. Batas penerapan S dan rumus Safety Stock anchor masih menyisakan dua temuan medium.

- id: F11
  severity: medium
  rule: BR1–BR4, BR8, BR10
  path: docs/modules/forecast/rm-model-safety/ui.md:121
  evidence: T1/T2 menulis "Untuk FG Model bukan anggota grup anchor" sebelum menghitung S dan mengurangi Final M1. FG Others dengan baris Model dan Safety Stock FC pada bulan pertama memenuhi teks itu, padahal BR1 dan AC9b mempertahankan M1. Kalimat "FG bukan anggota tanpa baris Safety Stock FC memberi 0" juga mencakup mode nonaktif, yang bisa memberi safety 145 dari pengeluaran seperti AC10a. T3 di baris 123 menjelaskan pengurangan M1 secara umum dan hanya mengecualikan sumber safety anggota. Pada AC9c, Forecast RM tetap membaca M1 anggota 270. AC13 di README.md:218 masih memuat aturan nol tanpa batas mode.
  fix: Batasi rangkaian S, pengurangan M1, dan fallback nol pada kasus aktif yang ditetapkan BR1–BR4. Nyatakan bahwa FG yang dibaca sebagai anggota mempertahankan M1 utuh. Selaraskan T1–T3 dan AC13 dengan cabang nonaktif serta pengecualian Others.
- id: F30
  severity: medium
  rule: BR6, BR8, BR10
  path: docs/modules/forecast/rm-model-safety/ui.md:121
  evidence: T1/T2 masih menampilkan persamaan Safety Stock total yang hanya menjumlah kontribusi resep. Pada AC9c dengan yield 2, tanpa suplai, dan konversi anchor 2 satuan stok per lembar, kontribusi resep ke anchor 0 dan kontribusi anggota 27 ÷ 2 × 2 = 27 satuan stok. Teks tambahan, temuan codebase di README.md:96–98, dan AC13 berhenti pada pembagian yield, yang baru menghasilkan 13,5 lembar. rm-planning.source.shared.ts:277–289 juga menghitung cakupan Di QC, Open PO, dan penyesuaian Prodev sebelum membagi safety yang belum tertutup, lalu baris 330–332 mengonversinya ke satuan stok.
  fix: Beri label persamaan BOM sebagai kontribusi resep. Jelaskan bahwa anchor menambah sisa safety anggota setelah cakupan suplai, dibagi yield dan dikonversi ke satuan stok. Selaraskan catatan codebase dan AC13.

Fixed from round 5: F11 partly fixed; F27 fixed; F29 fixed; F30 partly fixed.
Coverage (reviewer): delta of README, api, ui at 67c4b74b4 against r5; T1–T3 against BR1–BR4, BR6–BR8,
BR10, AC1, AC4, AC6, AC8, AC9 b–c, AC10 a, AC13, AC17, AC18 c, AC19 b; anchor filter and calculation
code; sort and page reads; DS-W01–W05; ux-writing.md.
Limitations (reviewer): static review of the delta and its references.

## Author assessment (before the user decision)

Both open findings are about help texts T1–T3 and the matching AC13 statements. No business rule,
API, data, or flow finding is open. The two findings are valid: the texts still state the Model case
too broadly (Others, inactive mode, members' M1) and stop the anchor term at the yield division. The
cause across r2–r6 is one approach: the texts try to restate the whole rule table in a tooltip.

## User decision and dispositions

User decision 2026-11-30 (README Clarifications Q13): simplify the tooltips, then one more round r7.

- F11: **accepted.** T1–T3 state only the changed case with its scope (FG Forecast active, a
  regular Model FG, not Others and not an anchor member) and say that every other case keeps its
  rule. AC13 matches.
- F30: **accepted.** The formula is labeled "Kontribusi resep". The anchor sentence names the
  remaining member safety after stock and supply cover, in stock units. README Codebase findings
  names Di QC, Open PO, Prodev supply, yield, and the stock-unit conversion.

## Candidate lessons

- A tooltip must not restate a multi-branch server rule. State the changed case with its scope, and
  say that the other cases keep their rule (r2–r6, F11, F30).
