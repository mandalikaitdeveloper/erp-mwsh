# DESIGN review c2a, round 2 (delta)

Reviewed commit: ae2a8a740eb151cce0ae3f8265bdab60a6f3e8f0 · Reviewer: codex-cli 0.172.0, gpt-6.2-sol, effort high, read-only · Author: claude-opus-5.5 with forks

## Reviewer reply

Verdict: REVISE
Summary: [Certain] Delta mempersempit kondisi keputusan J02 dan masih menyisakan rujukan J05 yang tidak dapat diikuti. Ketiga direktif Redis produksi, cakupan T02, dan pemeriksaan Q1–Q4 tetap tercakup.

Findings:

- id: F1
  severity: medium
  rule: J02
  path: .agents/skills/backend-dev-flow/references/rules/jobs.md:30
  evidence: Delta menambah syarat `with no recovery screen`. Katalog di `.agents/skills/backend-dev-flow/references/rules.md:176` dan panduan di `.agents/skills/backend-jobs/SKILL.md:29` tetap meminta keputusan untuk setiap job terkait perubahan DB yang tidak boleh hilang. Layar pemulihan yang sudah ada tidak menjamin job berjalan.
  fix: Pertahankan kewajiban meminta keputusan untuk semua job terkait perubahan DB yang tidak boleh hilang. Nyatakan bahwa pemulihan manual memerlukan persetujuan pengguna.

- id: F2
  severity: low
  rule: J05
  path: .agents/skills/backend-jobs/references/module-jobs.md:49
  evidence: Rujukan baru `rules/jobs.md` tidak dapat diresolusikan dari file ini. Bagian J05 yang memuat opsi retry ada di `.agents/skills/backend-dev-flow/references/rules/jobs.md:84`.
  fix: Gunakan `../../backend-dev-flow/references/rules/jobs.md` → J05.

- id: F3
  severity: low
  rule: J02, A04
  path: .agents/skills/backend-dev-flow/references/rules/jobs.md:28
  evidence: Delta menambahkan `activity-log clean` sebagai contoh enqueue dari service. `apps/api/src/modules/application/activity-log/activity-log.controller.ts:38` memanggil `getCleanupQueue().add()` langsung dari controller.
  fix: Gunakan import execute dan forecast run sebagai contoh enqueue dari service. Pertahankan aturan bahwa kegagalan enqueue menggagalkan request.

- id: F4
  severity: low
  rule: J02
  path: .agents/skills/backend-dev-flow/references/rules/jobs.md:36
  evidence: Kalimat baru menyebut resync-all sebagai langkah akhir import worker tanpa menyebut kondisi mirror. `.agents/skills/import-pipeline/references/backend.md:116` membatasinya pada modul yang memakai mirror Google Sheets. `apps/api/src/modules/application/suppliers/import/queue/supplier-import.worker.ts:136` juga memeriksa kill switch.
  fix: Sebutkan supplier sebagai contoh dan nyatakan bahwa resync-all berjalan saat sheet sync aktif.

- id: F5
  severity: low
  rule: "-"
  path: .agents/skills/backend-dev-flow/references/rules/jobs.md:46
  evidence: Kalimat pembuka keputusan berisi 22 kata. Kalimat opsi pemulihan manual di baris 53 berisi 21 kata. Opsi relay di baris 49–50 masih menggabungkan enqueue dan penandaan baris terkirim dalam satu kalimat.
  fix: Batasi setiap kalimat prosedural hingga 20 kata. Pisahkan langkah enqueue, penandaan baris, dan penyiapan pemulihan manual.

Coverage: Delta c2a pada `backend-endpoint/SKILL.md`, `module-jobs.md`, dan `setup.md`, beserta perubahan J02 dan J08 di file pemilik. Keenam disposisi putaran pertama diperiksa. Pemeriksaan silang mencakup plan mini bagian Brief, Design, Decisions, dan Ledger, audit §B C1–C30, Writing standard di `AGENTS.md`, flow §6.4, serta pemilik T02, S01, J05, dan J07.

Limitations: `team:whoami` tidak dapat membaca `origin/main`. Bukti untuk commit yang ditinjau tersedia secara lokal. Tes dan gate tidak dijalankan sesuai instruksi.

## Dispositions

F1: accepted — the "with no recovery screen" condition is removed from the J02 table row and the decision sentence; every DB-linked job that must never be lost is an open decision; option 3 needs the user's approval of manual recovery.
F2: accepted — `module-jobs.md` pointer now reads `../../backend-dev-flow/references/rules/jobs.md` → J05.
F3: accepted — same fix as c1 F2.
F4: accepted — the worker sentence names `enqueueSupplierSheetResyncAll()` and "when sheet sync is on" (`SUPPLIER_SHEET_SYNC_ENABLED` in `supplier-import.worker.ts`).
F5: accepted — the decision sentence and the option 3 sentences are split to 20 words or less; relay steps are two sentences.
