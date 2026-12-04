# DESIGN review — back-merge main #730 into staging, slice s1, round 9

Reviewer: codex:gpt-6.2-sol, effort high, `codex exec -s read-only` (user choice, 2026-12-04; cap lifted by the user)
Reviewed commit: f085ac01e (delta 9c2969348..f085ac01e) · Fix commit: a54dba91e
Prompt: /tmp/skills-compaction/r9-prompt-s1.txt · Files: /tmp/skills-compaction/r9-s1.txt

## Reviewer output

Verdict: REVISE
Summary: [Certain] Pada `f085ac01e`, pembersihan direktori sementara dari temuan r8 sudah diperbaiki. Validasi ref masih bisa menerima branch lokal saat ref remote tidak ada. Review dilakukan secara baca-saja tanpa menjalankan tes.

Findings:
- id: F1
  severity: medium
  rule: Flow §2.0.1 butir 5
  location: scripts/base-branch.ts:104
  problem: `rev-parse --verify` masih mencoba prefiks Git. Saat ref remote hilang, `refs/heads/refs/remotes/origin/staging` dapat memenuhi pencarian `refs/remotes/origin/staging`. `verify-greps.ts:179` punya celah yang sama melalui `merge-base`. [Aturan resolusi ref Git](https://github.com/git/git/blob/master/refs.c#L605-L613).
  fix: Gunakan `git show-ref --verify` untuk mencari ref remote secara persis. Gunakan SHA hasil pencarian pada `merge-base` di `verify-greps.ts`. Uji kasus ketika hanya branch lokal bernama `refs/remotes/origin/staging` yang ada.

- id: F2
  severity: medium
  rule: Flow §2.0.1 butir 5
  location: scripts/base-branch.ts:93
  problem: Komentar baris 6 dan Flow §2.0.1 menyatakan bahwa `--fetch` mengambil ref dari `origin`. Tanpa `--require`, baris 109–110 melewati fetch dan mencetak ref lama atau fallback `origin/main` dengan status sukses.
  fix: Tolak `--fetch` tanpa `--require` dengan exit 1. Nyatakan syarat pasangan flag di komentar dan pesan penggunaan.

- id: F3
  severity: low
  rule: Flow §2.0.1 butir 5
  location: scripts/__tests__/base-branch.test.ts:128
  problem: Tes menghapus seluruh remote. Fetch `main` gagal lebih dulu, sehingga tes tetap lolos jika penanganan kegagalan fetch `staging` rusak.
  fix: Tambah kasus yang menghapus hanya branch `staging` dari remote. Pertahankan `main` dan ref `origin/staging` lama di clone. Periksa exit 1, stdout kosong, dan pesan kegagalan fetch `staging`.

- id: F4
  severity: low
  rule: "-"
  location: .agents/skills/frontend-verify/scripts/verify-greps.test.ts:169
  problem: Tes mengabaikan status `git branch origin/staging`. Jika setup gagal, skrip tetap keluar dengan kode 2 karena ref remote memang tidak ada. Tes dapat lulus tanpa branch lokal yang hendak diuji.
  fix: Periksa bahwa perintah `git branch` keluar dengan kode 0 sebelum menjalankan `verify-greps.ts`.

- id: F5
  severity: low
  rule: Flow §2.0.1 butir 2, L329
  location: .agents/skills/frontend-verify/scripts/verify-greps.ts:8
  problem: Komentar menyebut `hotfix/*` sebagai kasus yang memakai ref `main`. `prBase` di `scripts/base-branch.ts:19–20` juga memilih `main` untuk PR rilis dari `staging`.
  fix: Cantumkan PR rilis dari `staging` di samping `hotfix/*`. Tulis `refs/remotes/origin/main` secara lengkap.

- id: F6
  severity: low
  rule: Writing standard §8
  location: docs/lessons/L434-pr-base-full-ref-after-fetch.md:16
  problem: Kalimat aturan menggabungkan dua instruksi berurutan, yaitu mengambil ref dan menggunakannya. Baris 464 di `docs/lessons/README.md` mengulang kalimat tersebut.
  fix: Gunakan satu perintah di kedua lokasi, misalnya “Resolve the PR base with `bun scripts/base-branch.ts --fetch --require`.”

## Dispositions

| Finding | Disposition |
|---|---|
| F1 | fixed in a54dba91e |
| F2 | fixed in a54dba91e |
| F3 | fixed in a54dba91e |
| F4 | fixed in a54dba91e |
| F5 | fixed in a54dba91e |
| F6 | fixed in a54dba91e |

Candidate lessons: s1 F1 extends L434 (exact ref through `show-ref --verify`); no new lesson.
