# DESIGN review — back-merge main #730 into staging, slice p4, round 7

Reviewer: codex:gpt-6.2-sol, effort high, `codex exec -s read-only` (user choice, 2026-12-04; cap lifted by the user)
Reviewed commit: 5b947d506 (delta 474a4470e..5b947d506) · Fix commit: e633a725a
Prompt: /tmp/skills-compaction/t4-prompt-p4-r7.txt · Files: /tmp/skills-compaction/t4-p4.txt

## Reviewer output

Verdict: REVISE
Summary: [Certain] Commit `5b947d506` masih perlu memperbaiki resep FF06, penutupan panel, dan urutan verifikasi T4. Pengecualian DS-F04 dan tujuan PR ke `staging` sudah sesuai.

Findings:
- id: F1
  severity: medium
  rule: FF06
  location: .agents/skills/frontend-forms/references/server-errors-and-dialogs.md:28
  problem: Panduan mengirim semua path bertitik yang tidak kosong ke `setError`. Tes `apps/web/src/test/lib/error.test.ts:130` menunjukkan bahwa `items..qty` memanggil `onUnmappedIssue`.
  fix: Jelaskan bahwa path bawaan harus memiliki segmen yang semuanya tidak kosong. Jelaskan kapan `onUnmappedIssue` menerima detail tanpa hasil pemetaan.

- id: F2
  severity: medium
  rule: FF06
  location: .agents/skills/frontend-forms/references/server-errors-and-dialogs.md:43
  problem: Contoh tetap hanya memasang `onUnmappedIssue`. Untuk path valid yang field-nya tersembunyi, helper memanggil `setError` dan mengembalikan `true` (`apps/web/src/lib/utils/error.ts:91`).
  fix: Tunjukkan cara memvalidasi `ApiClientError.body` dan mengirim detail field tersembunyi ke pesan formulir. Pertahankan pemetaan field yang tampil dalam respons yang sama.

- id: F3
  severity: medium
  rule: FS12, FF06
  location: .agents/skills/frontend-forms/SKILL.md:126
  problem: Checklist menyuruh memanggil fallback setelah klasifikasi dan penanganan khusus tanpa syarat berhenti. Referensi pada `server-errors-and-dialogs.md:35` mengarahkan hasil tidak pasti ke DS-M07.
  fix: Batasi fallback S11 pada kegagalan terkonfirmasi yang masih belum ditangani. Akhiri jalur penanganan setelah DS-M07 atau penanganan khusus mengambil alih.

- id: F4
  severity: medium
  rule: DS-O05, DS-M07
  location: .agents/skills/frontend-forms/references/server-errors-and-dialogs.md:118
  problem: Instruksi membuka konfirmasi pada `onOpenChange(false)` tidak menyebut syaratnya. `use-panel-guard.ts:28` langsung menutup panel bersih. `catat-panel.tsx:94` memakai konfirmasi DS-M07 saat hasil simpan belum pasti.
  fix: Arahkan `onOpenChange(false)` dan tombol “Batal” ke handler penutupan yang sama. Terapkan DS-M07 lebih dulu. Untuk keadaan lain, gunakan `guard.requestClose()`.

- id: F5
  severity: low
  rule: "-"
  location: .agents/skills/frontend-design/references/actions-and-messages.md:22
  problem: Panduan menempatkan aksi alternatif di antara dua aksi sebagai pola dialog formulir. `object-and-form.md:30` membatasi dialog formulir menjadi satu atau dua aksi.
  fix: Batasi petunjuk aksi alternatif pada dialog yang mengizinkannya. Pertahankan `DialogFooter` dan pengecualian “Reset Semua”.

- id: F6
  severity: medium
  rule: docs/team.md §Review rules, flow §7
  location: docs/plans/2026-12-04-backmerge-main-730.md:35
  problem: T3 hanya bergantung pada T2, sehingga urutan tugas mengizinkan review QA sebelum T4 selesai. T3 mensyaratkan persetujuan atas commit final.
  fix: Jadikan T4 prasyarat T3. Jalankan review QA pada commit yang memuat perbaikan dan verifikasi T4.

- id: F7
  severity: medium
  rule: feature-plan §Plan mini
  location: docs/plans/2026-12-04-backmerge-main-730.md:34
  problem: T4 menjadi tugas keempat dalam plan mini yang masih bertier Fast. `feature-plan/SKILL.md:27` menetapkan eskalasi saat ada tugas keempat.
  fix: Catat perluasan ruang lingkup pada tier yang sesuai. Pertahankan catatan persetujuan dan ledger pekerjaan sebelumnya.

- id: F8
  severity: low
  rule: feature-plan §Task rules
  location: docs/plans/2026-12-04-backmerge-main-730.md:34
  problem: T4 memasukkan `scripts/` dan menyebut `skill scripts` tanpa path pasti. Brief di baris 12 masih mengecualikan perubahan di luar daftar lama, termasuk `scripts/`.
  fix: Selaraskan Brief dengan ruang lingkup yang disetujui. Cantumkan path skrip dan tes yang masuk T4.

- id: F9
  severity: low
  rule: feature-plan §Task rules
  location: docs/plans/2026-12-04-backmerge-main-730.md:34
  problem: Baris verifikasi menyebut `gh.test.ts` dan “script tests of changed scripts” tanpa perintah. `ids.py` juga memerlukan satu ref Git per pemanggilan.
  fix: Cantumkan perintah tes untuk tiap skrip yang berubah. Nyatakan pemeriksaan ID untuk `origin/staging` dan `origin/main`.

- id: F10
  severity: low
  rule: Writing standard §6–8
  location: .agents/skills/frontend-design/SKILL.md:3
  problem: Kalimat “Chooses the floorplan…” melebihi 25 kata. Kalimat “Use for ui.md…” melebihi 20 kata.
  fix: Pecah deskripsi menjadi kalimat pendek. Pertahankan istilah panel samping dan frasa pemicu yang relevan.

- id: F11
  severity: low
  rule: Writing standard §6, §8
  location: docs/plans/2026-12-04-backmerge-main-730.md:40
  problem: Satu butir menggabungkan instruksi memperbaiki temuan, melanjutkan review, melakukan push, dan membuka PR.
  fix: Catat keputusan pengguna dalam kalimat tersendiri. Tulis satu instruksi per kalimat dan pertahankan urutannya.

## Dispositions

| Finding | Disposition |
|---|---|
| F1 | fixed in e633a725a |
| F2 | fixed in e633a725a |
| F3 | fixed in e633a725a |
| F4 | fixed in e633a725a |
| F5 | fixed in e633a725a |
| F6 | fixed in e633a725a |
| F7 | fixed in e633a725a |
| F8 | fixed in e633a725a |
| F9 | fixed in e633a725a |
| F10 | fixed in e633a725a |
| F11 | fixed in e633a725a |

Candidate lessons: none new; each finding was text or a script gap that this review caught.
