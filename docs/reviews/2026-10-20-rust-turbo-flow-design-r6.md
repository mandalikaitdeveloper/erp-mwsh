# Review — rust-turbo-flow, DESIGN (workflow docs), round 6 (extra round, user approved)

- Reviewed commit: c2145b89 (base 1594b5d5)
- Reviewer: Codex CLI 0.163.0, model gpt-6-luna, reasoning effort high, `codex exec -s read-only`
- Author: Claude Code (claude-opus-5-5)

## Reviewer reply

```text
Verdict: REVISE
Summary: **[Certain]** Ada tiga temuan medium: satu dokumen masih mengarahkan penggunaan lefthook yang sudah dihapus, satu template plan memiliki dependensi yang hilang, dan satu rujukan menjanjikan review pasc merge yang tidak dilakukan oleh `feature-execute`.

Findings:
- id: F1
  severity: medium
  rule: -
  path: docs/conventions/check-conventions.md:71-87
  evidence: Bagian “Auto-gates (wired)” menyatakan lefthook dipasang saat `bun install`, menawarkan `--no-verify`, dan menyebut CI berjalan pada `dev/staging/main`. Ini bertentangan dengan `docs/ai-development-flow.md` §8.2 yang menetapkan tidak ada hooks serta kebijakan branch `main` saja.
  fix: Ganti bagian ini dengan lokasi gate eksplisit saat ini dan target CI yang benar, atau hapus bagian yang sudah tidak berlaku.
- id: F2
  severity: medium
  rule: -
  path: .agents/skills/import-pipeline/references/plan-rows.md:3-9
  evidence: Instruksi menyuruh menghapus T1 jika import hanya memakai tabel yang ada, tetapi T2 tetap memiliki `Depends: T1`. Planner yang mengikuti instruksi itu menghasilkan dependensi ke task yang tidak ada.
  fix: Jelaskan bahwa setelah menghapus T1, T2 tidak memiliki dependensi; pertahankan dependensi T2 pada T1 hanya jika T1 dibuat.
- id: F3
  severity: medium
  rule: -
  path: .agents/skills/frontend-security-review/SKILL.md:40-45
  evidence: Teks menyatakan review CODE setelah merge dilakukan oleh `orchestrator` O7 atau `feature-execute` §4. O7 memang melakukan integrasi dan review seluruh branch, tetapi §4 `feature-execute` menetapkan gate per track; tidak ada review seluruh branch setelah merge di sana. Akibatnya, route-side items yang ditandai “verify after merge” tidak punya langkah verifikasi pasc merge pada alur `feature-execute`.
  fix: Tambahkan langkah review integrasi pasc merge ke alur `feature-execute`, atau ubah teks agar tidak menyatakan §4 sebagai review seluruh branch dan tentukan tempat verifikasi route yang sebenarnya.

Coverage: Membaca `AGENTS.md`, `CLAUDE.md`, `docs/product-context.md`, `docs/ai-development-flow.md`, `.agents/prompt-review.md`, delta round 6 secara penuh, dan catatan round 5. Memeriksa lima skill lintas-track beserta referensi yang tersedia, `docs/conventions/discovery.md`, `rules/owasp.md`, aturan S20–S26 di `rules/security.md`, `.claude/settings.json`, alur `feature-execute` dan `orchestrator`, serta seluruh rujukan contract-lock dan pemeriksaan route melalui pencarian branch. Membandingkan skill ERP lama yang dihapus dengan penggantinya.
Limitations: Tidak menjalankan tes atau gate sesuai instruksi. Izin Claude dan perilaku tool tidak diuji saat runtime. Tidak memeriksa setiap paragraf skill yang tidak terkait alur, contract lock, atau route satu per satu.```

## Author dispositions

- F1 (medium) — accepted, fixed. `docs/conventions/check-conventions.md` → Gates: no Git hooks; checks run in `branch-finish` and in CI on `main`. The same stale lefthook text in `frontend-check-conventions.md` was fixed too.
- F2 (medium) — accepted, fixed. `import-pipeline/references/plan-rows.md`: when T1 is dropped, T2 has no dependency.
- F3 (medium) — accepted, fixed. `feature-execute` §4 adds a whole-branch CODE review for two-track plans after both tracks pass their gates or merge; it checks every "verify after merge" item against the real routes and runs strict parity. `frontend-security-review` now points to it.
