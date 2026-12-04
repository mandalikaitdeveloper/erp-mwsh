# DESIGN review — back-merge main #730 into staging, slice e, round 1

Reviewer: codex:gpt-6.2-sol, effort high, `codex exec -s read-only` (user choice, 2026-12-04)
Reviewed commit: 30dcc634b · Fix commit: 419e664da
Prompt: /tmp/skills-compaction/bm-prompt-e-r1.txt · Files: /tmp/skills-compaction/bm-files-e.txt

## Reviewer output

Verdict: REVISE
Summary: [Certain] Slice e pada `30dcc634b` mempertahankan aturan audit utama #730 sebagai L433. Namun, default PR untuk back-merge `main` gagal, dan beberapa aturan serta rujukan perlu diperbaiki.

Findings:
- id: F1
  severity: medium
  rule: flow §2.0.1
  location: .agents/skills/github-tracking/scripts/gh.ts:207
  problem: Tanpa `--base`, head `main` mendapat target `main` dari `scripts/base-branch.ts:15`. Validator menolaknya, padahal §2.0.1 menetapkan back-merge `main` ke `staging`.
  fix: Jadikan `staging` sebagai default untuk head `main`. Pertahankan validasi ketika pemanggil memberi `--base`.
- id: F2
  severity: medium
  rule: flow §5
  location: .agents/skills/github-tracking/SKILL.md:46
  problem: Rujukan ke Plan mini langkah 6 tidak memuat pertanyaan tracking. `branch-finish` juga mencari `GitHub tracking: yes` dan mengasumsikan ada milestone, sedangkan Fast dan Bug mencatat `ya (issue #<n>)` tanpa milestone.
  fix: Tambahkan pertanyaan tracking opsional ke Plan stop. Buat `branch-finish` mengenali catatan Fast dan Bug serta menambahkan `Closes #<issue>` tanpa `Milestone:`.
- id: F3
  severity: medium
  rule: flow §2.0.1
  location: .agents/skills/github-tracking/SKILL.md:46
  problem: Template `templates/issue-track.md:19` yang dirujuk menetapkan merge ke `staging` sebagai syarat selesai. Issue untuk `hotfix/*` memakai template yang sama, tetapi PR-nya masuk ke `main`.
  fix: Gunakan PR base dari branch plan sebagai syarat selesai pada template. Pertahankan pengecualian untuk track PR dalam mode split.
- id: F4
  severity: medium
  rule: -
  location: .agents/skills/github-tracking/scripts/gh.ts:293
  problem: Lookup tanpa `--milestone` tidak memfilter milestone. Pencocokan judul dapat mengembalikan issue dari milestone lain sebagai issue Fast atau Bug.
  fix: Batasi lookup duplikat tanpa `--milestone` ke issue yang tidak memiliki milestone.
- id: F5
  severity: low
  rule: -
  location: .agents/skills/github-tracking/SKILL.md:47
  problem: Versi main mewajibkan body track issue ditulis ke file sementara di luar repo. Setelah merge, syarat itu hanya tertulis untuk phase issue di baris 45.
  fix: Berlakukan syarat file body di luar repo untuk phase issue dan track issue.
- id: F6
  severity: low
  rule: -
  location: .agents/skills/github-tracking/SKILL.md:47
  problem: Baris ini menyuruh melewati pembuatan issue bila blok `## GitHub` sudah berisi nomor. Aturan di baris 105–107 justru mewajibkan pembuatan issue yang nomornya masih kosong setelah kegagalan parsial.
  fix: Nyatakan bahwa setiap nomor yang sudah tercatat harus dipakai ulang. Buat hanya issue yang nomornya belum tercatat.
- id: F7
  severity: medium
  rule: L274, L333
  location: .agents/skills/orchestrator/references/transports.md:221
  problem: Instruksi menutup terminal reviewer terakhir sebelum setiap review berikutnya dapat menghentikan slice yang masih berjalan. Baris 215 dan `review-loop.md:30–31` mewajibkan slice satu ronde berjalan paralel pada satu worktree per SHA.
  fix: Jalankan penutupan terminal dan perubahan checkout hanya saat ronde sebelumnya selesai. Selaraskan ringkasan L274 di `docs/lessons/README.md:304` dengan aturan satu worktree per SHA.
- id: F8
  severity: low
  rule: L286, L359
  location: .agents/skills/orchestrator/references/transports.md:227
  problem: `review-loop.md` langkah 3 mengatur cara membaca `BLOCKED`, sementara langkah 1 mengatur pengikatan SHA. Perintah Git pertama untuk reviewer Orca juga perlu dibedakan dari larangan Git dalam L359.
  fix: Rujuk langkah 1 untuk pengikatan SHA dan langkah 3 untuk penanganan `BLOCKED`. Batasi larangan Git L359 pada reviewer Codex transport `cli`.
