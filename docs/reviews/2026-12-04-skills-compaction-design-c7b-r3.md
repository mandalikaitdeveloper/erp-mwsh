# DESIGN review c7b, round 3 (delta)

Reviewed commit: 2269f8bd9c967355eab8e74a7aa7d7fc95c7aeae · Reviewer: codex-cli 0.172.0, gpt-6.2-sol, effort high, read-only · Author: claude-opus-5.5 with forks

## Reviewer reply

Verdict: REVISE
Summary: [Certain] Perbaikan ronde 3 memulihkan kondisi read-only dan rujukan untuk siklus kunci serta kontrak endpoint. Pemindahan contoh `useActiveChannels` memperkenalkan kewajiban memuat semua halaman untuk setiap picker yang memiliki lebih dari satu halaman.

Findings:
- id: F1
  severity: medium
  rule: C6
  path: .agents/skills/frontend-api-client/references/client.md:291
  evidence: Teks lama membolehkan `infiniteQueryOptions` untuk picker. Teks baru mewajibkan pemuatan semua halaman. `apps/web/src/features/inventory/rm/components/rm-picker.tsx:72` mengambil 50 hasil pertama. Baris 164–167 meminta pengguna mempersempit pencarian ketika masih ada hasil lain.
  fix: Sajikan `useActiveChannels` sebagai contoh picker yang memuat semua halaman dalam katalog kecil.
- id: F2
  severity: low
  rule: C6
  path: .agents/skills/frontend-api-client/references/client.md:292
  evidence: “A list screen never does this” mencakup pemuatan opsi filter. `apps/web/src/features/inventory/issuance/fg/components/index.tsx:35` memakai `useActiveChannels` pada layar daftar. Baris 213 memasok hasilnya ke filter channel.
  fix: Batasi larangan pada pemuatan otomatis semua baris daftar. Rujuk `frontend-ui/references/data-table.md` → `One core, three modes`.
- id: F3
  severity: low
  rule: C6
  path: .agents/skills/frontend-dev-flow/references/architecture.md:20
  evidence: Rujukan baru menunjuk ke file `list-modes.md` saja. Plan mini Design butir 1 meminta nama file dan bagian. Kontraknya tercantum pada butir pertama di `list-modes.md:13`.
  fix: Beri bagian kontrak endpoint judul yang jelas dan cantumkan judul itu dalam rujukan.
- id: F4
  severity: low
  rule: DS-M07
  path: .agents/skills/frontend-dev-flow/references/anti-patterns.md:46
  evidence: Teks baru mengulang ketentuan read-only saat hasil simpan belum pasti. Ketentuan itu sudah tercantum di `docs/DESIGN.md:674–675`. Plan mini Design butir 1 meminta rujukan untuk salinan aturan.
  fix: Pertahankan rujukan outcome layer. Arahkan ketentuan read-only ke `docs/DESIGN.md` → `DS-M07`.

Coverage: Delta c7b pada `2269f8bd9c967355eab8e74a7aa7d7fc95c7aeae`, empat disposisi ronde 2, bagian Brief, Design, Decisions, dan Ledger pada plan mini, serta audit §B C1–C30. Pemeriksaan mencakup Writing standard, bagian terkait pada `AGENTS.md` dan `docs/ai-development-flow.md`, aturan FS10, FS12, dan DS-M07, serta referensi endpoint, tabel, dan implementasi picker.

Limitations: Pemeriksaan terbatas pada delta c7b dan sumber yang diperlukan untuk memverifikasi perbaikan ronde 2. Tes dan gate tidak dijalankan sesuai instruksi.

## Dispositions

F1: accepted — same fix as c6 F2 in `client.md` Option lists.
F2: accepted — `client.md`: the ban covers auto-loading every row page of a list screen; a screen may load a small catalog for a filter.
F3: accepted — `list-modes.md` has a `## Endpoint contract` heading (and `## Route side per mode`); `architecture.md` points to `list-modes.md` → Endpoint contract.
F4: accepted — `anti-patterns.md`: the read-only condition is a pointer to `docs/DESIGN.md` → DS-M07.
