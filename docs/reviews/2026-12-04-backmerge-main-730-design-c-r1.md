# DESIGN review — back-merge main #730 into staging, slice c, round 1

Reviewer: codex:gpt-6.2-sol, effort high, `codex exec -s read-only` (user choice, 2026-12-04)
Reviewed commit: 30dcc634b · Fix commit: 419e664da
Prompt: /tmp/skills-compaction/bm-prompt-c-r1.txt · Files: /tmp/skills-compaction/bm-files-c.txt

## Reviewer output

Verdict: REVISE
Summary: **[Certain]** Slice c pada `30dcc634b` kehilangan pemicu eskalasi keamanan dan melemahkan aturan paritas L135. Panduan roster, hand-off, dan pemilihan basis juga memuat instruksi yang bertentangan. Pemeriksaan awal `team:whoami` memicu fetch yang gagal, sehingga review memakai commit lokal dan kedua diff yang disediakan.

Findings:
- id: F1
  severity: medium
  rule: Flow §5 → Executor rule
  location: .agents/skills/feature-execute/SKILL.md:28
  problem: Gate meminta roster lengkap dan memblokir semua tugas jika salah satu executor masih `PENDING`. Di `docs/team.md:213–229`, holder BE dan FE mengisi executor saat fase masing-masing dimulai, dan `PENDING` hanya memblokir track itu.
  fix: Pada Standard dan Full dengan beberapa holder, periksa field wajib untuk fase aktif. Biarkan field fase berikutnya `PENDING` sampai holder terkait mengisinya.

- id: F2
  severity: medium
  rule: Flow §6.1
  location: docs/ai-development-flow.md:372
  problem: Flow mewajibkan contract lock sebelum BE dan FE berjalan paralel. Merge juga mempertahankan plan mini dua track, yang menurut `docs/team.md:194–197` boleh berjalan paralel setelah Plan stop tanpa contract lock.
  fix: Bedakan syarat Standard dan Full dari pengecualian Fast dan Bug di flow §1 dan §6.1. Selaraskan `start-feature/SKILL.md:240` dan pertahankan transport `inline` untuk plan mini.

- id: F3
  severity: medium
  rule: Fast path
  location: .agents/skills/start-feature/SKILL.md:98
  problem: Parent staging menyebut `RBAC, auth, or security` sebagai pemicu eskalasi. Pointer baru mengarah ke `AGENTS.md:194–197`, yang mencakup RBAC dan auth tetapi menghilangkan perubahan keamanan lain sebagai pemicu tersendiri.
  fix: Pulihkan pemicu perubahan keamanan di `AGENTS.md` → Fast path agar pointer mencakup seluruh aturan staging.

- id: F4
  severity: medium
  rule: L135
  location: .agents/skills/feature-plan/references/plan-checks.md:24
  problem: Staging mewajibkan pemeriksaan strict pada task FE terakhir. Pointer baru mengarah ke `feature-plan/SKILL.md:169–173`, yang menetapkan pemeriksaan non-strict sebelum merge dan strict setelah merge, tetapi hanya membahas Full dengan backend yang belum tergabung.
  fix: Tetapkan pemeriksaan strict pada task FE terakhir jika route backend sudah tersedia. Pertahankan pemeriksaan non-strict sebelum merge dan strict setelah merge jika route backend masih berada di track lain.

- id: F5
  severity: medium
  rule: L329
  location: docs/ai-development-flow.md:131
  problem: Instruksi langsung memakai keluaran `bun scripts/base-branch.ts` sebagai basis diff. `scripts/base-branch.ts:21–24` mengembalikan `origin/main` saat `origin/staging` belum tersedia, termasuk untuk branch non-hotfix.
  fix: Wajibkan fetch berhasil dan verifikasi ref basis yang diharapkan sebelum menghitung merge base. Hentikan pemeriksaan jika ref tersebut tidak tersedia.

- id: F6
  severity: medium
  rule: Flow §2.0.1
  location: .agents/skills/start-feature/SKILL.md:133
  problem: Jalur Orca mengizinkan `git branch -m` sebagai pengganti pembuatan branch dari basis yang benar. Jika worktree dibuat dari `main`, rename saja dapat menghasilkan branch `chore/` yang tetap berawal dari `main`.
  fix: Izinkan rename setelah memastikan worktree dibuat dari basis yang sesuai dengan jenis job. Jika basisnya berbeda, gunakan prosedur pembuatan branch pada Step 2B.

- id: F7
  severity: low
  rule: Flow §5 → Position boundary
  location: .agents/skills/feature-execute/SKILL.md:232
  problem: Bagian akhir mensyaratkan pertanyaan boundary sebelum hand-off. `docs/team.md:150–154` membatasi pertanyaan itu pada Standard dan Full ketika holder sesi ini juga memegang posisi berikutnya. `feature-plan/SKILL.md:114` dan `start-feature/SKILL.md:224` juga menghilangkan syarat holder yang sama.
  fix: Nyatakan syarat tersebut di ketiga lokasi atau rujuk langsung ke prosedur pemiliknya. Untuk holder lain, ikuti urutan hand-off di `docs/team.md`.

- id: F8
  severity: low
  rule: GitHub tracking → Moments
  location: .agents/skills/feature-execute/SKILL.md:173
  problem: Teks hand-off menyuruh menutup phase issue dan menulis komentar tanpa menyebut syarat tracking. `github-tracking/SKILL.md:12–16` mensyaratkan persetujuan, dan baris 55–56 menyatakan Fast dan Bug tidak memiliki phase issue.
  fix: Batasi penutupan phase issue dan komentar pada Standard dan Full dengan tracking aktif.

