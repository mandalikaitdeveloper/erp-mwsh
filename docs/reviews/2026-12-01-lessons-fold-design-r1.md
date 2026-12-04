# Review: lessons fold 2026-12-01 — DESIGN round 1

Reviewed commit: faf518e34 · Base: e7ff6088d (origin/staging) · Stage: DESIGN (workflow docs, lessons fold)
Reviewer: Codex CLI · Model: gpt-6-luna · Effort: medium · Mode: `codex exec -s read-only`, three parallel slices
Reviewer choice: the approved plan mini names a Codex DESIGN review (`docs/plans/2026-12-01-lessons-fold.md`).

Slices: A = backend skills (8 files), B = process skills and the plan mini (8 files), C = docs, frontend skills, and the index (10 files).

## Slice A reply

Verdict: REVISE
Summary: [Certain] Satu baris menghilangkan pemeriksaan yang diperlukan untuk memastikan Redis pada port 6380 adalah Redis tes yang dikelola. Karena itu, pemeriksaan port saja tidak menjaga tujuan lesson L378.

Findings:
- id: A-F1
  severity: medium
  rule: L378
  path: .agents/skills/backend-testing/SKILL.md:108
  evidence: “confirm that the test Redis answers on 6380 and a Redis on 6379” hanya memeriksa respons pada kedua port. Lesson L378 mensyaratkan pencocokan server dengan Redis tes yang dikelola, karena PONG saja tidak menunjukkan Redis mana yang menjawab.
  fix: Tambahkan syarat untuk memastikan Redis pada 6380 adalah Redis tes yang dikelola sebelum menjalankan suite paralel.

Coverage: Delapan berkas dalam `files-A.txt`; lesson aktif L348, L351, dan L354–L374, L378, L383 yang memiliki baris pada slice ini.
Limitations: Berkas lesson yang dihapus tidak dibuka sesuai instruksi; aturan asal diperiksa dari `active-lessons-before.txt`.

## Slice B reply

Verdict: REVISE
Summary: [Certain] Satu instruksi baru melampaui batas 20 kata untuk kalimat prosedural. Saya tidak menemukan masalah fidelity, penempatan, atau referensi lain pada baris slice ini.

Findings:
- id: B-F1
  severity: low
  rule: Writing standard
  path: .agents/prompt-review.md:240-241
  evidence: Kalimat “When a step changes what it produces, also grep every file that names that step, not only the old rule text (L350).” memiliki 22 kata.
  fix: Pecah menjadi dua kalimat prosedural, masing-masing maksimal 20 kata.

Coverage: Membaca `AGENTS.md`, `CLAUDE.md`, plan, diff, daftar file, dan aturan sebelum fold. Memeriksa hunk serta konteks di `.agents/prompt-review.md`, `.agents/skills/feature-discovery/SKILL.md`, `.agents/skills/feature-design/SKILL.md`, `.agents/skills/feature-plan/SKILL.md`, `.agents/skills/orchestrator/SKILL.md`, `.agents/skills/branch-finish/SKILL.md`, dan `docs/conventions/discovery.md`. Memeriksa pelajaran slice B: L350, L353, L358–L360, L366–L368, L380–L381.
Limitations: Tidak membuka lesson yang dihapus dan tidak menjalankan Git, tes, atau gate sesuai instruksi.

## Slice C reply

Verdict: REVISE  
Summary: **[Certain]** Two folded lines broaden or lose conditions from their lesson rules. The other inspected lines preserve the stated rules and point to relevant workflow locations.

Findings:
- id: C-F1
  severity: medium
  rule: L376
  path: .agents/skills/frontend-testing/SKILL.md:148
  evidence: L376 says “In a QA dev env”; the folded line says “In a QA env,” which broadens where the instruction applies.
  fix: Keep “QA dev env” in the folded line.
- id: C-F2
  severity: medium
  rule: L371
  path: docs/team.md:249
  evidence: L371 specifies a fetch of `origin/main` over HTTPS. The folded line says “Fetch the ref over HTTPS,” losing which ref to fetch; `team:whoami` reads the job base ref, which may be `origin/staging`.
  fix: Specify the correct ref for each case, or retain the HTTPS fetch command from L371’s guard.

Coverage: Read AGENTS.md, CLAUDE.md, `docs/conventions/writing-standard.md`, the supplied lesson list and diff, and the changed context in `docs/team.md`, `docs/testing/ci.md`, `docs/ai-development-flow.md`, `docs/qa/README.md`, `docs/qa/template.md`, `.agents/skills/frontend-design/SKILL.md`, `.agents/skills/frontend-forms/SKILL.md`, `.agents/skills/frontend-testing/SKILL.md`, `.agents/skills/frontend-testing/references/patterns.md`, and `.agents/skills/backend-testing/SKILL.md`. Confirmed the inspected index rows use `folded → <owner file>`.

Limitations: **[Certain]** The diff output was truncated, so I could not verify every changed hunk or all slice-C owner lines. The required `files-C.txt` list does not include `.agents/skills/backend-testing/SKILL.md`, although the supplied output showed changes there. No tests or gates were run, as requested.

## Dispositions

- A-F1 (medium, L378): accepted. The line now also matches the 6380 server to the managed test Redis, because a `PONG` alone does not show which Redis answered.
- B-F1 (low, writing standard): accepted. The L350 sentence is split into two sentences.
- C-F1 (medium, L376): accepted. The line says "QA dev env" again.
- C-F2 (medium, L371): accepted. The row names the base ref that `team:whoami` prints and keeps the HTTPS fetch command of the L371 guard. The ref is the job base, not always `origin/main` (`scripts/base-branch.ts` → `policyRef`, L349).
- Slice C limitation (diff truncated): round 2 of slice C reads the full owner diff without the 40 index rows. `lessons.ts check` already proves each index row and owner citation.

Candidate lessons: none. Each finding is a one-step wording slip in a folded line.
