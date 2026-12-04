# DESIGN review — back-merge main #730 into staging, slice q4, round 8

Reviewer: codex:gpt-6.2-sol, effort high, `codex exec -s read-only` (user choice, 2026-12-04; cap lifted by the user)
Reviewed commit: 9c2969348 (delta 5b947d506..9c2969348) · Fix commit: b2db98a90
Prompt: /tmp/skills-compaction/r8-prompt-q4.txt · Files: /tmp/skills-compaction/r8-q4.txt

## Reviewer output

Verdict: REVISE
Summary: [Certain] Delta q4 pada `9c2969348` masih perlu memperbaiki resep FF06, syarat penutupan panel saat simpan berlangsung, dan tata tulis. Perbaikan r7 p4 F3 dan F5 sudah sesuai. Tes tidak dijalankan.

Findings:

- id: F1
  severity: medium
  rule: FT03, FF06
  location: .agents/skills/frontend-forms/references/server-errors-and-dialogs.md:59
  problem: `hiddenFieldMessage` menerima status selain 400 dan 422. Helper juga mengonversi `issue.path` sebelum memeriksa tipenya. `apps/web/src/lib/utils/error.ts:81` dan `:113` membatasi kedua kondisi tersebut.
  fix: Gunakan pemeriksaan status dan tipe `path` yang sama dengan `handleApiFormError`. Normalisasikan path setelah validasi.

- id: F2
  severity: medium
  rule: FF06
  location: .agents/skills/frontend-forms/references/server-errors-and-dialogs.md:48
  problem: Respons yang memuat error `supplier_id` dan detail berpath kosong kehilangan pesan `supplier_id`. Contoh mengisi `setServerError(hidden)` lebih dulu. Callback `onUnmappedIssue` kemudian menggantinya dengan pesan lain.
  fix: Kumpulkan pesan field tersembunyi dan pesan `onUnmappedIssue`. Tampilkan keduanya dalam satu pesan formulir. Pertahankan pemetaan field yang tampil melalui `handleApiFormError`.

- id: F3
  severity: low
  rule: FF06
  location: .agents/skills/frontend-forms/references/server-errors-and-dialogs.md:30
  problem: Kalimat menyatakan bahwa path kosong atau bersegmen kosong selalu masuk ke `onUnmappedIssue`. `apps/web/src/lib/utils/error.ts:91` memeriksa hasil `mapPath` lebih dulu. Mapper dapat mengubah path tersebut menjadi field yang valid.
  fix: Nyatakan bahwa syarat segmen berlaku pada path bawaan. Panggil `onUnmappedIssue` hanya jika mapper dan path bawaan tidak menghasilkan nama field.

- id: F4
  severity: medium
  rule: DS-M07, DS-O05
  location: .agents/skills/frontend-forms/references/server-errors-and-dialogs.md:139
  problem: Instruksi meneruskan penutupan saat simpan masih berlangsung ke `guard.requestClose()`. Contoh `catat-panel.tsx:151` mengabaikan penutupan saat `busy`, dan `:211` menonaktifkan tombol “Batal”.
  fix: Abaikan permintaan tutup saat simpan masih berlangsung. Setelah itu, dahulukan konfirmasi DS-M07 jika hasil simpan belum pasti. Gunakan `guard.requestClose()` untuk kondisi lain.

- id: F5
  severity: low
  rule: Writing standard §6
  location: .agents/skills/frontend-design/SKILL.md:3
  problem: Kalimat “Use it when the user asks for” berisi 34 kata. Batas kalimat prosedural adalah 20 kata.
  fix: Bagi daftar pemicu menjadi beberapa kalimat yang masing-masing memuat maksimal 20 kata. Pertahankan semua frasa pemicu.

- id: F6
  severity: low
  rule: Writing standard §8
  location: .agents/skills/frontend-forms/references/server-errors-and-dialogs.md:33
  problem: Kalimat “Read the details before the call and send that message” menggabungkan dua instruksi berurutan.
  fix: Tulis instruksi membaca detail dan instruksi meneruskan pesan ke `setServerError` dalam kalimat terpisah.

## Dispositions

| Finding | Disposition |
|---|---|
| F1 | fixed in b2db98a90 |
| F2 | fixed in b2db98a90 |
| F3 | fixed in b2db98a90 |
| F4 | fixed in b2db98a90 |
| F5 | fixed in b2db98a90 |
| F6 | fixed in b2db98a90 |

Candidate lessons: see the plan's Lessons line.
