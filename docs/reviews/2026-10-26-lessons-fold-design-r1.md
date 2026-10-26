# DESIGN review r1 — lessons fold 2026-10-26 (L037–L051)

Reviewer: Codex CLI `gpt-6-luna`, effort high, `codex exec -s read-only` (user choice 2026-10-26). Author: Claude Code (claude-opus-5-5). Reviewed commit: `d0adb778`. Diff: `git diff origin/main..d0adb778`.

## Reviewer reply

Verdict: APPROVED
Summary: Semua 15 lesson cocok dengan rule owner, lokasi, dan ID. Satu baris melebihi batas 20 kata; temuan low.

Findings:
- id: F1
  severity: low
  rule: -
  path: .agents/skills/backend-database/references/queries.md:165
  evidence: Instruksi L045 berisi 22 kata, melewati batas 20 kata di `docs/conventions/writing-standard.md:47`.
  fix: Ganti dengan: “Check every locked id; return 404 if any is missing (L045).”

Coverage: Membandingkan 15 rule dengan owner, memeriksa lokasi, konflik sekitar, ID, baris README, rujukan, dan perintah. Tidak menjalankan gate atau test, sesuai instruksi.

Limitations: Tidak membuka file lesson yang dihapus; memakai diff sesuai instruksi. Hasil `lessons.ts check` hanya berdasarkan laporan author.

## Dispositions

- F1 (low, writing standard): accepted with a different wording. The proposed line dropped the condition "from an earlier unlocked read", which is the cause of the lesson. The new line keeps it in 15 words: "After you lock ids from an unlocked read, check that each id came back; else 404 (L045)."
