# DESIGN review s7, round 1

Reviewed commit: 0e02f00240898b20e802aa4ff46b4a62296976d4 · Reviewer: codex-cli 0.172.0, gpt-6.2-sol, effort high, read-only · Author: claude-opus-5.5
Slice files: see `/tmp/skill-guidance-fixes/files-s7.txt` (listed below)

- .agents/skills/orchestrator/SKILL.md
- .agents/skills/orchestrator/references/roster.md
- .agents/skills/orchestrator/references/transports.md
- .agents/skills/lessons-learned/references/template.md
- .agents/skills/module-documentation/templates/postman-folder.json.tmpl

## Reviewer reply

Verdict: REVISE
Summary: [Certain] Template Postman masih menetapkan dua nilai `take` untuk permintaan yang sama. Panduan review dan penyiapan database juga masih memuat beberapa instruksi yang perlu diselaraskan.

Findings:

- id: F1
  severity: medium
  rule: W13
  path: .agents/skills/module-documentation/templates/postman-folder.json.tmpl:19
  evidence: `url.raw` pada baris 14 memakai `take=20`, tetapi `url.query` masih menetapkan `25`. Template API pada baris 18 menetapkan default `20`. Contoh Charge Category dalam koleksi memakai `20` di kedua tempat.
  fix: Ubah `url.query` untuk `take` menjadi `"20"`.

- id: F2
  severity: low
  rule: W4
  path: .agents/skills/orchestrator/references/review-loop.md:15
  evidence: Tabel prosedur masih mencantumkan DESIGN dan PLAN sebagai tahap terpisah tanpa petunjuk untuk Standard. `docs/ai-development-flow.md:404` dan `orchestrator/SKILL.md:41` menetapkan satu review gabungan pada O2.
  fix: Jelaskan bahwa Standard memakai tahap PLAN sekali untuk meninjau delta dokumen modul dan plan bersama. Pertahankan batas dua ronde di roster.

- id: F3
  severity: low
  rule: W7
  path: .agents/skills/lessons-learned/references/template.md:39
  evidence: Judul contoh masih berbunyi “Keep one review slice under 30 files”. Aturan pada baris 56 dan `.agents/prompt-review.md:80` menetapkan maksimal 10 file.
  fix: Ubah judul contoh agar menyebut maksimal 10 file.

- id: F4
  severity: low
  rule: W8
  path: .agents/skills/orchestrator/references/transports.md:35
  evidence: Frasa “the name must contain `_test`” juga muncul di `orchestrator/SKILL.md:87`. Pola `/_test(?:$|_)/` pada `apps/api/src/test/test-environment.ts:78` menolak `flamboyan_testbe` meski nama itu mengandung `_test`.
  fix: Di kedua lokasi, jelaskan bahwa `_test` harus berada di akhir nama atau langsung diikuti `_`.

- id: F5
  severity: low
  rule: W8
  path: .agents/skills/orchestrator/SKILL.md:172
  evidence: Kalimat “the test guard refuses equal ones” tidak menyebut jenis pengujian. `apps/api/src/test/test-environment.ts:38`–45 membandingkan indeks Redis dengan development hanya pada jalur serial. Komentar pada baris 63–64 mengizinkan indeks yang sama pada server Redis terpisah untuk pengujian paralel.
  fix: Kaitkan pemeriksaan indeks development dengan pengujian serial. Pertahankan instruksi konfigurasi `.env.test` untuk track.

- id: F6
  severity: low
  rule: Writing standard 7
  path: .agents/skills/orchestrator/references/transports.md:36
  evidence: Kalimat dari “It must differ” hingga kutipan pesan kesalahan berisi 28 kata jika kutipan dihitung. Kalimat itu menggabungkan instruksi pengisian URL, kondisi penolakan, dan pesan kesalahan.
  fix: Pisahkan instruksi pengisian URL dari penjelasan kondisi penolakan. Letakkan kutipan pesan kesalahan di baris tersendiri.

- id: F7
  severity: low
  rule: Writing standard 8
  path: .agents/skills/module-documentation/templates/postman-folder.json.tmpl:2
  evidence: “Remove _comment and check that the JSON is valid before you save” menggabungkan penghapusan dan validasi. Validasi dilakukan setelah penghapusan.
  fix: Tulis dua instruksi. Gunakan “Remove `_comment`.” lalu “Validate the JSON before you save.”

Coverage: Lima file dalam diff s7, plan mini bagian Brief, Design, Decisions, dan Ledger, serta audit §A dengan fokus W4, W7, W8, dan W13. Pemeriksaan silang mencakup aturan penulisan, backend, dan frontend di `AGENTS.md`, flow §6.4 dan §7, rule 8 pada prompt review, `review-lessons.md`, `review-loop.md`, `feature-plan`, `assertTestEnvironment`, template API, dan contoh Charge Category dalam koleksi Postman.

Limitations: `team:whoami` tidak dapat membaca `origin/main`. Bukti untuk temuan tersedia pada commit yang ditinjau. Tes dan gate tidak dijalankan sesuai instruksi.
## Dispositions

F1: accepted — module-documentation/templates/postman-folder.json.tmpl: `url.query` take is "20", same as `url.raw`; the JSON still parses.
F2: accepted — orchestrator/references/review-loop.md PLAN row: Standard runs one combined DESIGN+PLAN review of the module docs delta and the plan (flow §7).
F3: accepted — lessons-learned/references/template.md example title: "Keep one review slice at 10 files or fewer".
F4: accepted — orchestrator/SKILL.md and orchestrator/references/transports.md: the name must end with `_test` or contain `_test_` (/_test(?:$|_)/).
F5: accepted — orchestrator/SKILL.md: a serial run (`test:serial`, a scoped `test <path>`) refuses equal REDIS_DB indexes; parallel workers use the test Redis on 6380 (assertWorkerRedis).
F6: accepted — orchestrator/references/transports.md: the DATABASE_URL bullet is split into short sentences; the error text is its own sentence.
F7: accepted — postman-folder.json.tmpl `_comment`: "Remove _comment. Validate the JSON before you save."
