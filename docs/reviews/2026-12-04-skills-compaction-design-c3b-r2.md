# DESIGN review c3b, round 2 (delta)

Reviewed commit: ae2a8a740eb151cce0ae3f8265bdab60a6f3e8f0 · Reviewer: codex-cli 0.172.0, gpt-6.2-sol, effort high, read-only · Author: claude-opus-5.5 with forks

## Reviewer reply

Verdict: REVISE
Summary: [Certain] Delta ronde 2 memulihkan aturan pelaporan dan format bukti. Prosedur browser masih menyimpang dari pembagian tanggung jawab C20. Kondisi berhenti pada scan juga dapat melewatkan pencatatan hasil di laporan bug.

Findings:

- id: F1
  severity: medium
  rule: C20, FQ06
  path: docs/testing/browser-ui.md:12
  evidence: Audit §B C20 menetapkan `browser-ui.md` sebagai pemilik browser gate. Langkah baru hanya menyebut persetujuan dan port. Prosedur di `frontend-testing/SKILL.md:138–154` juga mewajibkan matriks, skrip, dan persiapan fixture sebelum browser dibuka.
  fix: Pindahkan prosedur lengkap ke `browser-ui.md` sesuai C20. Arahkan skill ke bagian tersebut.

- id: F2
  severity: medium
  rule: C20
  path: docs/testing/browser-ui.md:32
  evidence: `Check only the states that the change touches` membatasi cakupan. Kalimat berikutnya mewajibkan tiga state data-fetching, termasuk saat perubahan tidak menyentuhnya. Teks sebelum kompaksi menyatakan ketentuan kedua sebagai pengecualian.
  fix: Tulis `Check the states that the change touches. For a data-fetching UI, also check the error, loading, and empty states.`

- id: F3
  severity: medium
  rule: C11
  path: .agents/skills/backend-code-review/references/gate-protocol.md:85
  evidence: Langkah 6 berhenti jika `Re-review:` sudah memuat hasil PASS. Langkah 7 menjadi satu-satunya langkah yang mencatat hasil di `Security:`. Jika bukti sudah cocok dan laporan bug belum memuat hasil, pencatatan terlewat. `bug-fix/SKILL.md:149` mewajibkan kedua catatan.
  fix: Untuk Bug dan hotfix, pastikan `Security:` memuat hasil scan sebelum menerapkan kondisi berhenti.

- id: F4
  severity: low
  rule: T02
  path: .agents/skills/frontend-security-review/SKILL.md:16
  evidence: Pointer S01 mencapai bagian yang benar. Path `rules/testing.md` tidak ada relatif terhadap skill frontend ini. T02 berada di `.agents/skills/backend-dev-flow/references/rules/testing.md:15`.
  fix: Gunakan `../backend-dev-flow/references/rules/testing.md` untuk pointer T02.

- id: F5
  severity: low
  rule: ASD-STE100 8
  path: docs/testing/browser-ui.md:12
  evidence: Langkah 1 menggabungkan permintaan persetujuan dan pengaturan port. Temuan ronde 1 juga masih terbuka di baris 15–16, yang menggabungkan eksekusi `bun run check` dan pelaporan. `gate-protocol.md:90` menggabungkan commit dan pengulangan scan.
  fix: Tulis setiap tindakan berurutan dalam kalimat tersendiri.

Coverage: Diff c3b ronde 2 terhadap commit `ae2a8a740eb151cce0ae3f8265bdab60a6f3e8f0`. Semua disposisi F1–F12 ronde 1. Plan mini bagian Brief, Design, Decisions, dan Ledger, serta audit §B C1–C30. Rujukan mencakup Writing standard, flow §§5–7, S01, T02, Report rules, Security evidence file and scan loop, Browser and E2E gate, kebijakan pengujian, dan Close-out.

Limitations: `team:whoami` gagal membaca `origin/main`. Bukti review tersedia pada commit lokal. Pemeriksaan dilakukan secara baca-saja, tanpa menjalankan tes atau gate.

## Dispositions

F1: partly accepted — `browser-ui.md` Setup step 1 now names the full `frontend-testing` → Browser and E2E gate procedure (the yes, case matrix and script, fixtures, worktree ports, login). The procedure itself stays in `frontend-testing`: its steps cite folded lessons (L058, L205, L053, L252, L269, L152, L221) whose index owner is `frontend-testing/SKILL.md`; a move would break `lessons.ts check` (round 1 disposition). `browser-ui.md` owns the matrix and evidence format.
F2: accepted — `browser-ui.md`: "Check the states that the change touches. For a data-fetching UI, also check the error, loading, and empty states."
F3: accepted — same fix as c3a F2: `gate-protocol.md` step 6 records `Security:` before the stop condition.
F4: accepted — `frontend-security-review/SKILL.md` T02 pointer uses `../backend-dev-flow/references/rules/testing.md`.
F5: accepted — `browser-ui.md` Setup step 3 split into steps 3 and 4; `gate-protocol.md` step 11 split ("Commit the fix. Repeat from step 5.").
