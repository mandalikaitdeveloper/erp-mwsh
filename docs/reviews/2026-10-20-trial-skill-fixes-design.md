# Review — skill fixes from the flow trial, DESIGN (workflow docs)

- Reviewer: codex:gpt-6-luna (effort high), `codex exec -s read-only`
- Author: claude:claude-opus-5-5 with two subagents
- Pattern: one full sweep with all findings in one reply, then a scope-limited verification of the fix diff (`orchestrator/references/review-loop.md` step 7)

## Round 1 — full sweep, commit caa4364a (diff a0444566..caa4364a)

```text
Verdict: REVISE

Findings:
- id: F1
  severity: medium
  path: .agents/skills/orchestrator/references/transports.md:77
  evidence: The worker allowlist permits `bunx prisma migrate deploy*` and `bunx prisma migrate status*`, but O4 tells the worker to run `env DATABASE_URL=... bunx prisma ...` (lines 110–114). Those commands start with `env`, so they do not match the listed worker permissions and can block migration phase B.
  fix: Add matching permission patterns for the `env DATABASE_URL=... bunx prisma ...` commands, or change the instructions so the worker can run them under an allowed command.

- id: F2
  severity: medium
  path: .agents/skills/backend-database/SKILL.md:42
  evidence: The migration example still runs `bunx prisma migrate dev --name ...`, which writes and applies the migration before the new MUST-read instruction at lines 50–53 can be followed. This risks applying the unintended index drops the same section documents.
  fix: Use `migrate dev --create-only` in the example, then review the SQL before applying it.

- id: F3
  severity: medium
  path: .agents/skills/backend-jobs/references/schedules.md:49
  evidence: The new retention example places a feature-specific processor in `src/queues/` and says it calls the module service. `backend-jobs/references/setup.md:87–88` reserves that directory for shared processors that belong to no feature; `backend-jobs/SKILL.md` directs feature jobs to the owning feature’s queue and worker files.
  fix: Put each retention processor and its queue/worker files in the owning feature folder, and register them in `src/worker.ts`.

Coverage: Membaca diff `/tmp/skill-fix/fix.diff` seluruhnya; memeriksa `AGENTS.md`, `CLAUDE.md`, `docs/product-context.md`, flow §6–8, prompt review, skill backend database/jobs/auth, orchestrator O4–O7 dan transports, feature plan/execute, frontend auth/API client/search guidance, browser helper, permission settings, serta kode rujukan untuk environment dan test database. Tidak menjalankan tes atau gate, sesuai instruksi.```

Dispositions: F1, F2, F3 (medium) accepted and fixed in 58652645 — worker allowlist adds `env DATABASE_URL=* bunx prisma migrate deploy|status|generate`; the backend-database example creates with `--create-only` and applies only after the SQL read; the retention processor lives in the owning feature's `queue/` folder and is registered in `src/worker.ts`.

## Verification — commit 58652645, scope: diff caa4364a..58652645

```text
Verdict: APPROVED

Findings: None

Coverage: F1–F3 resolve their findings and align with the surrounding migration, worker allowlist, and retention guidance. Checked against `setup.md`, `backend-jobs/SKILL.md`, orchestrator O4, and `.claude/settings.json`. Reviewed only the specified diff and references.```

Result: APPROVED. User decision recorded: N2 (365 days) counts from `archived_at`.
