# DESIGN review c7b, round 2 (delta)

Reviewed commit: ae2a8a740eb151cce0ae3f8265bdab60a6f3e8f0 · Reviewer: codex-cli 0.172.0, gpt-6.2-sol, effort high, read-only · Author: claude-opus-5.5 with forks

## Reviewer reply

Verdict: REVISE
Summary: [Certain] Lima temuan yang diterima pada ronde 1 sudah diperbaiki. Jalur referensi pada F5 sudah benar, tetapi panduan barunya menyebut status form yang keliru. Delta juga menambah ringkasan siklus kunci yang bertentangan dengan FS10.

Findings:
- id: F1
  severity: medium
  rule: FS12, DS-M07
  path: .agents/skills/frontend-dev-flow/references/anti-patterns.md:46
  evidence: Baris baru menyebut “read-only while saving”. `rules.md:132` membedakan status `saving` dan `uncertain`. `docs/DESIGN.md:674–675` mewajibkan form tetap read-only ketika hasil simpan belum pasti.
  fix: Gunakan frasa “while the outcome is uncertain” dan pertahankan rujukan ke DS-M07.
- id: F2
  severity: medium
  rule: FS10, FS12
  path: .agents/skills/frontend-dev-flow/references/anti-patterns.md:45
  evidence: “One key per dialog open or form session” membolehkan satu kunci dipakai sepanjang sesi form. `frontend-api-client/references/client.md:331–339` mewajibkan kunci baru setelah sukses atau ketika payload berubah, dengan pengecualian saat hasil belum pasti. Kunci lama dapat membuat entri kedua dengan payload yang sama menerima hasil entri pertama.
  fix: Ganti ringkasan siklus kunci dengan rujukan ke bagian `Idempotency key (FS10)` di `client.md`.
- id: F3
  severity: low
  rule: C6
  path: .agents/skills/frontend-dev-flow/references/architecture.md:20
  evidence: Kalimat baru mengulang kontrak satu endpoint offset untuk ketiga mode. Pemilik yang dicatat dalam disposisi c6 ronde 1 sudah memuat aturan itu di `frontend-route/references/list-modes.md:13–14`.
  fix: Ganti kalimat tentang endpoint dengan rujukan ke `list-modes.md`. Pertahankan rujukan ke `One core, three modes`.
- id: F4
  severity: low
  rule: C6
  path: .agents/skills/frontend-dev-flow/references/architecture.md:20
  evidence: Delta menghapus keterangan bahwa picker dapat memakai `infiniteQueryOptions`. `client.md:280–292` hanya menjelaskan picker satu halaman. Contoh query di `client.md:294–306` tidak menyebut bahwa `useActiveChannels` memakai query itu untuk opsi picker, seperti terlihat di `apps/web/src/features/inventory/issuance/fg/use.issuance.ts:94–107`.
  fix: Catat contoh picker `useActiveChannels` di bagian `Option lists and pickers` pada `client.md`. Rujuk contoh query yang sudah ada di bagian `Infinite query`.

Coverage: Delta c7b ronde 2 pada `ae2a8a740eb151cce0ae3f8265bdab60a6f3e8f0`, termasuk keempat file yang berubah dan seluruh disposisi ronde 1. Saya memeriksa Brief, Design, Decisions, dan Ledger pada plan mini, audit §B C1–C30, Writing standard, serta bagian terkait pada `AGENTS.md`, `docs/ai-development-flow.md`, `docs/DESIGN.md`, `docs/design.rules.json`, dan referensi pemilik aturan.

Limitations: Pemeriksaan terbatas pada c7b dan sumber yang diperlukan untuk menelusuri aturannya. Tes dan gate tidak dijalankan sesuai instruksi.

## Dispositions

F1: accepted — `anti-patterns.md` reads "the form stays read-only while the outcome is uncertain (DS-M07)".
F2: accepted — `anti-patterns.md` "Idempotency key made once per page" now points to `client.md` → Idempotency key (FS10) instead of a short lifecycle summary.
F3: accepted — `architecture.md` row 10 points to `frontend-route/references/list-modes.md` for the endpoint contract.
F4: accepted — `client.md` → Option lists and pickers notes that a multi-page picker list loads every page (`useActiveChannels`, `channelQueries.all`, § Infinite query) and that a list screen never does this.
