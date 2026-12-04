# DESIGN review c4b, round 3 (delta)

Reviewed commit: 2269f8bd9c967355eab8e74a7aa7d7fc95c7aeae · Reviewer: codex-cli 0.172.0, gpt-6.2-sol, effort high, read-only · Author: claude-opus-5.5 with forks

## Reviewer reply

Verdict: REVISE
Summary: [Certain] T4 kini menempatkan renderer yang diimpor hook di root fitur, dan pengecualian `@media print` tetap tercantum. Aturan migrasi CSS masih perlu menyatakan bahwa pemicunya berlaku untuk setiap builder.

Findings:

- id: F1
  severity: medium
  rule: DS-P01
  path: .agents/skills/print-report/references/frontend.md:79
  evidence: Aturan lama menyebut “Move a builder when you touch it for a feature change” di `0387f9325:.agents/skills/print-report/references/implementations.md:21`. Frasa baru “touches them” dan “move them” membuat kewajiban migrasi ambigu saat perubahan fitur hanya menyentuh satu builder.
  fix: Gunakan bentuk tunggal. “When a feature change touches a listed legacy builder, move that builder to the shared builders.”
- id: F2
  severity: low
  rule: DS-P01
  path: .agents/skills/print-report/references/implementations.md:21
  evidence: Aturan migrasi saat perubahan fitur menyentuh builder kini ada di sini dan di `frontend.md:79`. Butir 1 pada Design menetapkan satu pemilik untuk setiap aturan.
  fix: Ganti kalimat migrasi di baris ini dengan rujukan `./frontend.md` → Print layout rules. Pertahankan daftar builder dan catatan drift.
- id: F3
  severity: low
  rule: FA04
  path: .agents/skills/print-report/references/implementations.md:24
  evidence: Jalur `frontend-dev-flow/references/rules.md` tidak dapat diikuti dari direktori file ini. FA04 ada di `.agents/skills/frontend-dev-flow/references/rules.md:48`.
  fix: Gunakan `../../frontend-dev-flow/references/rules.md` → FA04.
- id: F4
  severity: low
  rule: "-"
  path: .agents/skills/print-report/references/frontend.md:64
  evidence: Instruksi penempatan pada baris 64–65 dan pemakaian builder pada baris 78 ditulis sebagai pernyataan. `AGENTS.md:67` mewajibkan bentuk perintah untuk instruksi.
  fix: Gunakan bentuk perintah dan pertahankan kondisi tiap jalur. Gunakan “Use the shared builders for new prints” pada baris 78.

Coverage: Delta c4b dari `ae2a8a740` ke `2269f8bd9` dan kelima disposisi ronde 2. Saya memeriksa `print-report/SKILL.md`, bagian Renderer dan Print layout rules di `frontend.md`, tabel Drift di `implementations.md`, serta memastikan `backend.md` tidak berubah. Rujukan yang diperiksa mencakup Brief, Design, Decisions, dan Ledger pada plan mini, audit §B C1–C30, Writing standard, flow §2.0 dan §7, FA04, FA09, L191, DS-P01, dan contoh hook di `table-report-core.md`.

Limitations: `team:whoami` gagal membaca `origin/main`. Bukti untuk review tersedia secara lokal. Pemeriksaan berlangsung baca-saja tanpa tes atau gate, sesuai permintaan.

## Dispositions

F1: accepted — `print-report/references/frontend.md` uses the singular rule: "When a feature change touches a listed legacy builder, move that builder to the shared builders."
F2: accepted — `print-report/references/implementations.md` keeps the builder list and drift note, and points to `./frontend.md` → Print layout rules for the migration rule.
F3: accepted — the FA04 link reads `../../frontend-dev-flow/references/rules.md`.
F4: accepted — `frontend.md` placement lines and the builder line use command form ("Put …", "Use the shared builders for new prints").
