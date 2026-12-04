# DESIGN review c8, round 3 (delta)

Reviewed commit: 2269f8bd9c967355eab8e74a7aa7d7fc95c7aeae · Reviewer: codex-cli 0.172.0, gpt-6.2-sol, effort high, read-only · Author: claude-opus-5.5 with forks

## Reviewer reply

Verdict: REVISE  
Summary: [Certain] Ronde 3 memulihkan syarat `.env`, penjelasan fallback tipe API, dan rujukan verifikasi browser. Waktu build API untuk O4 dan O5 masih belum tegas. Validasi probe, cakupan catatan review Fast, dan dua duplikasi aturan juga perlu diperbaiki.

Findings:
- id: F1
  severity: medium
  rule: L024
  path: .agents/skills/orchestrator/references/worktree-env.md:38
  evidence: Langkah 7 hanya menyebut typecheck web pertama. O4 dan O5 merujuk balik ke panduan setup tanpa menetapkan batas waktu build. Sebelum compaction, O5 langkah 6 mewajibkan build sebelum typecheck pertama untuk worktree `be` dan `contract`.
  fix: Nyatakan kedua batas waktu di langkah 7. Untuk O4 dan O5, jalankan build sebelum typecheck pertama. Untuk setup umum, jalankan build sebelum typecheck web pertama.
- id: F2
  severity: low
  rule: C4
  path: .agents/skills/orchestrator/references/roster.md:111
  evidence: Baris lama mencakup kombinasi yang belum pernah diuji. Baris baru hanya menyebut hasil terakhir yang gagal. O3 menyuruh menjalankan probe yang belum ada, tetapi tabel validasi kehilangan kondisi tersebut.
  fix: Nyatakan bahwa validasi gagal jika belum ada hasil yang cocok atau hasil terakhir gagal. Pertahankan rujukan ke `transports.md` §4.
- id: F3
  severity: low
  rule: C4
  path: docs/testing/agent-transport-probes.md:63
  evidence: Pembuka menandai Model fit sebagai riwayat. Baris 63–69 masih memerintahkan pembaca mengusulkan model, memilih effort, dan mencatat effort. `roster.md:96–102` sudah memuat instruksi tersebut.
  fix: Tulis ulang butir itu sebagai hasil probe. Pertahankan rujukan ke `roster.md` §2 untuk instruksi aktif.
- id: F4
  severity: low
  rule: C8
  path: .agents/skills/feature-execute/SKILL.md:125
  evidence: `feature-execute` menyebut flow §7 sebagai pemilik, lalu menyalin pola nama lengkap. `gate-protocol.md:62–67` juga menyalin pola sambil menambahkan nilai `<track>` per sisi.
  fix: Rujuk flow §7 untuk pola nama. Pertahankan nilai `<track>` dan cakupan sumber di tabel `gate-protocol.md`.
- id: F5
  severity: low
  rule: "-"
  path: .agents/skills/branch-finish/SKILL.md:31
  evidence: Frasa `a docs or chore job on the listed paths` menyiratkan bahwa catatan review hanya wajib pada path tersebut. Flow §2.0 juga mengizinkan reviewer untuk `chore` di luar daftar ketika pengguna memintanya.
  fix: Wajibkan catatan review untuk setiap job Fast yang memiliki reviewer. Rujuk flow §2.0 untuk penetapan reviewer.
- id: F6
  severity: low
  rule: Writing standard
  path: .agents/skills/branch-finish/SKILL.md:31
  evidence: Kalimat baru tentang catatan review Fast berisi 28 kata. Batas kalimat deskriptif adalah 25 kata.
  fix: Tulis kewajiban catatan review sebagai satu instruksi singkat. Letakkan rujukan penetapan reviewer di kalimat terpisah.

Coverage: `AGENTS.md` bagian Writing standard dan Workflow, standar penulisan lengkap, Brief, Design, Decisions, dan Ledger pada plan mini, audit §B C1–C30, serta disposisi F1–F7 ronde 2. Saya mencocokkan seluruh delta c8 dengan commit `2269f8bd9` dan memeriksa rujukannya di flow §2, §6.4, dan §7, `gate-protocol`, `frontend-testing` FQ06, serta konfigurasi API dan web.  
Limitations: `team:whoami` tidak dapat membaca `origin/main`. Bukti review tersedia di commit lokal. Tes dan gate tidak dijalankan sesuai instruksi.

## Dispositions

F1: accepted — `orchestrator/references/worktree-env.md` step 7 states both points: general setup builds before the first web type check; under O4 and O5 a `be` or `contract` worktree builds before its first type check.
F2: accepted — `roster.md` smoke-test check fails when no matching run exists or the latest matching run did not pass.
F3: accepted — `docs/testing/agent-transport-probes.md` Model fit bullets are results only; the active proposals point to `roster.md` §2.
F4: accepted — `feature-execute/SKILL.md` §4 no longer copies the name pattern; it names flow §7 as owner and the `gate-protocol.md` table for the `<track>` value.
F5: accepted — `branch-finish/SKILL.md` §1 Fast bullet applies to every Fast job with a reviewer; flow §2.0 sets when a job has one.
F6: accepted — the same bullet is split into short sentences.
