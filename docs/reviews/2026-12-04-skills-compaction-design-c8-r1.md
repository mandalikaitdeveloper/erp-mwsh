# DESIGN review c8, round 1

Reviewed commit: 9826d9023678392a87af502f8c237de577b16a38 · Reviewer: codex-cli 0.172.0, gpt-6.2-sol, effort high, read-only · Author: claude-opus-5.5 with forks

Slice files:

- .agents/skills/branch-finish/SKILL.md
- .agents/skills/feature-execute/SKILL.md
- .agents/skills/orchestrator/SKILL.md
- .agents/skills/orchestrator/references/roster.md
- .agents/skills/orchestrator/references/transports.md
- .agents/skills/orchestrator/references/worker-spec.md
- .agents/skills/orchestrator/references/worktree-env.md
- .agents/skills/start-feature/SKILL.md
- docs/testing/agent-transport-probes.md

## Reviewer reply

Verdict: REVISE
Summary: [Certain] Slice c8 menghilangkan pengaturan `PORT` di `.env.test`, mempersempit pemicu eskalasi Fast, dan memindahkan bukti probe yang masih dibutuhkan oleh pemeriksaan O3. Referensi baru juga menyisakan beberapa aturan dengan dua pemilik.

Findings:
- id: F1
  severity: medium
  rule: C10
  path: .agents/skills/orchestrator/references/worktree-env.md:20
  evidence: `transports.md:34–42` pada base menetapkan `PORT` di `.env.test` jika track menjalankan API. Referensi baru hanya menetapkan `DATABASE_URL` dan `REDIS_DB` di file itu. Flow §6.4 menyebut `PORT` di `.env`.
  fix: Kembalikan pengaturan `PORT` di `.env.test` beserta kondisi pemakaiannya.

- id: F2
  severity: medium
  rule: L205
  path: .agents/skills/orchestrator/references/worktree-env.md:54
  evidence: Bagian yang dipindahkan mewajibkan API di port 3000 ketika dua track menjalankan Vite. Flow §6.4 dan `frontend-testing/SKILL.md:148–151` memberi tiap worktree port API sendiri dan mengarahkan browser lewat `VITE_API_URL`.
  fix: Batasi port 3000 pada pemakaian proxy Vite. Rujuk aturan browser untuk port API dan Vite per worktree.

- id: F3
  severity: medium
  rule: C4
  path: .agents/skills/orchestrator/references/transports.md:269
  evidence: Indeks baru hanya menyimpan hasil lulus terakhir per agent, transport, role, dan model. O3 dan `transports.md:242–243` juga mewajibkan kecocokan versi CLI. Contohnya, hasil Codex 0.169.0 tersedia di log baru baris 20, tetapi tabel O3 hanya menyimpan 0.172.0. `roster.md:114` masih mencari kegagalan terbaru di tabel tersebut.
  fix: Jadikan log sebagai sumber hasil O3. Periksa hasil terbaru untuk kombinasi yang sama, termasuk versi CLI dan hasil gagal.

- id: F4
  severity: medium
  rule: C22
  path: .agents/skills/start-feature/SKILL.md:93
  evidence: Step 0 lama menyebut `security` sebagai pemicu eskalasi tersendiri. Flow §2 merujuk ke Fast path di `AGENTS.md`, yang menyebut perubahan RBAC atau auth. Flow §2.1 memungkinkan pekerjaan Fast berlanjut setelah pemeriksaan keamanan tanpa temuan medium atau high.
  fix: Minta keputusan pengguna untuk menyelaraskan kedua aturan. Catat hasilnya di flow §2 sebelum menghapus aturan lama.

- id: F5
  severity: medium
  rule: C10
  path: .agents/skills/orchestrator/references/worktree-env.md:36
  evidence: O5 lama menjalankan `bun run --cwd apps/api build` sebelum typecheck pertama pada setup O4 dan O5. Referensi baru menundanya hingga typecheck web pertama. Baseline `be` di `worker-spec.md:108` hanya memuat typecheck API melalui `gate`.
  fix: Pertahankan waktu build untuk O4 dan O5. Gunakan kondisi yang lebih sempit hanya jika pengguna menyetujui perubahan aturan.

