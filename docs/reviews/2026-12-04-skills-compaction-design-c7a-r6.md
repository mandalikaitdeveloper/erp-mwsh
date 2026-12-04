# DESIGN review c7a, round 6 (delta)

Reviewed commit: 12d5492984ac79c06749caf3dbd3f60c678c3fb1 · Reviewer: codex-cli 0.172.0, gpt-6.2-sol, effort high, read-only · Author: claude-opus-5.5 with forks

## Reviewer reply

Verdict: REVISE
Summary: [Certain] Perbaikan ronde 5 sudah mengembalikan pemetaan 422 terkonfirmasi ke field. Rujukan baru ke tabel FF06 masih memberi arahan yang bertentangan untuk respons 5xx terkonfirmasi dan 409 `STALE_VERSION`.

Findings:

- id: F1
  severity: medium
  rule: FF06, FS12
  path: .agents/skills/frontend-forms/references/server-errors-and-dialogs.md:32
  evidence: Baris 32 mengarahkan kegagalan S11 terkonfirmasi ke tabel FF06. Baris 50 mengarahkan semua 5xx S11 kembali ke outcome layer. `client.md:354` dan AC5 menetapkan bahwa respons awal 5xx dengan kode domain selain `INTERNAL_SERVER_ERROR` adalah kegagalan terkonfirmasi.
  fix: Batasi rujukan pada baris 50 ke tahap klasifikasi. Nyatakan bahwa penanganan FF06 berlaku setelah outcome layer mengonfirmasi kegagalan.
- id: F2
  severity: medium
  rule: FF06, BR11
  path: .agents/skills/frontend-forms/references/server-errors-and-dialogs.md:32
  evidence: Arahan baru mencakup semua kegagalan S11 terkonfirmasi. Contoh pada baris 36–40 dan tabel pada baris 48 mengarahkan 409 ke toast. BR11 pada `docs/plans/2026-11-25-mutation-outcome-states.md:155` menetapkan pesan khusus untuk `STALE_VERSION` pada formulir pengiriman.
  fix: Terapkan penanganan khusus per operasi sebelum memakai contoh dan tabel FF06 sebagai penanganan umum.
- id: F3
  severity: low
  rule: DS-M07
  path: .agents/skills/frontend-forms/references/server-errors-and-dialogs.md:33
  evidence: Tanda titik dua setelah `follow DS-M07 instead` membuat blok berikutnya tampak sebagai contoh DS-M07. Blok itu menampilkan error pada field atau toast. DS-M07 menetapkan peringatan `Alert` untuk hasil yang belum pasti.
  fix: Akhiri instruksi DS-M07 dengan titik. Letakkan kalimat yang memperkenalkan contoh FF06 tepat sebelum blok kode.

Coverage: Delta c7a `fa367975..12d54929`, disposisi ronde 5, Brief, Design, Decisions, dan Ledger pada plan mini, serta audit §B C1–C30. Pemeriksaan silang mencakup Writing standard, flow §2.0 dan §7, S11, FF06, FS12, DS-M07, BR11, dan AC5.

Limitations: `team:whoami` gagal membaca `origin/main`. Bukti lokal cukup untuk review delta. Tes dan gate tidak dijalankan sesuai permintaan.

## Dispositions

F1: accepted — the table's 5xx row says the outcome layer classifies an S11 write first; the FF06 handling applies after it confirms a failure.
F2: accepted — the intro applies the operation's own handling first (for example the form's `STALE_VERSION` message), then the FF06 fallback.
F3: accepted — the DS-M07 sentence ends with a period; "The FF06 fallback:" introduces the code block.
