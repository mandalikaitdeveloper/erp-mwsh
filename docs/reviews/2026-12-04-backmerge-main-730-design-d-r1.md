# DESIGN review — back-merge main #730 into staging, slice d, round 1

Reviewer: codex:gpt-6.2-sol, effort high, `codex exec -s read-only` (user choice, 2026-12-04)
Reviewed commit: 30dcc634b · Fix commit: 419e664da
Prompt: /tmp/skills-compaction/bm-prompt-d-r1.txt · Files: /tmp/skills-compaction/bm-files-d.txt

## Reviewer output

Verdict: REVISE
Summary: [Certain] Slice d mempertahankan kutipan L195, L375, dan L382. Kelima file mengikuti model basis cabang di §2.0.1, tetapi panduan pemilihan panel, konfirmasi, dan penanganan error masih perlu diperbaiki.

Findings:
- id: F1
  severity: medium
  rule: DS-F04
  location: .agents/skills/frontend-design/references/object-and-form.md:13
  problem: Langkah 3 merujuk tes yang melarang tabel item. DS-F04 di `docs/DESIGN.md:574` mengizinkan daftar kuantitas tetap tanpa tambah atau hapus.
  fix: Rujuk pengecualian DS-F04 setelah tabel tes. Gunakan contoh item issuance “Catat”.
- id: F2
  severity: medium
  rule: DS-M07
  location: .agents/skills/frontend-design/references/object-and-form.md:154
  problem: Kalimat “It closes without a warning” mencakup semua dialog formulir. DS-M07 mewajibkan konfirmasi saat hasil simpan belum pasti.
  fix: Batasi aturan itu pada perubahan yang belum disimpan. Rujuk DS-M07 untuk penutupan saat hasil simpan belum pasti.
- id: F3
  severity: medium
  rule: DS-O05
  location: .agents/skills/frontend-forms/references/server-errors-and-dialogs.md:81
  problem: Resep memberi halaman dan panel pertanyaan “Tinggalkan halaman tanpa menyimpan?”. DS-O05 di `docs/DESIGN.md:627` menetapkan “Buang perubahan?” untuk panel, termasuk saat navigasi.
  fix: Tandai contoh “Tinggalkan” sebagai resep halaman. Tautkan `ItemPanelGuardDialogs` sebagai contoh konfirmasi penutupan dan navigasi panel.
- id: F4
  severity: medium
  rule: FF06
  location: .agents/skills/frontend-forms/SKILL.md:126
  problem: Checklist membolehkan pesan formulir atau toast untuk semua error yang tidak ditangani. Tabel FF06 menetapkan pesan formulir untuk detail tanpa pemetaan dan toast untuk fallback error lain.
  fix: Ganti pilihan di checklist dengan rujukan ke tabel FF06. Pertahankan prioritas penanganan FS12 dan penanganan khusus operasi.
- id: F5
  severity: medium
  rule: FF06
  location: .agents/skills/frontend-forms/references/server-errors-and-dialogs.md:39
  problem: Contoh hanya memasang `onUnmappedIssue`. Helper di `apps/web/src/lib/utils/error.ts:90` mengirim path yang valid ke `setError`, meski field itu tidak tampil. `mapPath` yang mengembalikan `null` juga memakai kembali path asli.
  fix: Jelaskan kapan callback dipanggil. Tunjukkan cara mengarahkan detail untuk field yang tidak tampil ke pesan formulir.
- id: F6
  severity: low
  rule: "-"
  location: .agents/skills/frontend-design/references/object-and-form.md:26
  problem: Main membatasi dialog formulir menjadi satu atau dua aksi. Merge menyisakan batas satu aksi primer pada panel. Panduan aksi membatasi dua tombol hanya pada dialog pesan.
  fix: Pertahankan batas satu atau dua aksi untuk dialog formulir yang masih berlaku. Pertahankan pengecualian dialog filter.
- id: F7
  severity: low
  rule: DS-F04
  location: .agents/skills/frontend-design/SKILL.md:113
  problem: Tabel referensi masih menyebut “Deciding dialog or page”. File tujuan memakai bagian “Side panel or page”, sesuai langkah 3.
  fix: Selaraskan tabel referensi dan deskripsi skill dengan pilihan panel samping atau halaman.
- id: F8
  severity: low
  rule: "-"
  location: .agents/skills/frontend-design/references/actions-and-messages.md:22
  problem: Rujukan `ConfirmDialog` ditempatkan setelah aturan untuk dialog konfirmasi dan formulir. Komponen itu hanya menyediakan dua tombol tetap dan tidak menyediakan aksi alternatif.
  fix: Rujuk `DialogFooter` untuk tata letak umum. Sebut `ConfirmDialog` sebagai contoh konfirmasi dengan dua tombol.
- id: F9
  severity: low
  rule: "Writing standard §6, §8"
  location: .agents/skills/frontend-design/references/object-and-form.md:27
  problem: Kalimat pertama berisi 22 kata. Kalimat berikutnya menggabungkan instruksi menggulir isi dan menjaga header serta footer tetap terlihat.
  fix: Pisahkan aturan lebar, pengecualian wizard, gulir isi, dan visibilitas header serta footer.
- id: F10
  severity: low
  rule: "Writing standard §6, §8"
  location: .agents/skills/frontend-forms/references/server-errors-and-dialogs.md:81
  problem: Instruksi `useBlocker` berisi 23 kata dan memuat larangan `window.confirm`. Instruksi penutupan panel di baris 111 menggabungkan pemicu, intersepsi, dan konfirmasi.
  fix: Pisahkan penggunaan `useBlocker` dan larangan `window.confirm`. Tulis pemicu penutupan, intersepsi, dan konfirmasi dalam kalimat terpisah.

## Dispositions

Scope rule: a finding is in scope when the merge changed the cited text or lost a rule of a parent.

| Finding | Disposition |
|---|---|
| F1 | rejected: out of scope. The cited text is unchanged from a parent (staging or the approved #730 text on main); the merge did not cause it. Listed for a follow-up |
| F2 | fixed: dialog form line limited, DS-M07 named (object-and-form.md) |
| F3 | rejected: out of scope. The cited text is unchanged from a parent (staging or the approved #730 text on main); the merge did not cause it. Listed for a follow-up |
| F4 | rejected: out of scope. The cited text is unchanged from a parent (staging or the approved #730 text on main); the merge did not cause it. Listed for a follow-up |
| F5 | rejected: out of scope. The cited text is unchanged from a parent (staging or the approved #730 text on main); the merge did not cause it. Listed for a follow-up |
| F6 | rejected: out of scope. The cited text is unchanged from a parent (staging or the approved #730 text on main); the merge did not cause it. Listed for a follow-up |
| F7 | rejected: out of scope. The cited text is unchanged from a parent (staging or the approved #730 text on main); the merge did not cause it. Listed for a follow-up |
| F8 | rejected: out of scope. The cited text is unchanged from a parent (staging or the approved #730 text on main); the merge did not cause it. Listed for a follow-up |
| F9 | rejected: out of scope. The cited text is unchanged from a parent (staging or the approved #730 text on main); the merge did not cause it. Listed for a follow-up |
| F10 | rejected: out of scope. The cited text is unchanged from a parent (staging or the approved #730 text on main); the merge did not cause it. Listed for a follow-up |

Candidate lessons: none. The accepted findings were one-step port slips that this review caught.
