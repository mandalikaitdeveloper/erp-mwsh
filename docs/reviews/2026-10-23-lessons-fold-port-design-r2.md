# DESIGN review r2 — lessons fold port (fix diff)

Reviewer: Codex CLI `gpt-6-luna`, effort medium, `codex exec -s read-only`. Author: Claude Code (claude-opus-5.5). Reviewed commit: `b2bf6f05` (fix diff from `db9b31e6`). Diff: `/tmp/lessons-fold-port/review-b2bf6f05-r2.diff`.

Verdict: APPROVED  
Summary: [Certain] Fix F1: `check` kini menghitung index row, sehingga fold tidak menurunkan jumlah lesson. Tes mencakup hitungan active dan folded.

Findings:
- None.

Coverage: `AGENTS.md`, `CLAUDE.md`, `docs/product-context.md`, diff `/tmp/lessons-fold-port/review-b2bf6f05-r2.diff`, kedua file berubah, laporan r1, `docs/conventions/testing-policy.md`, dan OWASP catalog. `checkSummary` menghitung index row di `.agents/skills/lessons-learned/scripts/lessons.ts:223-229`; perintah `check` memakainya di baris 286-291. Tes fold dan hitungan status ada di `.agents/skills/lessons-learned/scripts/lessons.test.ts:154-163`.

## Dispositions

No findings. Approved at `b2bf6f05`.