- id: F6
  severity: medium
  rule: L092
  path: .agents/skills/orchestrator/references/worktree-env.md:46
  evidence: Referensi bersama menyuruh worker CLI mewarisi `DATABASE_URL` dan `REDIS_DB`. Baris Codex di `transports.md:127` mensyaratkan variabel tersebut dikosongkan untuk mode tanpa sandbox yang disetujui. Langkah 2 juga menyuruh menyalin `.env`, sedangkan baris Codex mensyaratkan worktree tanpa file itu.
  fix: Nyatakan cakupan setup umum. Rujuk prasyarat khusus transport sebelum menyalin `.env` atau meneruskan variabel.

- id: F7
  severity: medium
  rule: L083
  path: .agents/skills/orchestrator/references/roster.md:98
  evidence: Aturan lama mengusulkan Claude untuk executor dan `gpt-6.1-sol` untuk doc reviewer. Roster baru membatasi usulan Claude pada BE atau FE dan menambahkan `or newer` pada usulan reviewer. Log probe baris 62–68 masih menyampaikan aturan lama sebagai instruksi.
  fix: Pertahankan cakupan dan rekomendasi yang disetujui di roster. Simpan hasil percobaan di log dan rujuk roster untuk instruksi aktif.

- id: F8
  severity: low
  rule: C8
  path: .agents/skills/branch-finish/SKILL.md:79
  evidence: Pointer baru menuju format di `feature-execute/SKILL.md:128–135`. `gate-protocol.md:50–73` juga menetapkan format itu. Contoh nama file backend di sana tidak memakai segmen `<track>` yang diwajibkan `feature-execute`.
  fix: Selaraskan aturan nama file di satu bagian pemilik. Arahkan `branch-finish`, `feature-execute`, dan `worker-spec` ke bagian itu.

- id: F9
  severity: low
  rule: C8
  path: .agents/skills/feature-execute/SKILL.md:47
  evidence: Paragraf gabungan masih menyalin aturan identitas, penolakan, dan urutan hand-off dari flow §5 baris 261–267. Audit C8 menetapkan flow §5 sebagai pemilik aturan itu.
  fix: Pertahankan waktu pemeriksaan sebelum tiap task. Rujuk flow §5 untuk identitas, penolakan, dan hand-off.

- id: F10
  severity: low
  rule: L024
  path: .agents/skills/orchestrator/references/transports.md:68
  evidence: Aturan build API sebelum typecheck web dan setelah perubahan rute masih ditulis lengkap di `transports.md:68–73` dan `worktree-env.md:36–38`. Indeks L024 masih menunjuk ke salinan di `transports.md`.
  fix: Jadikan `worktree-env.md` pemilik langkah build. Ganti langkah di `transports.md` dengan pointer dan perbarui rujukan L024.

- id: F11
  severity: low
  rule: C1
  path: .agents/skills/branch-finish/SKILL.md:47
  evidence: Pointer baru ke `checkSubject` valid. Regex di `scripts/check-commit-msg.ts:27` memakai `\b` setelah `!`, sehingga subjek seperti `fixup! feat: example` dan `squash! feat: example` tidak dilewati. Ketidaksesuaian ini sudah ada di base.
  fix: Selaraskan klaim di skill dengan perilaku checker. Pisahkan perubahan perilaku checker dari compaction.

- id: F12
  severity: low
  rule: "-"
  path: .agents/skills/orchestrator/SKILL.md:85
  evidence: Kalimat prosedural tentang database O3, setup O5, dan setup di `transports.md:25–26` memiliki 34, 27, dan 28 kata. `worktree-env.md:46–47` memiliki 30 kata dengan contoh inline. `worktree-env.md:31–32`, `start-feature/SKILL.md:132–133`, dan `agent-transport-probes.md:5` menggabungkan dua tindakan berurutan dalam satu kalimat.
  fix: Pecah kalimat pada batas tindakan. Pindahkan contoh perintah ke blok kode.

