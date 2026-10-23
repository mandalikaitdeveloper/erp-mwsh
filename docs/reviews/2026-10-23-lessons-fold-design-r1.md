# DESIGN review r1 — lessons fold 2026-10-23

Reviewer: Codex CLI `gpt-6-luna`, effort medium, `codex exec -s read-only`. Author: Claude Code (claude-opus-5.5). Reviewed commit: `cc69a470` (base `54b5c1f6`). Approved fold table: `/tmp/lessons-fold-port/fold-table-approved.md` (user approval 2026-10-23). Deleted files listed apart (36 entry files).

Verdict: REVISE  
Summary: [Certain] Dua baris hasil fold tidak mempertahankan seluruh kondisi aturan index. Baris lain yang diperiksa selaras dengan tabel fold; pemeriksaan tetap read-only.

Findings:
- id: F1
  severity: low
  rule: -
  path: docs/conventions/testing-policy.md:89
  evidence: Index L033 meminta “run affected tests and tsc only” saat memperbaiki. Baris baru hanya melarang full gate antar-round dan memerintahkannya setelah round terakhir.
  fix: Pertahankan batasan affected tests dan tsc pada baris hasil fold.
- id: F2
  severity: low
  rule: H06
  path: .agents/skills/backend-dev-flow/references/rules.md:129
  evidence: Index L034 juga menyebut “add a new field elsewhere.” Kalimat tambahan hanya melarang penambahan key pada schema `.strict()` yang dibaca client ter-deploy.
  fix: Sertakan arahan “add a new field elsewhere” atau jelaskan lokasi alternatif secara spesifik.

Coverage: Diff dan tabel fold; seluruh 36 baris index; `AGENTS.md`, `CLAUDE.md`, `docs/product-context.md`; baris pemilik yang ditambah atau diubah; pencarian referensi lesson entry yang dihapus pada dokumen live. OWASP report block:

## Dispositions

- F1 (low) accepted. The L033 line keeps "while fixing, run affected tests and tsc only". `c052b2ff`.
- F2 (low) accepted. The L034 line keeps "add the data in a new field elsewhere". `c052b2ff`.

Lessons: none — both were dropped conditions in a rewrite; the Fold step 4 rule ("keep every condition") already covers it.
