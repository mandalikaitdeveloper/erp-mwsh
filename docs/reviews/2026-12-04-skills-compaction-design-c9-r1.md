# DESIGN review c9, round 1

Reviewed commit: 9826d9023678392a87af502f8c237de577b16a38 · Reviewer: codex-cli 0.172.0, gpt-6.2-sol, effort high, read-only · Author: claude-opus-5.5 with forks

Slice files:

- .agents/skills/feature-plan/SKILL.md
- .agents/skills/feature-plan/references/plan-checks.md
- .agents/skills/github-tracking/scripts/gh.ts
- .agents/skills/lessons-learned/SKILL.md
- AGENTS.md
- docs/ai-development-flow.md
- docs/lessons/README.md
- docs/prd/README.md

## Reviewer reply

Verdict: REVISE
Summary: [Certain] Referensi baru memuat aturan pemeriksaan plan, tetapi langkah pemuatannya terlambat dan 13 entri indeks masih menunjuk ke pemilik lama. Aturan parity yang dipindahkan juga bertentangan dengan urutan verifikasi sebelum dan sesudah merge.

Findings:
- id: F1
  severity: medium
  rule: L055, L103
  path: .agents/skills/feature-plan/references/plan-checks.md:3
  evidence: Referensi baru dimuat pada langkah 6. `feature-plan/SKILL.md:68–69` sudah meminta penulisan tabel tugas dan kepemilikan pada langkah 3 dan 4. Referensi mewajibkan pencarian sebelum tabel ditulis pada baris 15 dan pemeriksaan caller sebelum file komponen dicantumkan pada baris 19.
  fix: Muat referensi sebelum langkah 3. Jalankan pemeriksaan sebelum commit, termasuk L228, pada langkah 6.

- id: F2
  severity: medium
  rule: L135
  path: .agents/skills/feature-plan/references/plan-checks.md:23
  evidence: Aturan yang dipindahkan meminta parity ketat pada tugas `fe` terakhir. `feature-plan/SKILL.md:150–154` menjelaskan bahwa pemeriksaan itu gagal untuk modul baru sebelum route backend digabung. `frontend-verify/SKILL.md:28–29` memakai mode nonketat di worktree `fe` dan menjalankan mode ketat setelah merge.
  fix: Pertahankan aturan penamaan folder. Gunakan `bun run check:parity` di worktree `fe` dan rujuk `orchestrator` O7 untuk `bun scripts/check-parity.ts --strict` setelah merge.

- id: F3
  severity: medium
  rule: C18
  path: docs/lessons/README.md:85
  evidence: L055, L103, L115, L121, L135, L148, L167, L174, L216, L228, L246, L278, dan L287 masih menunjuk ke `feature-plan/SKILL.md`. Baris 207 skill itu hanya memuat daftar ID. Aturan lengkap kini ada di `references/plan-checks.md:6–27`. Perintah `lessons.ts find` menampilkan tujuan lama karena membaca kolom `Status`.
  fix: Arahkan ke-13 entri `folded →` ke `.agents/skills/feature-plan/references/plan-checks.md`.

- id: F4
  severity: low
  rule: A04, D1
  path: AGENTS.md:248
  evidence: Ringkasan baru merujuk D1, yang hanya melarang impor pada controller, route, dan schema. Aturan A04 di `backend-dev-flow/references/rules.md:90` juga membatasi impor dalam modul fitur dan menyebut pengecualian untuk primitif `src/lib/`, worker, dan bulk upsert.
  fix: Tambahkan rujukan langsung ke A04 agar pembaca menemukan batas impor dan pengecualiannya.

- id: F5
  severity: low
  rule: C8
  path: .agents/skills/feature-plan/SKILL.md:16
  evidence: Skill masih mengulang persetujuan melalui “Skip the plan”. Pemilik aturan di `docs/ai-development-flow.md:237–239` membatasi persetujuan itu pada pekerjaan yang disebut dan tetap memberlakukan Executor rule.
  fix: Gunakan satu rujukan ke flow §5 → Plan gate untuk daftar jalur dan ketentuan melewati plan.

