# Team roster design review, round 1

Commit: a79f53347 · Claude Code · Sonnet · high

**Verdict: REVISE**

Summary: Perubahan `docs/team.md` benar secara mekanis. Parser membaca baris FE baru dengan benar, dan test yang ada tidak rusak. Ada dua temuan medium, keduanya soal wording dan rekaman, bukan perilaku guard. Saya tidak menemukan blocker pada guard. Saya tidak menjalankan test atau `git`, karena reviewer read-only dan sesi ini tidak punya Bash.

**Findings:**

- id: F1
  severity: medium
  rule: flow §2.0.1 item 6; `docs/team.md` → Position guard
  path: `docs/plans/2026-11-28-team-roster.md:44-48`; `docs/team.md:7`
  evidence: |
    `whoami` membaca `origin/main` (`team-config.ts:157`). `check:positions` di CI membaca revision base PR (`check-positions.ts:474`). Branch ini menarget `staging`.
    Setelah merge ke `staging`, CI untuk PR ke `staging` berjalan di mode team. `team:whoami` tetap membaca `origin/main` dan mencetak `Mode: solo … semua posisi` (`check-positions.ts:396-397`) sampai release PR.
    Akibatnya, sesi agent Kujangga tidak dibatasi secara lokal. CI tetap membatasi PR-nya. `docs/team.md:34` dan `:183` memakai kata "main" tanpa menyebut celah ini.
  fix: |
    Tambahkan satu kalimat di `## Record` plan: mode team aktif di CI `staging` setelah merge, dan aktif di `whoami` hanya setelah release PR. Ambil keputusan: tunggu release PR, atau pakai `hotfix/` ke `main` (flow §2.0.2, user harus menandai).
    Kujangga tidak boleh memulai sesi FE sebelum rows ada di `main`.

- id: F2
  severity: medium
  rule: `feature-plan/templates/plan-mini.md`; `.agents/prompt-review.md` rule 4
  path: `docs/plans/2026-11-28-team-roster.md:11-48`
  evidence: |
    1. `Code reviewer: PENDING` dan Record "pending reviewer selection" sudah usang. Template meminta `agent:model effort`, dan reviewer sudah dipilih.
    2. Template memuat `Modules:`, `Goal/Expected result/Non-goals`, `QA report:`, dan `Lessons:`. Plan ini tidak punya semuanya. `team-queue.ts:124` membaca `QA report:` dari plan.
    3. Ledger kosong. Klaim "Roster verification passed" di Record tidak punya baris `Command`/`Exit`/`Evidence`.
  fix: |
    Perbaiki semua dalam satu commit sebelum round 2. Baris `Code reviewer` bukan record review atau ledger. Edit itu membatalkan binding SHA `a79f53347` (rule 4), jadi round 2 wajib berjalan pada commit baru.
    Isi `Code reviewer` dengan nilai pilihan user. Tambahkan `QA report: n/a — docs only` dan `Lessons: none — <reason>`. Tambahkan baris ledger dengan perintah parser dan exit code.

- id: F3
  severity: low
  rule: `docs/team.md` → Position boundary item 1
  path: `docs/team.md:26`; plan `:37`
  evidence: |
    Holder FE sekarang `Mikael, Kujangga`. Plan mencatat `FE=Mikael`. Boundary item 1 meminta plan mencatat holder yang sama dengan sesi. Sesi Kujangga akan melihat `FE=Mikael` dan bisa membaca ini sebagai konflik.
    Pesan refusal `<holder>` juga mencetak kedua nama.
  fix: Tambahkan satu kalimat di `docs/team.md` bahwa plan boleh mencatat salah satu holder FE. Atau terima dan tulis risikonya di Record.

- id: F4
  severity: low
  rule: -
  path: `docs/team.md:26`; plan `:17-18`
  evidence: |
    Plan menyebut kedua email Kujangga "found in repository history". Saya tidak bisa memverifikasi ini tanpa `git`. Email adalah identitas lokal yang bisa dipalsukan (`check-positions.ts:342`, `git commit --author`). Otoritas tetap ada di CI lewat login.
  fix: Author menempelkan output `git log --format=%ae%n%an | sort -u` ke ledger sebagai evidence.

**Hasil pemeriksaan guard** (semua dengan bukti dari kode):

- **[Pasti]** Mikael: `positionsOf` untuk `mikaeladityan.99@gmail.com` mengembalikan SA, ARC, BE, FE, QA. Login `mikaeladityan` juga memegang kelima posisi. Email di `~/.gitconfig` cocok dengan baris tabel.
- **[Pasti]** Kujangga: kedua email dan login `kujangga` hanya memetakan ke FE. `parseTeam` menyaring email dengan `includes("@")`. Email noreply `77563399+kujangga@users.noreply.github.com` lolos, dan login lolos regex (`team-config.ts:80-81`).
- **[Pasti]** Kujangga bukan ARC. `arcLogins` hanya berisi `mikaeladityan`, jadi Kujangga tidak bisa mengubah `docs/team.md` (`check-positions.ts:71-103`).
- **[Pasti]** Path `apps/web/**` dan jalur `all` (plans, reviews, lessons) lolos untuk Kujangga. Path `apps/api/**`, `packages/shared/**`, dan `docs/qa/**` ditolak.
- **[Pasti]** Mikael memegang semua posisi, jadi `checkPr` tidak pernah masuk jalur integration untuk PR-nya. Tidak ada regresi.
- **[Pasti]** Test yang ada tetap hijau menurut pembacaan kode. `check-positions.test.ts:87-93` hanya menegaskan urutan kode posisi, `ownership.length > 5`, dan owner `apps/web/**` dan `docs/team.md`. `check-workflow` hanya mengecek regex `^Mode: (solo|team)$` (`check-workflow.ts:136`). `team-queue.test.ts` memakai fixture sendiri.
- **[Pasti]** PR ini sendiri: base `staging` masih `solo` dan Mikael memegang ARC. PR lolos jika author dan pusher adalah `mikaeladityan`.
- **[Kemungkinan Besar]** Release PR `staging`→`main` juga mengubah `docs/team.md`. Author dan pusher-nya harus `mikaeladityan`. Kujangga tidak bisa membuka release PR itu.

**Coverage:** diff penuh, `docs/team.md`, `team-config.ts`, `check-positions.ts`, test check-positions, `check-workflow.ts`, `sop-gate.yml`, `base-branch.ts`, `start-feature` step 0, flow §2.0.1 item 6, template plan-mini, `prompt-review.md`. Aturan STE: kalimat yang ditambahkan semuanya di bawah 20 kata. Twin-file untuk aturan "dua nilai per sel": tidak ada duplikat di `.agents`, `AGENTS.md`, atau `docs/conventions`.

**Limitations:**
- Tidak ada Bash, jadi saya tidak menjalankan `bun test`, `team:whoami`, atau `git log`.
- Saya tidak bisa membaca isi `staging` dan `origin/main` dari objek git. Asumsi `Mode: solo` di keduanya berasal dari flow §2.0.1 dan diff.
- Saya tidak memverifikasi email atau login Kujangga di GitHub.
- Config git di Orca profile home tidak dibaca. Saya hanya membaca `~/.gitconfig`.
- OWASP/rules.md tidak dipakai: perubahan ini docs-only dan tidak menyentuh `apps/` atau `packages/`.

## Dispositions

- F1 accepted. The plan records both activation points and the normal release path.
- F2 accepted. The plan records the reviewer, scope, verification, and closeout fields.
- F3 accepted. The record identifies the original solo assignment.
- F4 accepted. The ledger records both author emails from Git history.
