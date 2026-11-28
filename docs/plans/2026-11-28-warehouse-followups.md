# Plan: warehouse layout follow-ups

Date: 2026-11-28 · Branch: `refactor/warehouse-detail-layout` (flow §2.0) · Tier: Fast · Job: refactor
Modules: [warehouse/transfer](../modules/warehouse/transfer/README.md)

## Brief

- Goal: close the three follow-ups of PR #500 on the same branch (user, 2026-11-28): #501, #502, #503.
- Expected result: the transfer preparer no longer sees "Setujui" and "Tolak" for the send approval; every
  stock table uses "DIPERBARUI" for the update column; `frontend-ui` carries the L332 rule.
- Non-goals: no contract, endpoint, permission, or server rule change.

## Design

- #501: the server bars every actor of a `PREPARE` or `REQUEST_SEND` event from the send decision (BR6,
  `assertNotPreparer`, `transfer.shared.ts` `preparerIds`). The detail response already holds the full
  `timeline` with `actor.id`. A pure helper `isTransferPreparer(transfer, userId)` in the transfer feature
  hides "Setujui" and "Tolak" for that user (DS-O: hide what the user can never use) and shows one muted
  line: "Anda ikut menyiapkan transfer ini. Persetujuan kirim dilakukan oleh pengguna lain." UX only; the
  server stays the authority (FS01). `currentUserAtom` holds the act-as target, as the server actor does.
- #503: rename the header and `meta.label` "UPDATE TERAKHIR" to "DIPERBARUI" in
  `features/warehouse/stock/components/stock-columns.tsx`, `features/outlet/stock/components/detail-columns.tsx`,
  `features/outlet/stock/components/summary-columns.tsx`, and their tests (DS-W01).
- #502: add the L332 rule and the `Card` padding note to `frontend-ui` → Shared composites, set the L332 Guard
  line. A skill edit needs a reviewer of another model family: Codex reviews that commit (flow §2.0).

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Verification | Depends |
|---|---|---|---|---|---|---|---|
| T1 | fe | FE | A + D (helper, UI) | `features/warehouse/transfer/transfer-preparer.ts`, `transfer-detail.tsx`, `src/test/warehouse/transfer/**` | `frontend-ui` | `bun run --cwd apps/web test:logic src/test/warehouse/transfer` (helper fails first) + `test:ui src/test/warehouse/transfer` | – |
| T2 | fe | FE | D (UI text) | the three column files and their tests | `frontend-ui` | `test:ui src/test/warehouse/stock src/test/outlet` + `check` | – |
| T3 | docs | FE | skill | `.agents/skills/frontend-ui/SKILL.md`, `docs/lessons/L332-*.md`; then `frontend-verify`, Fast security check, Codex review of the skill commit; hand-off: the user (merge) | `lessons-learned` | `lessons.ts check`; review record in `docs/reviews/` | T1, T2 |

## Execution Context

- Plan approved: user, 2026-11-28 (Plan stop, flow §5)
- Execution mode: 1 (after the Plan stop; flow §5)
- Transport: inline. When the Main executor is not this session, hand the plan mini to that
  executor's session; it runs inline there. A plan mini never goes to the `orchestrator`
- Main executor: claude:opus-5.5 (this session)
- Code reviewer: none for T1–T2 (Fast refactor); T3 skill edit: codex (another model family, flow §2.0)
- Review cap: 3
- Finish: push to the open PR #500
- Team mode: solo
- Positions: SA=n/a; ARC=Mikael Aditya N; BE=n/a; FE=Mikael Aditya N; QA=n/a

## Ledger

Format: `docs/ai-development-flow.md` §7. Each position adds a `self-review <code>` row before
its hand-off.

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|

## Record

Commits: T1 `805071589` (#501, helper test failed first: module not found), T2 `488f1c651` (#503), T3 `1754613e9`,
review fixes `bd3727a67` and `04ce84a7d` (#502).

Verify (2026-11-28, on `04ce84a7d`; later commits add only review, evidence, and plan text):

- `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/web gate` → 0 error (2 warn in untouched files), arch 10/10, `tsc` clean, logic 471 files, 4201/4201 passed (run on `1754613e9`; the later commits change no `apps/` file).
- `bun run --cwd apps/web test:ui` → 313 files, 3114/3114 passed.
- `verify-greps.ts` → no hit (6a–6i). `check-parity.ts --strict` → 0 error, 0 warn. `lessons.ts check` → ok.
- Skill review: `docs/reviews/2026-11-28-warehouse-followups-skill-review.md` (codex:gpt-6-luna low; r1 REVISE, r2 APPROVED).
- Security evidence: `docs/reviews/2026-11-28-warehouse-followups-fe-security.md`.
- Browser verification: skipped — the QA servers are stopped; T1 is covered by two component tests, T2 is text only.

QA report: n/a — Fast refactor, presentation only

Lessons: none — the two review findings were one-step slips in a lesson text; L332 got its guard in this plan.
