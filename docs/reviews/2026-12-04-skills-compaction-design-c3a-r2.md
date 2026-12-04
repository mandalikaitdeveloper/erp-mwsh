# DESIGN review c3a, round 2 (delta)

Reviewed commit: ae2a8a740eb151cce0ae3f8265bdab60a6f3e8f0 · Reviewer: codex-cli 0.172.0, gpt-6.2-sol, effort high, read-only · Author: claude-opus-5.5 with forks

## Reviewer reply

Verdict: REVISE
Summary: [Certain] Perbaikan L091 memulihkan pemisahan target migrasi, tetapi perintah untuk checkout utama kehilangan direktori kerja. Protokol scan juga dapat berhenti sebelum hasil scan dicatat di laporan bug.

Findings:
- id: F1
  severity: medium
  rule: L091
  path: .agents/skills/backend-verify/SKILL.md:88
  evidence: Baris baru memberi `bun run test:setup` untuk checkout utama tanpa menyebut direktori kerja. Skrip itu hanya terdaftar di `apps/api/package.json:30`. Perintah sebelum compaction dan `AGENTS.md:382` menyertakan `--cwd apps/api`.
  fix: Pulihkan `bun run --cwd apps/api test:setup` pada baris checkout utama.
- id: F2
  severity: medium
  rule: L158
  path: .agents/skills/backend-code-review/references/gate-protocol.md:85
  evidence: Langkah 6 berhenti jika `Re-review:` sudah memuat keluaran PASS yang sama. Pencatatan ke `Security:` ada setelah kondisi berhenti, padahal `.agents/skills/bug-fix/SKILL.md:149` mewajibkan pencatatan itu untuk bugfix dan hotfix.
  fix: Catat keluaran scan di `Security:` sebelum kondisi berhenti. Pertahankan kondisi berhenti untuk mencegah pembaruan evidence yang identik.
- id: F3
  severity: low
  rule: C11
  path: .agents/skills/backend-code-review/references/gate-protocol.md:65
  evidence: Format evidence backend yang baru mewajibkan `<track>`. Contoh yang merujuk evidence di `.agents/skills/backend-verify/SKILL.md:104` masih memakai `<date>-<topic>-security.md`.
  fix: Tambahkan `<track>` pada contoh laporan backend.
- id: F4
  severity: low
  rule: C11
  path: .agents/skills/backend-code-review/references/gate-protocol.md:73
  evidence: Template bersama kini mewajibkan daftar bernomor untuk backend dan frontend. Pada `0387f9325`, hanya template frontend yang mewajibkan penomoran. Template backend menerima daftar dengan rule ID.
  fix: Batasi syarat penomoran pada evidence frontend.
- id: F5
  severity: low
  rule: C27
  path: .agents/skills/backend-code-review/references/gate-protocol.md:52
  evidence: Kalimat yang mewajibkan laporan menyebut setiap langkah dengan bukti yang dipakai ulang mengutip `testing-policy.md`. Bagian tersebut mewajibkan pemisahan hasil lama dan baru, tetapi tidak menetapkan daftar per langkah.
  fix: Letakkan syarat daftar per langkah di `testing-policy.md` bagian `Bounded execution and verification`. Arahkan laporan verify ke bagian itu.
- id: F6
  severity: low
  rule: "-"
  path: .agents/skills/backend-code-review/references/gate-protocol.md:90
  evidence: `Commit, then repeat from step 5` menggabungkan dua tindakan berurutan dalam satu kalimat. Writing standard mengizinkan dua tindakan hanya jika keduanya berlangsung bersamaan.
  fix: Tulis `Commit the fix. Repeat from step 5.`

Coverage: Seluruh delta c3a pada commit `ae2a8a740eb151cce0ae3f8265bdab60a6f3e8f0` dan seluruh disposisi putaran pertama. Saya memeriksa Writing standard, Brief, Design, Decisions, Ledger, audit §B, serta rujukan aturan, review, evidence, verifikasi, dan migrasi. `backend-testing/SKILL.md` tercantum dalam slice tanpa perubahan pada putaran ini.
Limitations: `team:whoami` gagal membaca `origin/main`. Bukti lokal untuk putusan tersedia. Tes dan gate tidak dijalankan sesuai instruksi.

## Dispositions

F1: accepted — `backend-verify/SKILL.md` fix table: main checkout runs `bun run --cwd apps/api test:setup` (L091).
F2: accepted — `gate-protocol.md` scan loop: step 6 now puts the output in the bug report's `Security:` line before the stop condition (step 7); steps renumbered.
F3: accepted — `backend-verify/SKILL.md` report example uses `docs/reviews/<date>-<topic>-be-security.md`.
F4: accepted — `gate-protocol.md` evidence `Findings:` label: backend a list with rule IDs; frontend a numbered list with file:line and rule ID (as before compaction).
F5: accepted — `gate-protocol.md` Report rules: "A verify report says which evidence it reused" (the old verify-skill rule), with reuse pointed to `testing-policy.md` → Bounded execution and verification; the per-step claim is removed.
F6: accepted — `gate-protocol.md` step 11: "Commit the fix. Repeat from step 5."