- id: F9
  severity: low
  rule: Flow §5 → Executor rule
  location: .agents/skills/feature-plan/SKILL.md:39
  problem: Langkah Plan stop hanya meminta `Main executor`. Untuk plan mini dua track, baris 33–35 mengganti field itu dengan `be executor` dan `fe executor`, dan flow §5 mewajibkan satu pilihan per track.
  fix: Nyatakan kedua bentuk pertanyaan pada Plan stop di skill dan flow §5. Minta masing-masing executor untuk plan mini dua track.

- id: F10
  severity: low
  rule: Feature Plan → Task rules, rule 0
  location: .agents/skills/feature-plan/SKILL.md:233
  problem: Checklist mewajibkan baris black box, white box, dan sign-off untuk setiap grup QA. Baris 139–147 hanya mengizinkan self-review dan hand-off untuk job solo Standard atau Full yang memenuhi pengecualian `QA report: n/a`.
  fix: Tambahkan pengecualian rule 0 ke checklist. Periksa dua baris QA sesuai pengecualian tersebut.

- id: F11
  severity: low
  rule: Flow §2.0.2
  location: .agents/skills/start-feature/SKILL.md:273
  problem: Rujukan penutup menyebut `bug-fix` sebagai entry untuk semua `hotfix/`. Flow §2.0.2 dan Step 0 membatasi entry itu pada production bug dan mengarahkan urgent change ke entry jenis job asal.
  fix: Batasi rujukan `bug-fix` pada `bugfix/` dan hotfix untuk production bug. Arahkan urgent change ke Step 0 dan flow §2.0.2.

- id: F12
  severity: low
  rule: Writing standard 6–8
  location: docs/ai-development-flow.md:105
  problem: Kalimat pemetaan tipe commit berisi 38 kata. Baris 309–311 memuat instruksi 25 kata. Baris 124, 152–154, dan 160–161 menggabungkan tindakan berurutan dalam satu kalimat.
  fix: Sajikan tipe commit dalam tabel. Pisahkan penjelasan ownership dari instruksi executor. Tulis setiap tindakan branch, fetch, pemeriksaan ref, rebase, dan verifikasi sebagai kalimat tersendiri.

- id: F13
  severity: low
  rule: Writing standard 7–8
  location: .agents/skills/start-feature/SKILL.md:223
  problem: Kalimat pembagian pekerjaan SA dan ARC berisi 27 kata. Baris 12–13 menggabungkan pembuatan branch dan desain, sedangkan baris 81–82 menggabungkan melewati Step 4 dan meminta reviewer.
  fix: Tulis tanggung jawab SA dan ARC dalam kalimat terpisah. Pisahkan setiap tindakan berurutan pada Step 0 dan pengantar.

- id: F14
  severity: low
  rule: Writing standard 8
  location: .agents/skills/feature-plan/SKILL.md:155
  problem: Kalimat L338 menggabungkan perintah memeriksa path contract lock dengan larangan menyalin row dari plan lama.
  fix: Tulis masing-masing instruksi sebagai kalimat tersendiri dan pertahankan kutipan L338.

## Dispositions

Scope rule: a finding is in scope when the merge changed the cited text or lost a rule of a parent.

| Finding | Disposition |
|---|---|
| F1 | rejected: out of scope. The cited text is unchanged from a parent (staging or the approved #730 text on main); the merge did not cause it. Listed for a follow-up |
| F2 | rejected: out of scope. The cited text is unchanged from a parent (staging or the approved #730 text on main); the merge did not cause it. Listed for a follow-up |
| F3 | fixed: security trigger kept in start-feature |
| F4 | fixed: strict parity in the last fe task when the route is in the worktree (plan-checks.md) |
| F5 | rejected: out of scope. The cited text is unchanged from a parent (staging or the approved #730 text on main); the merge did not cause it. Listed for a follow-up |
| F6 | rejected: out of scope. The cited text is unchanged from a parent (staging or the approved #730 text on main); the merge did not cause it. Listed for a follow-up |
| F7 | rejected: out of scope. The cited text is unchanged from a parent (staging or the approved #730 text on main); the merge did not cause it. Listed for a follow-up |
| F8 | rejected: out of scope. The cited text is unchanged from a parent (staging or the approved #730 text on main); the merge did not cause it. Listed for a follow-up |
| F9 | rejected: out of scope. The cited text is unchanged from a parent (staging or the approved #730 text on main); the merge did not cause it. Listed for a follow-up |
| F10 | rejected: out of scope. The cited text is unchanged from a parent (staging or the approved #730 text on main); the merge did not cause it. Listed for a follow-up |
| F11 | rejected: out of scope. The cited text is unchanged from a parent (staging or the approved #730 text on main); the merge did not cause it. Listed for a follow-up |
| F12 | fixed: commit types as a list (flow §2.0 rule 6) |
| F13 | rejected: out of scope. The cited text is unchanged from a parent (staging or the approved #730 text on main); the merge did not cause it. Listed for a follow-up |
| F14 | rejected: out of scope. The cited text is unchanged from a parent (staging or the approved #730 text on main); the merge did not cause it. Listed for a follow-up |

Candidate lessons: none. The accepted findings were one-step port slips that this review caught.