- id: F6
  severity: low
  rule: C21
  path: docs/ai-development-flow.md:321
  evidence: `feature-plan` sudah menunjuk ke `orchestrator` O4. Flow §6.2 masih mengulang larangan worker dan urutan dua fase. O4 memuat aturan lengkap, termasuk persetujuan pengguna, pemeriksaan SQL, dan perintah verifikasi.
  fix: Pertahankan kondisi untuk pipeline worker di flow §6.2 dan rujuk O4 untuk prosedurnya.

- id: F7
  severity: low
  rule: W1
  path: docs/ai-development-flow.md:127
  evidence: Paragraf Fast menyebut `branch-finish` melewati pemeriksaan ledger kecuali jika ada reviewer. `branch-finish/SKILL.md:18,29–32` tetap mencantumkan baris ledger per tugas dan menyebut pengecualian Fast untuk gate, self-review, dan QA. Untuk docs dengan reviewer, bagian itu secara khusus meminta catatan review.
  fix: Rujuk `branch-finish` §1 untuk pengecualiannya. Pertahankan ketentuan bahwa plan mini menyimpan baris self-review.

- id: F8
  severity: low
  rule: W5
  path: docs/prd/README.md:30
  evidence: Kolom `Meaning` mendefinisikan `implemented` sebagai sudah masuk `main`, sedangkan baris 35 dan `feature-plan/SKILL.md:162–165` menetapkannya sebelum review CODE terakhir dalam mode solo. Aturan waktu untuk solo juga muncul dua kali dalam bagian yang sama.
  fix: Jelaskan waktu penetapan status per mode pada baris tabel. Gunakan satu rujukan ke `feature-plan` → Task rules, aturan 5.

- id: F9
  severity: low
  rule: "-"
  path: .agents/skills/feature-plan/references/plan-checks.md:8
  evidence: Baris 8, 9, 17, 18, 21, 23, 25, dan 27 menggabungkan tindakan terpisah dalam satu kalimat. Contohnya, baris 17 meminta pencarian tes lalu penetapan pemilik dalam kalimat yang sama. Writing standard §8 membolehkan dua tindakan dalam satu kalimat jika keduanya berlangsung bersamaan.
  fix: Pisahkan pencarian dari pencatatan hasil. Pertahankan kondisi dan ID pelajaran pada aturan yang sama.

Coverage: Seluruh diff c9 yang mencakup delapan file, bagian Brief, Design, Decisions, dan Ledger pada plan mini, audit §B C1–C30, serta Writing standard. Pemeriksaan silang mencakup flow §2, §5, §6.2, dan §7, skill pelaksana dan pemilik aturan terkait, tujuan L189, L191, dan L195, serta implementasi D1, indeks pelajaran, dan default base PR.

Limitations: `team:whoami` tidak dapat membaca `origin/main`. Bukti dari commit lokal tersedia untuk seluruh slice. Tes dan gate tidak dijalankan sesuai instruksi review.

## Dispositions

F1: accepted — `feature-plan` step 3 loads `references/plan-checks.md` first; step 6 runs the checks again before the commit; the reference intro says the same.
F2: accepted — `plan-checks.md` L135 line: the last `fe` task runs `bun run check:parity`; the strict check runs after the merge (rule 2, `orchestrator` O7). The folder naming rule stays.
F3: accepted — the 13 index rows (L055, L103, L115, L121, L135, L148, L167, L174, L216, L228, L246, L278, L287) now read `folded → .agents/skills/feature-plan/references/plan-checks.md`; that file cites each ID. `lessons.ts check` ok.
F4: accepted — `AGENTS.md` line now ends "(arch D1, rule A04)". `check:workflow` budget passes.
F5: accepted — `feature-plan` opening is one pointer: "Plan gate and \"skip the plan\": flow §5 → Plan gate."
F6: accepted — flow §6.2 step 1 keeps the pipeline-worker condition and points to `orchestrator` O4 for the two-phase procedure.
F7: accepted — flow §2.1: `branch-finish` skips the checks that `branch-finish` §1 lists as Fast exceptions; the plan mini keeps its self-review ledger rows.
F8: accepted — `docs/prd/README.md` `implemented` row states the meaning per mode (team: merged to `main`; solo: records edits done) with one reference to `feature-plan` → Task rules, rule 5; the repeated solo sentence under the table is removed.
F9: accepted — `plan-checks.md` lines 8, 9, 17, 18, 21, 22, 23, 25, 27 split into search and record sentences; conditions and lesson IDs kept.
