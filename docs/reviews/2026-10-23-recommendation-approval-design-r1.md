# DESIGN review r1 — workflow docs slice B (branch feature/recommendation-approval)

Reviewer: Codex CLI `gpt-6.1-sol`, effort medium, `codex exec -s read-only`. Builder: Claude Code (claude-opus-5.5). Reviewed commit: `5dbe58c5` (base `5451bd3a`). Diff: `/tmp/recommendation-approval/review-5dbe58c5-B.diff`; 18 added or modified files, 17 deleted review records listed apart.

Verdict: REVISE
Summary: [Certain] Evidence L002–L011 kehilangan rujukan yang dapat ditelusuri. L029 juga memiliki dua kesalahan format. Pencarian tidak menemukan nama proyek terlarang atau tautan tersisa ke review yang dihapus.

Findings:

- id: F1
  severity: medium
  rule: .agents/skills/lessons-learned/references/template.md:31
  path: docs/lessons/L002-review-slices-under-30-files.md:24
  evidence: Evidence berubah menjadi “Adopted on 2026-10-20 from an earlier project.” L003–L011 memakai kalimat sama. Kalimat ini tidak menunjuk commit, review, atau test sebagaimana template:33.
  fix: Cantumkan commit ERP yang menerapkan guard, atau ringkasan bukti terverifikasi tanpa nama proyek lain.

  Disposition: accepted. L001–L011 Evidence now names commit `a3f5bf11` (2026-10-20), the ERP commit that added the lessons (L001 also keeps `e48ef18d`, its guard). The text says the source incident came from an earlier project whose records are not in this repo. It does not claim that `a3f5bf11` added every guard: that commit does not touch the L010 guard, and L008 has none.

- id: F2
  severity: low
  rule: .agents/skills/lessons-learned/SKILL.md:47
  path: docs/lessons/L029-api-tests-use-package-timeout.md:3
  evidence: Metadata memakai `Source: incident`. Pilihan sah hanya `execution`, `review`, `verify`, `security`, `browser`, dan `user`. `scripts/lessons.ts:23` menetapkan daftar sama.
  fix: Gunakan `Source: execution`.

  Disposition: accepted. `Source: execution`.

- id: F3
  severity: low
  rule: .agents/skills/lessons-learned/references/template.md:6
  path: docs/lessons/L029-api-tests-use-package-timeout.md:1
  evidence: Judul “Run targeted API tests with the package timeout” memiliki sembilan kata. Template membatasi judul maksimal lima kata.
  fix: Gunakan judul seperti “Use the package test timeout”.

  Disposition: accepted. Title: "Use the package test timeout".

Coverage: Seluruh diff B dan 18 file manifest: `review-lessons.md`, `template.md`, L001–L012, L016, L029, indeks lessons, serta seluruh `fg-builder-uit.md`. Membaca AGENTS.md, CLAUDE.md, writing-standard, dan prompt-review. Memeriksa rujukan guard, script lessons, timeout package, ledger T2, bukti L012, serta referensi ke 17 file deleted.

Limitations: Isi review yang dihapus tidak disediakan. SHA tidak diverifikasi melalui git sesuai larangan. RTK.md tidak tersedia. Tes dan gate tidak dijalankan; hasil author tidak diverifikasi ulang.

Author re-check after the fixes: `bun .agents/skills/lessons-learned/scripts/lessons.ts check` → `lessons: ok (29 entries)` (one pre-existing warning on L027). Note: `scripts/lessons.ts check` did not flag `Source: incident` or the nine-word title; the check does not validate them.
