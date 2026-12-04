# DESIGN review c5, round 2 (delta)

Reviewed commit: ae2a8a740eb151cce0ae3f8265bdab60a6f3e8f0 · Reviewer: codex-cli 0.172.0, gpt-6.2-sol, effort high, read-only · Author: claude-opus-5.5 with forks

## Reviewer reply

Verdict: REVISE
Summary: [Certain] Delta c5 memulihkan cakupan tes RED, status `review only`, dan catatan tentang retensi S3, nginx, serta kuota Sheets. Empat temuan medium masih terbuka pada prosedur migrasi, pemilihan tier, aturan izin impor, dan baris QA.

Findings:

- id: F1
  severity: medium
  rule: C21
  path: .agents/skills/file-upload/SKILL.md:106
  evidence: Rujukan baru di sini dan di `sheet-sync/SKILL.md:120` menuju `import-pipeline/references/plan-rows.md:10`. Baris tujuan masih menyingkat perintah menjadi `migrate dev --create-only`. `orchestrator/SKILL.md:101–115` memuat cakupan O4, direktori kerja, target database, dan `--name <name>`. F3 putaran 1 masih terbuka.
  fix: Arahkan kedua baris T1 langsung ke O4 untuk migrasi yang tercakup oleh O4. Pertahankan syarat migrasi dan verifikasi khusus tiap fitur.

- id: F2
  severity: medium
  rule: C13
  path: .agents/skills/import-pipeline/references/cross-track-common.md:10
  evidence: Ringkasan Full menghapus syarat `new or changed` pada kontrak `@erp/shared`. Flow §2 di `docs/ai-development-flow.md:114` mensyaratkan kontrak baru atau berubah. Ringkasan baru dapat menggolongkan perubahan satu track sebagai Full hanya karena kedua aplikasi memakai kontrak yang sudah ada.
  fix: Jadikan flow §2 satu-satunya rujukan untuk pemicu tier umum. Pertahankan pemicu khusus di skill masing-masing.

- id: F3
  severity: medium
  rule: S01, FS01
  path: .agents/skills/import-pipeline/references/reference-implementations.md:37
  evidence: Pointer baru menyatakan bahwa `references/backend.md` → Endpoints mengatur empat endpoint dan route guard. Bagian itu hanya mengatur empat endpoint. Persamaan key route guard dengan key execute ada di `references/frontend.md:122–123`. F1 putaran 1 baru diperbaiki sebagian.
  fix: Rujuk `backend.md` → Endpoints untuk satu key pada empat endpoint. Rujuk `frontend.md` → Route and entry untuk key route guard.

- id: F4
  severity: medium
  rule: C13
  path: .agents/skills/import-pipeline/references/cross-track-common.md:31
  evidence: Delta mempertahankan `self-review` dan `hand-off` saat `QA report: n/a`. Petunjuk masih meminta pembaca mengambil kedua baris dari template. Di `feature-plan/templates/plan.md:52–55`, `self-review` bergantung pada baris black box dan white box yang dihapus, sedangkan `hand-off` meminta sign-off pada laporan yang tidak dibuat.
  fix: Arahkan kasus `QA report: n/a` ke `feature-plan` → Task rules, rule 0. Sesuaikan dependensi dan verifikasi dua baris tersebut dengan tugas yang ada.

- id: F5
  severity: low
  rule: FT05
  path: .agents/skills/import-pipeline/references/reference-implementations.md:35
  evidence: Pointer baru hanya menyebut `references/frontend.md`. Aturan derivasi status saat render ada di Hooks pada baris 92–93. Aturan input file, tombol, dan progress ada di Components pada baris 128–141. Design langkah 1 meminta pointer menyebut bagian tujuan.
  fix: Sebutkan Hooks dan Components pada pointer sesuai aturan yang dirujuk.

- id: F6
  severity: low
  rule: -
  path: .agents/skills/file-upload/SKILL.md:106
  evidence: Kalimat baru `Without one, drop them and record the inspected model` memuat dua instruksi terpisah. Kalimat yang sama muncul di `sheet-sync/SKILL.md:120`. Writing standard mewajibkan satu instruksi per kalimat.
  fix: Pisahkan instruksi menghapus langkah migrasi dan instruksi mencatat model yang diperiksa.

Coverage: Delta c5 putaran 2 pada `ae2a8a740eb151cce0ae3f8265bdab60a6f3e8f0` dan seluruh disposisi F1–F11. Saya memeriksa sembilan file yang berubah, tiga file konteks pada daftar c5, Brief, Design, Decisions, dan Ledger pada plan mini, audit §B C1–C30, serta Writing standard. Bagian rujukan yang diperiksa mencakup flow §2 dan §6.2, O4, aturan dan template `feature-plan`, ketentuan laporan QA, serta referensi endpoint, route guard, dan kontrol impor.

Limitations: `origin/main` tidak tersedia untuk pemeriksaan posisi. Bukti untuk review delta tersedia secara lokal. Pemeriksaan dilakukan secara baca-saja tanpa menjalankan tes atau gate.

## Dispositions

F1: accepted — `file-upload` and `sheet-sync` T1 now point the migration creation to `orchestrator` O4 (scope, working directory, `--name`), and the apply and `test:migration` steps to `import-pipeline/references/plan-rows.md` T1.
F2: accepted — `cross-track-common.md` → Tier drops its own Full summary; flow §2 owns the tier rules, Full included. Skill-specific triggers stay.
F3: accepted — `reference-implementations.md` item 10 points to `backend.md` → Endpoints (one key on four routes) and `frontend.md` → Route and entry (route guard key).
F4: accepted — `cross-track-common.md` → Plan rows: with `QA report: n/a`, `feature-plan` → Task rules, rule 0 sets the QA rows (self-review and hand-off only); their Depends and Verification name tasks that exist.
F5: accepted — item 9 points to `frontend.md` → Hooks and → Components.
F6: accepted — the T1 sentences are split: create (O4), apply and test (plan-rows T1), drop the steps without a migration, record the inspected model.