- id: F9
  severity: low
  rule: transports §4
  location: .agents/skills/orchestrator/references/transports.md:290
  problem: Ringkasan §4 didefinisikan sebagai kumpulan hasil lulus terbaru. Baris Codex Terra yang ditambahkan di sini hanya mencatat `modelUnavailable`.
  fix: Simpan hasil gagal itu di `docs/testing/agent-transport-probes.md:47`. Pertahankan baris terpisah yang mencatat probe lulus dan task gagal.
- id: F10
  severity: medium
  rule: L371, flow §2.0.1
  location: docs/lessons/README.md:401
  problem: Ringkasan L371 menyuruh sesi dengan `salinan terakhir` mengambil `origin/main`. Pemiliknya di `docs/team.md:249` mewajibkan ref yang disebut `team:whoami`, yaitu `origin/staging` untuk job biasa.
  fix: Ubah ringkasan L371 agar menunjuk ke ref yang dilaporkan `team:whoami` dan tetap menyebut HTTPS.
- id: F11
  severity: low
  rule: L433
  location: docs/lessons/README.md:462
  problem: Paragraf pemetaan ID memutus tabel `Index`. Baris L428–L433 muncul setelah paragraf tanpa header atau delimiter tabel baru.
  fix: Pindahkan blok pemetaan ID ke luar tabel agar L001–L433 tampil sebagai satu tabel.
- id: F12
  severity: low
  rule: L433
  location: docs/lessons/L433-verify-subagent-audit-claims.md:22
  problem: Guard menyatakan Design langkah 1 mencatat klaim yang keliru. Langkah itu hanya menetapkan urutan sumber. Koreksi klaim tercatat pada audit B8 dan F8 serta ledger T1 dan T2.
  fix: Rujuk langkah 1 untuk urutan verifikasi. Rujuk audit dan ledger untuk catatan koreksi.
- id: F13
  severity: low
  rule: STE 6–8
  location: .agents/skills/github-tracking/SKILL.md:3
  problem: Dua kalimat frontmatter berisi 74 dan 55 kata. Kalimat tentang isi track issue di baris 64–66 juga melebihi batas deskriptif 25 kata.
  fix: Pecah deskripsi fungsi, kondisi penggunaan, dan isi issue menjadi kalimat pendek dengan satu instruksi per kalimat.
- id: F14
  severity: low
  rule: STE 8, L119, L334, L390
  location: .agents/skills/orchestrator/references/worker-spec.md:9
  problem: Baris 9 menggabungkan penulisan heredoc dan pengisian variabel. Baris 11 menggabungkan kutipan checklist dan rujukan. `transports.md:217` juga menggabungkan penghitungan pesan dan ekstraksi body.
  fix: Pisahkan setiap tindakan menjadi kalimat sendiri. Minta path file dan nama bagian secara eksplisit pada instruksi L390.

## Dispositions

Scope rule: a finding is in scope when the merge changed the cited text or lost a rule of a parent.

| Finding | Disposition |
|---|---|
| F1 | rejected: out of scope. The cited text is unchanged from a parent (staging or the approved #730 text on main); the merge did not cause it. Listed for a follow-up |
| F2 | rejected: out of scope. The cited text is unchanged from a parent (staging or the approved #730 text on main); the merge did not cause it. Listed for a follow-up |
| F3 | rejected: out of scope. The cited text is unchanged from a parent (staging or the approved #730 text on main); the merge did not cause it. Listed for a follow-up |
| F4 | rejected: out of scope. The cited text is unchanged from a parent (staging or the approved #730 text on main); the merge did not cause it. Listed for a follow-up |
| F5 | rejected: out of scope. The cited text is unchanged from a parent (staging or the approved #730 text on main); the merge did not cause it. Listed for a follow-up |
| F6 | rejected: out of scope. The cited text is unchanged from a parent (staging or the approved #730 text on main); the merge did not cause it. Listed for a follow-up |
| F7 | rejected: out of scope. The cited text is unchanged from a parent (staging or the approved #730 text on main); the merge did not cause it. Listed for a follow-up |
| F8 | rejected: out of scope. The cited text is unchanged from a parent (staging or the approved #730 text on main); the merge did not cause it. Listed for a follow-up |
| F9 | fixed: modelUnavailable row only in the probes doc |
| F10 | rejected: out of scope. The cited text is unchanged from a parent (staging or the approved #730 text on main); the merge did not cause it. Listed for a follow-up |
| F11 | fixed: id map moved below the index table; table joined |
| F12 | fixed: L433 Guard names the plan step, the audit, and the ledger |
| F13 | rejected: out of scope. The cited text is unchanged from a parent (staging or the approved #730 text on main); the merge did not cause it. Listed for a follow-up |
| F14 | rejected: out of scope. The cited text is unchanged from a parent (staging or the approved #730 text on main); the merge did not cause it. Listed for a follow-up |

Candidate lessons: none. The accepted findings were one-step port slips that this review caught.
