# Plan: PRD idea row — QC sampling standard

Date: 2026-12-04 · Branch: `docs/prd-qc-sampling-standard` (flow §2.0) · Tier: Fast · Job: docs
Modules: `-` (the module folder `docs/modules/qc/sampling-standard/` does not exist; `SA` creates it)

## Brief

- Goal: the request "AQL sampling standard in ERP QC" exists only in a chat. `SA` has no queue row for it.
- Expected result: `bun run team:queue` lists the feature under `SA` with status `idea`.
- Non-goals: no discovery, no module docs, no design, no code. `SA` runs `feature-discovery`.

## Design

Add one row to `docs/prd/README.md` → Features, after the `qc/count-decision-ux` row: area
`Procurement`, module `qc`, status `idea`, `Next: SA`, plan `—` (as the other `idea` rows). The
feature cell names this file as plain text, not as a link: `team-queue.ts:62` reads a plan link
as the feature plan. `docs/prd/README.md:21` lets the user set an `idea` row. Both touched paths
are `all` in `docs/team.md` → Path ownership, so the `FE` holder writes them.

The section `Input for SA` holds the answers of the request owner. They are input only. They
bind nothing until `SA` passes the Ready stop.

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Verification | Depends |
|---|---|---|---|---|---|---|---|
| T1 | docs | FE | docs | `docs/prd/README.md` | `module-documentation` | `bun scripts/team-queue.ts` lists "QC sampling standard" under `SA` with `[idea]`; `bun run check:workflow` exits 0 | – |

Hand-off: after T1, the PR into `staging` hands the row to `SA` (Mikael, Epheyy). This session stops.

## Input for SA

Status: input from the request owner (Kujangga, 2026-12-04). Not a requirement. Verify each item
in `feature-discovery`.

Request: bring the AQL calculation of the IQC application into ERP QC. Kepala QC maintains the
standard in a menu of its own, without a deploy.

Source in the IQC repository (`iqc-mandalika`, `main` at `dac1d36`):

- Pure calculation: `packages/shared/src/sampling/sampling.calc.ts:240` (`calculateSampling`), `:230` (AQL lookup).
- Version 1 fixture, 105 cells of IK.QC.01.01 Rev 00: `packages/shared/src/sampling/sampling.fixtures.ts:27-58`.
- Rules and data rules: `docs/modules/sampling/README.md`, `docs/modules/sampling/data.md`.
- The screen that edits the standard was never built (`docs/07-akun-peran-master.md:85-96`).
- `calculateSampling` depends on the box inputs (`boxCheck`, `ARRIVAL_BOX_MAX`). A copy must drop them.

ERP facts, checked on `staging` at `f8bfb412f`:

- `QCIncomingItem.uom_snapshot` (`apps/api/prisma/schema.prisma:3186`), `QCLot` with `received_qty`,
  `accepted_qty`, `counted_at` (`:3213`), `QCDecision` (`:3294`).
- `recordDecisions` writes the decisions (`apps/api/src/modules/application/qc/incoming/incoming.service.ts:1469`).
- Not found: a box count, a quantity per box, an inspection level, a defect count, or any sampling code in `qc`.
- Not read yet: the Incoming detail after `a0ae07792`, and `UnitConversion` (`schema.prisma:3918`),
  which can touch the "`PCS` only" answer.

Answers of the request owner:

| # | Question | Answer |
|---|---|---|
| 1 | Role of the IQC application | The ERP replaces IQC. This is the first step. The IQC repository does not change |
| 2 | First scope | Standard master and the sampling plan per lot. GOOD and REJECT stay manual |
| 3 | Meaning of "diatur manual" | A versioned standard (`DRAFT → PUBLISHED`). No adjustment per lot |
| 4 | Box sampling | Later. Units only: n unit, Ac, Re |
| 5 | Lot quantity | Per `QCLot`: `accepted_qty` after the count; `received_qty` marked "Sementara" before it |
| 6 | When the plan is stored | With the lot decision; it never changes after that |
| 7 | Authority | Kepala QC alone, one new permission key. Readers of Incoming can view |
| 8 | Units | AQL for `PCS` only; other units show "Tidak berlaku" |
| 9 | Inspection level | One default level per version |
| 10 | Version 1 | Seed of IK.QC.01.01 Rev 00, published |
| 11 | List mode of "Standar Sampling" | Paged |
| 12 | Editable parts of a draft | Every field, lot ranges included |
| 13 | Fix of a wrong published version | A new version. Equal effective dates are allowed; the highest version number is active |
| 14 | Lot without a plan | The decision is still allowed; the page shows the reason |
| 15 | Drafts | One draft at a time; a draft can be deleted |

