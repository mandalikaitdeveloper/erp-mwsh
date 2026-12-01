# DESIGN review r7 (scope: fix-only, user-authorized) — rm-model-safety

- Reviewed commit: `474f36c90`; delta `67c4b74b4..474f36c90 -- docs/modules docs/prd`
- Reviewer: Codex CLI 0.172.0 through Orca 1.4.283 `worker-start` (dispatch `ctx_840b09b2f531`), model `gpt-6.2-sol`, effort `high`
- Review worktree: `mackerel-review`, detached at `474f36c90`; `git status --short` empty before and after in both worktrees
- Author: Claude Code, `claude-opus-5-5`
- Verdict: REVISE (2 medium, 1 low). The user authorized this one round (Q13); the open findings
  go to the user again.

## Reviewer reply (verbatim) and dispositions

Verdict: REVISE
Summary: [Certain] Saya memeriksa delta desain pada commit 474f36c90 sesuai Q13. Label kontribusi resep dan satuan stok anchor sudah tepat. Cakupan keanggotaan, penjelasan angka T3, dan catatan cakupan Prodev masih perlu koreksi.

- id: F1 · medium · BR1, BR7, Q12, Q13 · ui.md:123
  evidence: T1–T3 dan AC13 di README.md:219 mengecualikan FG yang merupakan anggota grup anchor. Setelah RM anchor dihapus, grup dapat tetap menyimpan RM anggota, tetapi grup tidak valid menurut docs/modules/forecast/anchor-group/README.md:88. Forecast RM melewati grup itu sehingga FG Model yang tersisa tetap mendapat aturan baru (anchor-group.read.shared.ts:249–253, rm-planning.source.shared.ts:119–127).
  fix: Gunakan cakupan singkat “FG Model biasa selain FG Others, yang tidak dihitung sebagai anggota grup anchor” di T1–T3 dan AC13.

  Disposition: **accepted, fixed with the reviewer's wording.** T1–T3: "FG selain FG Others yang
  tidak dihitung sebagai anggota grup anchor". AC13 and the ui.md intro: "a Model FG other than
  Others that the read does not count as an anchor member".

- id: F2 · medium · BR3, BR4, AC1, AC17 · ui.md:125
  evidence: T3 menyatakan “Kebutuhan M1 bahan dikurangi bagian itu” dan “bagian itu menjadi safety FG”. Pada AC1 kebutuhan RM turun 160 karena BOM mengalikan pengurangan 80 unit FG dengan 2. Pada AC17 pengurang Final M1 tetap 0,5, sedangkan safety FG menjadi 1. AC13 di README.md:219 juga menyatakan kebutuhan M1 turun sebesar bagian itu.
  fix: Nyatakan bahwa kebutuhan M1 bahan memakai Final M1 FG dikurangi bagian safety, minimal 0. Tambahkan bahwa hasil pembulatan bagian itu ke unit FG menjadi safety FG. Selaraskan AC13.

  Disposition: **accepted, fixed with the reviewer's wording.** T1 and T3: "Kebutuhan M1 bahan
  memakai Final M1 FG dikurangi bagian itu, minimal 0." T3 adds "Bagian itu, dibulatkan ke unit FG,
  menjadi safety FG untuk Safety Stock bahan." AC13 matches.

- id: F3 · low · - · README.md:97
  Disposition: **accepted, fixed:** "stock, Di QC, and Open PO, adjusted for Prodev reservations and
  finished supply" (`rm-open-po.shared.ts:131-147`, `rm-planning.source.shared.ts:277-289`).

Fixed from round 6 (reviewer): F11 partly fixed (closed by F1 and F2 above); F30 fixed.
Coverage (reviewer): the delta of README and ui; T1–T3, AC13, Q13 against F11, F30, BR1–BR4, AC1,
AC4, AC8, AC17, AC18 c, Q12; anchor code, Prodev adjustment, DS-W01–W05, ux-writing.md.
Limitations (reviewer): static review of the design delta; keyboard behavior is not implemented yet.
