# DESIGN review r1 — bound list page offset (#443)

- Stage: DESIGN · Round: 1 · Reviewed commit: `1c53804bb`
- Reviewer: Codex CLI, model `gpt-6-luna`, effort `high` (roster answer, 2026-11-25), Orca worker
  `ctx_0e33f0f13677`, detached review worktree, read only
- Author: Claude Code (`claude-opus-5-5`)
- Target: `docs/architecture/0013-list-offset-window.md`, plan `## Design` and `## Discovery`

## Verdict

REVISE — one medium finding.

## Findings and dispositions

| ID | Severity | Finding | Disposition |
|---|---|---|---|
| F1 | medium | The problem names the offset `(page - 1) × take`, but BR1 and the helpers bound `page × take`. The term "offset window" does not say why page 1 counts its own rows | Accepted. The term is now "list window (end row)" = offset + `take` = Elasticsearch `from + size`, defined in BR1 and the ADR Decision. New AC0 (`page=1, take=500` passes). AC1 states the offset and the rows read. Formula unchanged |

## Reviewer limitations

The reviewer did not re-run the Zod 4.6.7 probe or count the 78 schemas (no commands allowed).
The author ran both on 2026-11-25; the gate test of the plan proves the schema count at build time.

## Candidate lessons

- none: the finding is a wording gap, not a repeated mistake.
