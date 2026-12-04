# DESIGN review c7a, round 5 (delta)

Reviewed commit: fa367975827df8b7ec9a51cb9636786ddb228ca9 · Reviewer: codex-cli 0.172.0, gpt-6.2-sol, effort high, read-only · Author: claude-opus-5.5 with forks

## Reviewer reply

Verdict: REVISE
Summary: [Certain] F1 dan F3 putaran 4 sudah diperbaiki. Perbaikan F2 sudah mengarahkan write S11 ke FS12, tetapi membatasi penanganan FF06 pada write lain sehingga kegagalan S11 yang terkonfirmasi kehilangan panduan penanganannya.

Findings:
- id: F1
  severity: medium
  rule: FF06, FS12
  path: .agents/skills/frontend-forms/references/server-errors-and-dialogs.md:32
  evidence: Frasa `the fallback below is for other writes` mengecualikan write S11 dari contoh `handleApiFormError`. `client.md:354` menggolongkan 422 dengan body sebagai kegagalan terkonfirmasi pada percobaan awal. FF06 di `frontend-dev-flow/references/rules.md:94` tetap mewajibkan pemetaan `details` ke field. BR11 di `docs/plans/2026-11-25-mutation-outcome-states.md:155` juga mempertahankan pesan pada field untuk kegagalan terkonfirmasi.
  fix: Arahkan write S11 ke `Mutation outcome states` sebelum memilih penanganan error. Nyatakan bahwa contoh dan tabel FF06 juga berlaku setelah outcome layer menetapkan kegagalan terkonfirmasi. Arahkan hasil yang masih belum pasti ke DS-M07.

Coverage: Delta c7a `06bfcea..fa36797` pada `frontend-forms/SKILL.md` dan `references/server-errors-and-dialogs.md`, ketiga disposisi putaran 4, Brief, Design, Decisions, dan Ledger pada plan mini, serta audit §B C1–C30. Pemeriksaan silang mencakup Writing standard, flow §2.0 dan §7, `Forms in dialogs`, `Mutation outcome states`, FF06, FS12, DS-M07, dan BR11.
Limitations: `team:whoami` tidak dapat membaca `origin/main`. Bukti lokal cukup untuk review delta. Tes dan gate tidak dijalankan sesuai permintaan.

## Dispositions

F1: accepted — `server-errors-and-dialogs.md`: an S11 write applies Mutation outcome states first; a confirmed failure then uses the example and the FF06 table; an uncertain outcome follows DS-M07.
