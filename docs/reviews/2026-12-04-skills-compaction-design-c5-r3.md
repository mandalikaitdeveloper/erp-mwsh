# DESIGN review c5, round 3 (delta)

Reviewed commit: 2269f8bd9c967355eab8e74a7aa7d7fc95c7aeae · Reviewer: codex-cli 0.172.0, gpt-6.2-sol, effort high, read-only · Author: claude-opus-5.5 with forks

## Reviewer reply

Verdict: REVISE
Summary: [Certain] Delta memperbaiki rujukan tier, izin impor, dan kontrol frontend. Cakupan prosedur migrasi dan verifikasi QA tanpa laporan masih perlu diperbaiki.

Findings:

- id: F1
  severity: medium
  rule: C21
  path: .agents/skills/file-upload/SKILL.md:106
  evidence: T1 mewajibkan dua fase O4 setiap kali migrasi diperlukan. Kalimat yang sama ada di `.agents/skills/sheet-sync/SKILL.md:120`. Flow §6.2 langkah 1 dan `feature-plan/SKILL.md:142–143` membatasi dua fase pada migrasi yang dikerjakan worker. T1 juga memisahkan apply dan tes dari O4, padahal keduanya sudah termasuk dalam Phase B.
  fix: Batasi rujukan O4 pada migrasi yang dikerjakan worker. Rujuk prosedur `backend-database` untuk eksekusi inline dan pertahankan seluruh verifikasi migrasi T1.

- id: F2
  severity: medium
  rule: C13
  path: .agents/skills/import-pipeline/references/cross-track-common.md:32
  evidence: Aturan 0 menentukan dua baris QA yang tetap ada saat `QA report: n/a`. Petunjuk untuk mengambil baris dari template masih berlaku. `feature-plan/templates/plan.md:54–55` meminta bukti black box dan white box pada T18, serta file laporan dan sign-off pada T19. Instruksi baru tentang tugas yang ada belum menghapus persyaratan laporan tersebut.
  fix: Tambahkan varian dua baris QA tanpa laporan di `feature-plan`. Gunakan `Depends` yang merujuk tugas yang tetap ada. Hapus rujukan file laporan dan sign-off dari varian itu.

- id: F3
  severity: low
  rule: Writing standard §8
  path: .agents/skills/sheet-sync/SKILL.md:120
  evidence: `Apply it and run test:migration` menggabungkan dua instruksi berurutan. `import-pipeline/references/plan-rows.md:10` menempatkan tes setelah migrasi diterapkan. Kalimat yang sama ada di `.agents/skills/file-upload/SKILL.md:106`.
  fix: Pisahkan instruksi apply dan tes, atau gunakan satu instruksi yang merujuk urutan verifikasi di pemilik aturan.

Coverage: Empat file dalam delta c5 pada `2269f8bd9c967355eab8e74a7aa7d7fc95c7aeae` dan enam disposisi putaran kedua. Saya memeriksa Brief, Design, Decisions, dan Ledger pada plan mini, audit §B C1–C30, Writing standard, flow §2 dan §6.2, O4, aturan dan template `feature-plan`, serta bagian Endpoints, Hooks, Route and entry, dan Components.

Limitations: `origin/main` tidak tersedia untuk pemeriksaan posisi. Bukti lokal untuk review delta tersedia. Pemeriksaan bersifat baca saja dan tidak menjalankan tes atau gate.

## Dispositions

F1: accepted — `file-upload/SKILL.md` and `sheet-sync/SKILL.md` T1 point to the migration steps of `import-pipeline/references/plan-rows.md` T1; a worker-owned migration uses the two phases of `orchestrator` O4, an inline one uses `backend-database`. Apply and test are no longer restated separately.
F2: accepted in part — `cross-track-common.md` says not to copy the template's black box and white box rows or their report file and sign-off when `QA report: n/a`; `feature-plan` rule 0 stays the owner. A template variant in `feature-plan/templates/plan.md` is outside fork C ownership and not needed: rule 0 already defines the two remaining rows.
F3: accepted — fixed with F1: one instruction that points to the owner's verification order.
