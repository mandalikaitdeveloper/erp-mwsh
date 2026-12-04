# DESIGN review c7b, round 1

Reviewed commit: 9826d9023678392a87af502f8c237de577b16a38 · Reviewer: codex-cli 0.172.0, gpt-6.2-sol, effort high, read-only · Author: claude-opus-5.5 with forks

Slice files:

- .agents/skills/frontend-design/SKILL.md
- .agents/skills/frontend-design/references/floorplans.md
- .agents/skills/frontend-design/references/list-and-table.md
- .agents/skills/frontend-dev-flow/SKILL.md
- .agents/skills/frontend-dev-flow/references/anti-patterns.md
- .agents/skills/frontend-dev-flow/references/architecture.md
- .agents/skills/frontend-dev-flow/references/rules.md

## Reviewer reply

Verdict: REVISE
Summary: [Certain] Diff c7b mempersempit kriteria pemilihan wizard dan menghilangkan tujuan navigasi yang diwajibkan dari Trash. Sitasi L191 dan L195 tetap utuh di pemilik barunya.

Findings:
- id: F1
  severity: medium
  rule: DS-B06
  path: .agents/skills/frontend-design/references/list-and-table.md:59
  evidence: Versi dasar baris 60 mewajibkan navigasi kembali ke daftar aktif. `docs/DESIGN.md:647` dan `docs/design.rules.json:484` hanya menyebut “view navigation” tanpa menentukan tujuan.
  fix: Nyatakan di DS-B06 bahwa pengguna harus bisa kembali dari Trash ke daftar aktif. Samakan teksnya di `docs/design.rules.json`.
- id: F2
  severity: medium
  rule: DS-F05
  path: .agents/skills/frontend-design/SKILL.md:63
  evidence: Tabel lama pada baris 63 memilih wizard untuk tugas panjang atau tidak familier dengan 3–8 langkah berurutan. Tabel pengganti di `references/floorplans.md:12` membatasi pilihan itu pada tugas create atau edit. DS-F05 tidak menetapkan pembatasan tersebut.
  fix: Pertahankan kriteria lama di bagian `Decision` pada `floorplans.md`. Minta keputusan pengguna jika pembatasan create atau edit memang diinginkan.
- id: F3
  severity: low
  rule: C6
  path: .agents/skills/frontend-dev-flow/references/architecture.md:57
  evidence: Pointer baru mempertahankan `frontend-route/references/list-modes.md`, padahal audit §B C6 meminta penghapusan file itu. Baris 15–22 file tersebut mengulang ketentuan URL dan loader dari FD04 dan FD05.
  fix: Pertahankan petunjuk route yang unik di `frontend-route/templates/list-route.md`. Arahkan aturan mode ke pemiliknya sebelum menghapus referensi lama.
- id: F4
  severity: low
  rule: C6
  path: .agents/skills/frontend-dev-flow/references/architecture.md:20
  evidence: Tabel `Decisions` masih menyatakan semua daftar ERP memakai `paged`. Bagian yang diringkas pada baris 57 dan pemilik yang dirujuk di `frontend-ui/references/data-table.md:61` menyebut daftar PO memakai mode 3.
  fix: Ganti klaim universal itu dengan pointer ke bagian `One core, three modes`.
- id: F5
  severity: low
  rule: FS12
  path: .agents/skills/frontend-dev-flow/references/anti-patterns.md:45
  evidence: Baris pengganti menyebut `client.md` tanpa jalur lintas skill. Bagian `Mutation outcome states` menjelaskan resend dengan key dan payload yang sama. Ketentuan agar form yang sedang disimpan menjadi read-only tercantum secara eksplisit di `references/rules.md:132` dan `docs/DESIGN.md:674`.
  fix: Gunakan jalur lengkap ke `frontend-api-client/references/client.md` untuk outcome layer. Arahkan ketentuan form read-only ke DS-M07.
