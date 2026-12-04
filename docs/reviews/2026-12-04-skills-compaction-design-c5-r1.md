# DESIGN review c5, round 1

Reviewed commit: 9826d9023678392a87af502f8c237de577b16a38 · Reviewer: codex-cli 0.172.0, gpt-6.2-sol, effort high, read-only · Author: claude-opus-5.5 with forks

Slice files:

- .agents/skills/file-upload/SKILL.md
- .agents/skills/file-upload/references/implementations.md
- .agents/skills/import-pipeline/SKILL.md
- .agents/skills/import-pipeline/references/cross-track-common.md
- .agents/skills/import-pipeline/references/plan-rows.md
- .agents/skills/import-pipeline/references/reference-implementations.md
- .agents/skills/sheet-sync/SKILL.md
- .agents/skills/sheet-sync/references/implementations.md

## Reviewer reply

Verdict: REVISE
Summary: [Certain] Slice c5 mempersempit pilihan izin impor dan menyalin prosedur migrasi tanpa syarat penerapannya. Referensi bersama juga mengaburkan kapan baris `qa` tetap diperlukan.

Findings:
- id: F1
  severity: medium
  rule: S01
  path: .agents/skills/import-pipeline/references/reference-implementations.md:37
  evidence: Aturan baru mewajibkan `:import`. `import-pipeline/SKILL.md:66` dan `references/backend.md:34–41` mengizinkan `write` atau `create` milik modul.
  fix: Arahkan ke `backend.md` → Endpoints. Pertahankan satu key untuk empat route dan gunakan key yang sama pada route guard.
- id: F2
  severity: medium
  rule: D01
  path: .agents/skills/file-upload/SKILL.md:106
  evidence: T1 di sini dan `sheet-sync/SKILL.md:120` membuat file migrasi bersyarat. Perintah migrasi tetap tercantum tanpa syarat. Flow §6.2 langkah 1 mewajibkan pencatatan model ketika migrasi tidak diperlukan. O4 membatasi prosedur tersebut pada Full dengan track frontend.
  fix: Nyatakan kapan langkah migrasi berlaku. Jika migrasi tidak diperlukan, hapus perintah migrasi dari task dan catat model yang diperiksa.
- id: F3
  severity: medium
  rule: C21
  path: .agents/skills/sheet-sync/SKILL.md:120
  evidence: T1 dan `file-upload/SKILL.md:106` menyalin urutan O4. Salinan menyingkat `--create-only` tanpa lokasi kerja, target database, atau nama migrasi. O4 mencantumkan ketiganya.
  fix: Ganti kedua salinan dengan pointer ke `orchestrator` O4. Pertahankan langkah verifikasi khusus fitur pada baris masing-masing.
- id: F4
  severity: medium
  rule: C13
  path: .agents/skills/import-pipeline/references/cross-track-common.md:8
  evidence: Frasa “stays Standard” memperluas aturan izin baru ke semua lima skill. Flow §2 memilih tier tertinggi saat beberapa pemicu berlaku. Kalimat Full pada baris 10 juga berisi 28 kata.
  fix: Jadikan flow §2 pemilik aturan tier. Pertahankan pointer dan pemicu khusus fitur.
- id: F5
  severity: medium
  rule: C13
  path: .agents/skills/import-pipeline/references/cross-track-common.md:32
  evidence: Teks baru membatasi semua baris track `qa` pada plan yang memerlukan laporan. `feature-plan/SKILL.md:128–131` mempertahankan `self-review` dan `hand-off` QA untuk perubahan solo yang mencatat `QA report: n/a`.
  fix: Batasi syarat laporan pada baris black box dan white box. Arahkan aturan `self-review` dan `hand-off` ke `feature-plan` → Task rules, rule 0.
- id: F6
  severity: low
  rule: -
  path: .agents/skills/file-upload/SKILL.md:106
  evidence: Perintah RED berubah dari `bun test src/<module>` menjadi `bun test src/<module>/<scope>`. Shared gate menjalankan cakupan lebih luas setelah implementasi.
  fix: Pertahankan cakupan RED tingkat modul pada baris verifikasi.
