# Workflow docs review r1 — L274 review worktree gap and L297

Reviewed commit: `acf9fe4da` (diff `6bca00764..acf9fe4da`)
Reviewer: Codex CLI, `gpt-6-luna`, effort `high` (Orca worker `ctx_4991217d6817`, review worktree `calc-purity-review` detached at `acf9fe4da` and checked before the start)
Stage: DESIGN (workflow docs), round 1
Review worktree `git status --short` after the review: clean.

## Reviewer reply

Verdict: REVISE

Summary: Saya meninjau delta dan seluruh file target serta memeriksa konsistensi dengan instruksi review terkait.

Findings:
- id: W1
  severity: medium
  rule: -
  path: .agents/skills/orchestrator/references/transports.md:250-254
  evidence: Langkah 1 memulai reviewer melalui `new-child --base-branch` yang dinyatakan belum diprobe; L289:16 memberi aturan aktif untuk membuat worktree dengan `git worktree add` pada SHA yang diperlukan lalu memakai `--worktree path:`; aturan L274 pada baris 250 juga mensyaratkan worktree review detached, tetapi langkah pertama tidak melakukan checkout detached sebelum reviewer mulai
  fix: Gunakan prosedur worktree detached yang sudah ditetapkan L289 sebelum worker mulai, atau probe `--base-branch` lalu selaraskan L289 dan syarat detached dengan hasilnya
- id: W2
  severity: medium
  rule: -
  path: .agents/skills/orchestrator/references/transports.md:257-258
  evidence: Langkah 3 menginstruksikan reviewer menjawab BLOCKED pada SHA mismatch; langkah 4 lalu meminta koordinator detach worktree dan mengirim SHA kepada worker; `.agents/skills/orchestrator/references/review-loop.md` langkah 3 menyatakan BLOCKED menghentikan loop dan dilaporkan kepada user
  fix: Tentukan jalur pemulihan yang konsisten: verifikasi dan detach sebelum reviewer mulai, atau setelah mismatch jalankan reviewer baru pada SHA target tanpa menganggap BLOCKED sebagai hasil final

Coverage: Diff lengkap; `transports.md`; L274; `lessons-learned/SKILL.md`; L297; `docs/lessons/README.md`; plan; `prompt-review.md`; `review-loop.md`; lesson template; writing standard; pencarian frasa kembar pada `.agents`, `AGENTS.md`, `docs/ai-development-flow.md`, dan `docs/conventions`

Limitations: Saya tidak menjalankan tes atau gate sesuai instruksi review; dua temuan medium masih perlu diperbaiki.

## Dispositions

### W1 — accepted

L289 ("Orca new-child starts at main") is the active rule for this gap. Its guard was "None yet".
The author missed it: the `lessons.ts find` output was cut with `head -10`.
Fix: reviewer step 1 uses `git worktree add --detach <review wt> <reviewed sha>`. The untested `--base-branch` path is removed.
The worker worktree line of `transports.md` §3 also said `new-child`; it now uses `git worktree add` (L289).
L274 keeps one pointer line to L289. The evidence of this repeat and the guard moved to L289, so no twin rule exists.

### W2 — accepted

Step 3 now checks the SHA before each start, so a mismatch cannot reach a running reviewer.
The spec SHA check stays as a second check. A BLOCKED from it follows `review-loop.md` step 3: stop and report.
The "detach and `send` the worker the SHA" recovery is removed.