Coverage: Seluruh diff c8 untuk sembilan file, dicocokkan dengan base `0387f9325` dan commit `9826d902`. Saya membaca plan mini bagian Brief, Design, Decisions, dan Ledger, audit §B, Writing standard, prompt DESIGN, serta bagian flow §2, §5, §6.4, dan §7. Saya menelusuri pointer ke aturan posisi, gate evidence, browser, indeks lesson, simbol checker, dan log probe. Semua baris hasil probe yang dihapus dari tabel ditemukan di log.

Limitations: `team:whoami` memanggil fetch internal yang gagal, sehingga posisi dari `origin/main` tidak terverifikasi. Bukti review tersedia di commit lokal. Saya tidak menjalankan tes atau gate.

## Dispositions

F1: accepted — `orchestrator/references/worktree-env.md` step 4 restores "When the track runs the API, set `PORT` to the track API port."
F2: accepted — `worktree-env.md` → Dev server ports: each worktree gets its own API and Vite port (L205); browser QA sets `VITE_API_URL` because the proxy does not serve browser calls (L053; `frontend-testing` browser verification). The "API on port 3000" sentence is gone.
F3: accepted — `transports.md` §4 calls its table a summary and names `docs/testing/agent-transport-probes.md` as the source; O3 reads the latest run there for the same agent, transport, role, model, and CLI version, failures included. `orchestrator/SKILL.md` O3 and the two `roster.md` checks (Smoke test, Probe failed) point to the log.
F4: accepted in part — the start-feature pointer now names the owner, `AGENTS.md` → Fast path (flow §2). Rejected the user question: the owner list (AGENTS.md Fast path) never had a separate "security" trigger; it lists "new permission key or RBAC/auth change", and flow §2.1 owns the Fast security check. The removed start-feature copy was the drifted text, so no rule changes.
F5: accepted — `worktree-env.md` step 7 runs `bun run --cwd apps/api build` before the first type check of the worktree (the old O5 timing), and again after an API route change.
F6: accepted — `worktree-env.md` step 2 says a transport row can forbid the `.env` copy; the Exported variables section names the Codex sandbox-bypass row (`env -u DATABASE_URL -u REDIS_HOST -u REDIS_PORT -u REDIS_DB`, no `apps/api/.env`, `transports.md` §2).
F7: accepted — `roster.md` restores the base scope: "Propose a Claude model (`claude-opus-5-5`) for an executor" and "Propose `codex:gpt-6.1-sol` as the doc reviewer (L083)". The probe log intro says the active recommendations are in `roster.md` §2 and its model-fit lines are history.
F8: accepted, not edited here — the owner of the file name is `feature-execute` §4 step 1 and flow §7 (`<topic>-<track>-security.md`), which `branch-finish` already points to. The mismatch is in `backend-code-review/references/gate-protocol.md` (fork B ownership): its Evidence file column omits `<track>`. Parent: align that table to `feature-execute` §4 step 1.
F9: accepted — `feature-execute` Position check keeps the per-task timing and the `Owner`/`Positions:` read; identity, refusal, and hand-off order point to flow §5 → Position boundary.
F10: accepted — `transports.md` "Web typecheck needs the API declarations" is now a two-line pointer to `worktree-env.md` step 7; the L024 index row now points to `worktree-env.md`, which cites L024.
F11: accepted in part — `branch-finish` now says the script skips subjects that start with `Merge` or `Revert` (`checkSubject` regex `\b` after `!` never matches `fixup! ` or `squash! `). The checker bug stays as is (non-goal: no script change); step-2 follow-up for `scripts/check-commit-msg.ts`.
F12: accepted — split: O3 step 1 database sentence, O5 "Worktree environment" sentence, `transports.md` §1 setup sentence, `worktree-env.md` step 5 (two commands), the cli-worker example moved to a code block, `start-feature` Worktree setup, and the probe log intro.
c8 F8 (parent): fixed in c3 — `gate-protocol.md` backend evidence name is `<date>-<topic>-<track>-security.md` (flow §7).