- id: F7
  severity: low
  rule: C5
  path: .agents/skills/file-upload/references/implementations.md:32
  evidence: Diff menghapus status `review only` untuk endpoint PO yang ada dan kolom `action` lama di `sheet-sync/references/implementations.md:31`. Aturan Drift bersama hanya mencakup pekerjaan yang tidak terkait.
  fix: Pertahankan status `review only` pada kedua kasus lama. Arahkan implementasi baru ke aturan yang berlaku.
- id: F8
  severity: low
  rule: S19
  path: .agents/skills/file-upload/references/implementations.md:36
  evidence: Status `review only` untuk pemeriksaan byte foto lama hilang. `me.service.ts:86–95` masih memakai MIME, ukuran, dan decode sharp. Signature sudah memeriksa magic bytes sebelum decode.
  fix: Catat pengecualian `review only` khusus untuk foto lama. Gunakan signature sebagai rujukan pemeriksaan sebelum decode.
- id: F9
  severity: low
  rule: C5
  path: .agents/skills/file-upload/references/implementations.md:41
  evidence: Diff menghapus catatan bahwa kebijakan retensi bucket S3 dan batas body nginx produksi belum diverifikasi. Referensi backend masih menyebut retensi, dan referensi frontend masih memberi panduan untuk respons HTML 413.
  fix: Pindahkan setiap catatan ketidakpastian ke bagian yang memuat panduan terkait.
- id: F10
  severity: low
  rule: C5
  path: .agents/skills/sheet-sync/references/implementations.md:37
  evidence: Diff menghapus sumber kuota 60 permintaan per menit per pengguna dan catatan bahwa repo tidak mengujinya. `references/backend.md:32` masih mencantumkan angka itu sebagai aturan.
  fix: Simpan sumber angka dan batas bukti di `backend.md` → Iron rules.
- id: F11
  severity: low
  rule: -
  path: .agents/skills/import-pipeline/references/reference-implementations.md:34
  evidence: Butir 9 merangkum tiga instruksi dalam satu kalimat. `sheet-sync/references/implementations.md:35` juga menggabungkan parsing respons dan tipe label.
  fix: Gunakan satu instruksi per kalimat atau arahkan tiap aturan ke bagian pemiliknya.

Coverage: Seluruh diff round 1 dan delapan file c5 pada `9826d9023678392a87af502f8c237de577b16a38`. Saya memeriksa Brief, Design, Decisions, dan Ledger pada plan mini, audit §B, Writing standard, serta tujuan pointer dan aturan terkait di flow, `feature-plan`, `orchestrator`, QA, dan referensi ketiga skill.

Limitations: `origin/main` tidak tersedia untuk pemeriksaan posisi. Semua bukti untuk review c5 tersedia secara lokal. Pemeriksaan menggunakan pembacaan statis tanpa tes atau gate.

## Dispositions

F1: accepted — `reference-implementations.md` item 10 records the drift only and points to `references/backend.md` → Endpoints for the rule (one key on all four routes and the route guard; import key or module write/create).
F2: accepted — `sheet-sync` and `file-upload` T1: migration steps run only when a migration is needed; without one, drop them and record the inspected model (flow §6.2 step 1).
F3: accepted — both T1 rows point to the migration steps of `import-pipeline/references/plan-rows.md` T1 (`orchestrator` O4) instead of a shortened copy; feature-specific verification stays.
F4: accepted — `cross-track-common.md` → Tier: flow §2 owns the tier rules and the highest tier applies; the "stays Standard" sentence is removed; the Full sentence is under 25 words.
F5: accepted — Plan rows: only the black box and white box rows depend on a QA report; the QA `self-review` and `hand-off` rows stay per `feature-plan` → Task rules, rule 0.
F6: accepted — `file-upload` T1 RED scope restored to `bun test src/<module>`.
F7: accepted — "Review only for the existing endpoint" restored on the PO term document row; "Review only" restored on the sheet `action` column row.
F8: accepted — `me` photo row restored: MIME allowlist only, review only; a new upload checks magic bytes before decode (`hasAllowedImageSignature`). Signature already checks magic bytes, so the row names the photo only.
F9: accepted — the unverified notes moved next to their guidance: retention in `file-upload/references/backend.md`, the nginx body limit in `references/frontend.md`.
F10: accepted — `sheet-sync/references/backend.md` rule 3 states the quota source (Google documentation) and that no repo test checks it.
F11: accepted — import item 9 now records the drift and points to `references/frontend.md` for the standard; the sheet-sync FE row is split into a services row and a drawers row.
