# DESIGN review c1, round 2 (delta)

Reviewed commit: ae2a8a740eb151cce0ae3f8265bdab60a6f3e8f0 · Reviewer: codex-cli 0.172.0, gpt-6.2-sol, effort high, read-only · Author: claude-opus-5.5 with forks

## Reviewer reply

Verdict: REVISE

Summary: [Certain] Delta c1 memperluas kondisi J02 yang mewajibkan request gagal saat enqueue gagal. Contoh activity-log clean juga menunjukkan lokasi enqueue yang keliru, dan opsi outbox masih menggabungkan langkah berurutan.

Findings:

- id: F1
  severity: medium
  rule: J02
  path: .agents/skills/backend-dev-flow/references/rules/jobs.md:28
  evidence: Panduan asal di `0387f9325:.agents/skills/backend-jobs/references/outbox.md:18` mewajibkan request gagal jika job adalah satu-satunya efek. Kondisi baru juga mencakup request yang melakukan penulisan DB independen. Pengguna dapat mengulang request setelah penulisan itu berhasil.
  fix: Batasi aturan gagal dan coba lagi pada request yang efeknya hanya enqueue.

- id: F2
  severity: low
  rule: J02 / A04
  path: .agents/skills/backend-dev-flow/references/rules/jobs.md:28
  evidence: Baris ini menambahkan activity-log clean sebagai contoh enqueue dari service. `enqueueCleanHandler` memanggil `getCleanupQueue().add()` langsung dari controller di `apps/api/src/modules/application/activity-log/activity-log.controller.ts:38`. Panduan `.agents/skills/backend-jobs/references/module-jobs.md:100` mengarahkan enqueue melalui service.
  fix: Gunakan import execute dan forecast run sebagai contoh enqueue dari service. Sebut activity-log clean hanya sebagai contoh request yang gagal saat enqueue gagal.

- id: F3
  severity: low
  rule: Writing standard
  path: .agents/skills/backend-dev-flow/references/rules/jobs.md:46
  evidence: Kalimat “For the open decision … stop and ask the user” berisi 22 kata. Pada baris 49–50, instruksi relay masih menggabungkan enqueue dan penandaan baris sebagai terkirim dalam satu kalimat.
  fix: Pendekkan instruksi keputusan hingga maksimal 20 kata. Pisahkan enqueue dan penandaan status menjadi dua kalimat.

Coverage: Seluruh delta c1 dari `9826d9023` ke `ae2a8a740`, mencakup 10 berkas berubah. Saya memeriksa 15 temuan ronde pertama beserta disposisinya, Brief, Design, Decisions, dan Ledger pada plan mini, audit §B, serta rujukan aturan dan kode terkait.

Limitations: `team:whoami` tidak dapat memverifikasi posisi dari `origin/main`. Bukti review tersedia secara lokal. Tidak ada berkas yang diubah. Tidak ada tes atau gate yang dijalankan.

## Dispositions

F1: accepted — `rules/jobs.md` J02 table: the direct-enqueue row now applies only when "the job is the only effect of the request" (as the old `outbox.md`).
F2: accepted — activity-log clean removed from the service-enqueue examples (its controller calls `getCleanupQueue().add()`); examples are import execute and forecast run.
F3: accepted — the open-decision sentence is under 20 words; the relay option splits enqueue and "marks the row sent" into two sentences.
