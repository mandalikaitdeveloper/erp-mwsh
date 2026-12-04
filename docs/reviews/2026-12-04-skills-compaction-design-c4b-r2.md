# DESIGN review c4b, round 2 (delta)

Reviewed commit: ae2a8a740eb151cce0ae3f8265bdab60a6f3e8f0 · Reviewer: codex-cli 0.172.0, gpt-6.2-sol, effort high, read-only · Author: claude-opus-5.5 with forks

## Reviewer reply

Verdict: REVISE
Summary: [Certain] Perbaikan izin cetak, contoh hook host, dan cakupan uji sudah terverifikasi. Baris rencana masih mengarahkan renderer yang diimpor hook ke `components/`, dan aturan CSS baru memperluas cakupan aturan lama.

Findings:

- id: F1
  severity: medium
  rule: FA04, L191
  path: .agents/skills/print-report/SKILL.md:67
  evidence: Baris Renderer kini merujuk FA04, tetapi T4 di baris 95 masih menetapkan `features/<module>/components/<x>-print.ts`. Contoh hook bersama di `table-report-core.md:191` memakai `renderXReport`, sehingga mengikuti kedua contoh menghasilkan impor yang melanggar FA04.
  fix: Selaraskan baris T4 dengan bagian Renderer. Gunakan root fitur untuk renderer yang diimpor hook.
- id: F2
  severity: medium
  rule: DS-P01
  path: .agents/skills/print-report/references/frontend.md:77
  evidence: Kalimat “A feature print keeps no CSS of its own” menambah larangan untuk semua cetakan fitur. Aturan lama di `0387f9325:.agents/skills/print-report/references/implementations.md:21`–`:22` membahas tiga builder tertentu. `docs/DESIGN.md:851`–`:854` juga tetap mencantumkan pengecualian warna untuk `@media print`.
  fix: Batasi aturan yang dipindahkan pada CSS builder yang tercakup dalam aturan lama. Pertahankan kondisi migrasi saat builder disentuh untuk perubahan fitur.
- id: F3
  severity: low
  rule: DS-P01
  path: .agents/skills/print-report/references/implementations.md:21
  evidence: Rujukan `references/frontend.md` dari file ini mengarah ke `references/references/frontend.md`, yang tidak ada. Bagian Print layout rules ada di file sebelah, `frontend.md:73`.
  fix: Gunakan `./frontend.md` → Print layout rules.
- id: F4
  severity: low
  rule: "-"
  path: .agents/skills/print-report/references/frontend.md:64
  evidence: Satu butir memuat dua instruksi penempatan renderer. `AGENTS.md:67` menetapkan satu instruksi per kalimat.
  fix: Tulis satu kalimat per kondisi penempatan. Rujuk FA09 dalam kalimat terpisah.
- id: F5
  severity: low
  rule: FA04
  path: .agents/skills/print-report/references/implementations.md:24
  evidence: Baris drift supplier yang baru mengulang aturan lokasi renderer dari `frontend-dev-flow/references/rules.md:48`. Design 1 pada plan mini menetapkan satu pemilik dan rujukan untuk setiap salinan.
  fix: Pertahankan catatan impor lama supplier dan rujuk FA04 untuk lokasi renderer.

Coverage: Delta c4b putaran 2 pada `ae2a8a740eb151cce0ae3f8265bdab60a6f3e8f0`, empat file `print-report`, dan tujuh disposisi putaran 1. Pemeriksaan mencakup Brief, Design, Decisions, dan Ledger pada plan mini, audit §B C1–C30, Writing standard, flow §2.0, §6.2, dan §7, serta aturan dan implementasi yang dirujuk.

Limitations: `team:whoami` gagal membaca `origin/main`. Bukti review tersedia secara lokal. Pemeriksaan berlangsung baca-saja tanpa menjalankan tes atau gate.

## Dispositions

F1: accepted — `print-report/SKILL.md` T4 files list `features/<module>/<x>-print.ts` (hook import, FA04), matching the Renderer row.
F2: accepted — `frontend.md` Print layout rules: new prints use the shared CSS builders; the three legacy builders keep their CSS until a feature change touches them (the old condition); the `@media print` exception is unchanged.
F3: accepted — `implementations.md` pointer reads `./frontend.md` → Print layout rules.
F4: accepted — renderer placement split into one sentence per condition, FA09 in its own sentence.
F5: accepted — supplier drift row keeps the legacy import note and points to FA04 in `frontend-dev-flow/references/rules.md`.
