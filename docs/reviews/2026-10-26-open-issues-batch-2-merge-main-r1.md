# CODE review — merge of main (#171) into open issues batch 2

Reviewer: Codex CLI `gpt-6-luna`, effort medium, `codex exec -s read-only`. Builder: Claude Code (claude-opus-5-5). Reviewed commit: `63e6881d` (merge of `ec96ebe5`, which contains PR #171, into `104f2309`).

## Reviewer reply

Verdict: APPROVED
Summary: [Certain] Merge keeps both branch checks. Replay stays ahead of locked outlet check; refused managed-outlet requests allocate no document number.

Findings:
- None.

Coverage: Reviewed merge and branch-vs-main diffs; `reverse` and `create` check order; stock-ledger lock order; N10 tests; lesson rows L040–L051; four migrations and related Prisma models.
Limitations: Tests and gates not run, as requested. Review limited to supplied commit and files.

## Dispositions

No findings. Resolution: `reverse` runs `assertReversible` and then the locked managed-outlet check of PR #171; `create` keeps the locked check inside the posting transaction; a new unlocked pre-check before `nextDocumentNumber` keeps a managed-outlet refusal from using a number (new test, mutation-checked). Lessons L040–L049 come from PR #171; this branch renumbered its own to L050–L051 (`104f2309`).