- id: F6
  severity: low
  rule: FT05, FD05
  path: .agents/skills/frontend-dev-flow/references/architecture.md:115
  evidence: `references/anti-patterns.md` tidak dapat diresolusi relatif terhadap `architecture.md`. File saudaranya pada baris 28 menyebut query factory dan feature hook, tetapi pengganti tersebut tidak menyebut loader prefetch dari versi dasar baris 127.
  fix: Tautkan ke `anti-patterns.md` sebagai file saudara. Dari baris FT05, arahkan pembaca ke `frontend-route/SKILL.md` bagian `Loaders and TanStack Query`.
- id: F7
  severity: low
  rule: DS-B05
  path: .agents/skills/frontend-design/SKILL.md:61
  evidence: Ringkasan lama pada baris 107 membatasi tombol ikon pada aksi yang dikenal semua pengguna. `actions-and-messages.md:53` masih menyatakan batas itu sebagai instruksi. Pemilik yang ditunjuk, `docs/DESIGN.md:643`, menyatakannya sebagai `SHOULD`.
  fix: Selesaikan perbedaan tingkat kewajiban dengan pengguna. Cantumkan ketentuan yang disepakati di DS-B05 dan arahkan panduan skill ke sana.
- id: F8
  severity: low
  rule: "-"
  path: .agents/skills/frontend-design/references/list-and-table.md:59
  evidence: Satu kalimat menggabungkan instruksi `Pilih aksi` untuk beberapa aksi dan tombol langsung untuk satu aksi. Kedua kondisi berlaku terpisah. `AGENTS.md:67` menetapkan satu instruksi per kalimat.
  fix: Pisahkan kedua instruksi menjadi kalimat tersendiri.

Coverage: Seluruh diff 232 baris pada `9826d9023678392a87af502f8c237de577b16a38`. Tujuh file slice mencakup `frontend-design` (`SKILL.md`, `floorplans.md`, `list-and-table.md`) dan `frontend-dev-flow` (`SKILL.md`, `anti-patterns.md`, `architecture.md`, `rules.md`). Saya memeriksa Brief, Design, Decisions, dan Ledger pada plan mini, audit §B C1–C30, serta Writing standard dan Frontend rules di `AGENTS.md`. Saya juga memeriksa bagian terkait pada `docs/ai-development-flow.md`, `docs/DESIGN.md`, `docs/design.rules.json`, referensi frontend yang dirujuk, serta entri L191 dan L195 pada indeks pelajaran.
Limitations: Pemeriksaan terbatas pada c7b dan sumber yang diperlukan untuk menelusuri aturannya. Tes dan gate tidak dijalankan sesuai instruksi.

## Dispositions

F1: accepted — `frontend-design/references/list-and-table.md` → Trash views states that DS-B06 "view navigation" includes navigation back to the active list. `docs/DESIGN.md` and `docs/design.rules.json` are outside the plan file list; the ERP detail lives in the skill.
F2: accepted — `floorplans.md` decision row 1 restores the general criterion: a long or unfamiliar task with 3 to 8 ordered steps, including a process such as import (the same file names the import flow a wizard).
F3: rejected — see c6 F1: `list-modes.md` is the route-side owner; architecture.md points to it and to the table and query owners.
F4: accepted — `architecture.md` decision 10 no longer claims every list is `paged`; it points to `data-table.md` → One core, three modes.
F5: accepted — the anti-pattern row uses the full path `frontend-api-client/references/client.md` and points the read-only rule to DS-M07.
F6: accepted — `architecture.md` links `anti-patterns.md` as a file in the same folder and points loader prefetch to `frontend-route/SKILL.md` → Loaders and TanStack Query.
F7: rejected — the icon-only rule still lives in `frontend-design/references/actions-and-messages.md` and in DS-B05 (`docs/DESIGN.md`). The MUST/SHOULD difference existed before this branch; changing a rule level is a non-goal of the plan.
F8: accepted — the two "Pilih aksi" instructions are separate bullets.
