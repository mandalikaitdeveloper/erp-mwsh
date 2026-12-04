# CODE review r1 — main backend-integration CI job

Reviewed commit: 2fb69b9f6
Reviewer: Codex CLI 0.172.0, gpt-6-luna, effort medium, `codex exec -s read-only` (second account)

Verdict: REVISE
Summary: [Certain] Job dan perubahan tes sesuai diff; job ini juga berjalan untuk PR ke `main` pada runner self-hosted yang menerima kode PR.

Findings:
- id: F1
  severity: high
  rule: -
  path: .github/workflows/sop-gate.yml:222
  evidence: Workflow memicu job untuk PR ke `main`, checkout kode PR, lalu menjalankan `bun install` dan tes di runner self-hosted persisten. Kode PR tak tepercaya dapat mengakses runner atau sumber daya yang tersedia baginya.
  fix: Jalankan PR dari runner GitHub-hosted. Jika perlu self-hosted, gunakan runner sekali pakai dan terisolasi, serta batasi job tersebut ke kode tepercaya.

Coverage: Membaca diff, job workflow lengkap, checker workflow, tes yang berubah, dan instruksi serta isi lesson L388. Pemeriksaan mengikuti konteks bahwa cherry-pick dan tes lokal sudah diverifikasi.
Limitations: Tidak menjalankan Git atau tes, sesuai instruksi. Tidak memeriksa konfigurasi runner GitHub atau workflow staging di luar materi yang diberikan.

## Dispositions

- F1 (high): accepted. The user chose the hosted runner (2026-12-04). The job keeps `REDIS_DB: "1"` and 45 minutes on `ubuntu-24.04` (50c14190a); L388 updated.