Open points for `SA` and `ARC`:

- Ac and Re have no comparison value until defect counts are recorded. In the first scope the plan is guidance.
- Confirm answer 7 again: publish without a second approval is a quality control choice.
- Version 1 is the work instruction of one organization. Decide how it reaches a deployment (seed or data migration).
- IK Rev 00 follows ISO 2859-1:1999. ISO 2859-1:2026 exists (<https://www.iso.org/standard/85464.html>); table changes are not confirmed.

## Execution Context

- Plan approved: user, 2026-12-04 (Plan stop, flow §5)
- Execution mode: 1 (after the Plan stop; flow §5)
- Transport: inline
- Main executor: claude:fable (this session), chosen by the user at the Plan stop
- Code reviewer: none (a `docs` job that touches only `docs/prd/README.md` and `docs/plans/`; flow §2.0)
- Review cap: n/a
- Finish: stop before push
- Team mode: team
- Positions: SA=n/a; ARC=n/a; BE=n/a; FE=Kujangga; QA=n/a
- Holder choice (Plan stop): T1 → Kujangga (`FE`), this session
- GitHub tracking: no

## Ledger

Format: `docs/ai-development-flow.md` §7. Each position adds a `self-review <code>` row before
its hand-off.

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| task | T1 | claude:fable | ba105d912 → 416a3d94a | `bun scripts/team-queue.ts`; `bun run check:workflow` | 0 | The row shows under `SA (Mikael, Epheyy)` as `qc [idea] QC sampling standard`; `workflow-check: 0 error` |
| task | lesson L430 | claude:fable | 416a3d94a → 68c66a5f9 | `lessons.ts check` | 0 | `lessons: ok (420 lessons: 31 active, 382 folded, 7 retired)`; user correction 2026-12-04: the job base is `staging`, not `main` |
| self-review FE | T1 | claude:fable | 68c66a5f9 | plan mini checklist (`feature-plan`); `check-protected-branch --base staging`; `check:positions`; `check-commit-msg`; `check:plan-gate`; `check:golden`; `check:bun` | 0 | see the Record |

## Record

QA report: n/a — documentation-only change, no endpoint, screen, or form

Verify output at `68c66a5f9` (documentation-only: no build and no app test, `AGENTS.md` → Testing policy):

- `bun scripts/check-protected-branch.ts --branch docs/prd-qc-sampling-standard --base staging`: exit 0
- `bun run check:positions -- --base f8bfb412f --head HEAD`: `4 commit(s), 0 error(s)` (advisory; CI decides)
- `bun scripts/check-commit-msg.ts --range origin/staging..HEAD`: `4 subject(s) ok`
- `bun run check:plan-gate`: `plan-gate: ok (f8bfb412f..HEAD)`
- `bun run check:golden`: `golden: ok (f8bfb412f..HEAD)`
- `bun run check:bun`: `Bun 1.4.5: sesuai packageManager`
- `bun run check:workflow`: `workflow-check: 0 error`
- `bun run team:whoami` exits 1: its `git fetch` over SSH fails in this session. `origin/staging` was
  fetched over HTTPS (`docs/team.md` → Position guard, L371) and read at `f8bfb412f`.

Not committed, left in the working tree of the author: a discovery draft
(`docs/modules/qc/sampling-standard/README.md`) and a hand-off note at the repository root. The
draft was written before the base moved to `staging`. `SA` owns that path.

Lessons: L430

Fold due: 31 active lessons
