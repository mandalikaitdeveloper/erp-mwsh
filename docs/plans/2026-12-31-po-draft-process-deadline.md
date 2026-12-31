# Plan: PO draft process deadline (H+7)

Date: 2026-12-31 · Branch: `feature/po-draft-process-deadline` (flow §2.0) · Tier: Fast · Job: feature
Modules: [purchase](../modules/purchase/README.md)

## Brief

- Goal: a buyer cannot see how long a draft PO may stay open before it must be `Ordered`.
- Expected result: each PO in status `DRAFT` or `PENDING_APPROVAL` shows its process deadline.
  The deadline is the draft creation day + 7 calendar days (WIB). The list rows of the tabs
  Draft, Revisi, and Waiting Approval show it (table and mobile card). The PO detail shows it too.
  - More than 2 days left: neutral text "Batas Ordered: 07/01/2027".
  - 0–2 days left: warning color, "Sisa 2 hari" / "Batas hari ini".
  - Past the deadline: destructive color, "Lewat 3 hari".
  - Status `ORDERED` and later, or `CANCELLED`: nothing shows.
- Non-goals: no server rule. Submit and Approve stay open after the deadline (user, 2026-12-31).
  No contract change, no filter or sort by deadline, no notification.

## Design

User answers 2026-12-31: anchor = `created_at` (not `po_date`, which the user can edit);
display only; statuses DRAFT (Draft and Revisi tabs) and PENDING_APPROVAL. `ResponsePurchaseOrderDTO`
already has `created_at` and `status` (`packages/shared/src/purchase/po/po.schema.ts`), so the
change is frontend only.

1. `apps/web/src/features/purchase/po/po-process-deadline.ts`: pure function
   `poProcessDeadline({ status, created_at }, now)` → `null` or `{ deadline, daysLeft, tone }`.
   Days are calendar days in `Asia/Jakarta`; `tone` is `normal | soon | overdue`.
2. `components/po-process-deadline.tsx`: one small text part with the tone color
   (`text-warning`, `text-destructive`; tokens from `styles.css`). The list `Nomor / Draf` cell,
   the mobile card, and the detail summary (`Fact` "Batas Ordered") render it.
3. `docs/modules/purchase/draft-po-management/ui.md` (owns the PO list row state and the detail facts): the design decision and the Elements rows.

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Verification | Depends |
|---|---|---|---|---|---|---|---|
| T1 | fe | FE | logic | `features/purchase/po/po-process-deadline.ts`, `test/purchase/po/po-process-deadline.test.ts` | `frontend-testing` | `bun run --cwd apps/web test:logic src/test/purchase/po/po-process-deadline.test.ts` (fails first) | – |
| T2 | fe | FE | ui | `components/po-process-deadline.tsx`, `po-list-table.tsx`, `po-list-card.tsx`, `po-detail-summary.tsx`, a UI test | `frontend-ui` | `bun run --cwd apps/web test:ui src/test/purchase/po/components/po-process-deadline.test.tsx` (fails first) | T1 |
| T3 | docs | FE (orchestrator) | docs | `docs/modules/purchase/draft-po-management/ui.md` | `module-documentation` | `git diff --stat` shows the doc row | T2 |

## Execution Context

- Plan approved: user, 2026-12-31 (Plan stop, flow §5)
- Execution mode: 1 (after the Plan stop; flow §5)
- Transport: orca (user: "Opus orchestrator sonnet executor kode"); the orchestrator writes docs, ledger, and review dispatch
- Main executor: claude:sonnet (Orca worker, T1–T2); T3 docs by the orchestrator claude:opus
- Code reviewer: codex:gpt-6-luna high (read-only, Orca)
- Review cap: 2
- Finish: push + draft PR + CI check
- Team mode: team (`docs/team.md`)
- Positions: SA=Mikael; ARC=n/a; BE=n/a; FE=Mikael; QA=Mikael

## Ledger

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| plan | – | claude:opus | 2b5bfb08ff → 1378a02c67 | Plan stop (AskUserQuestion) | 0 | user approved 2026-12-31: Opus orchestrator, Sonnet code executor, Codex review, push + draft PR |
| launch | T1–T2 | claude:opus | 1378a02c67 | orca worker-start ctx_24a582dfc9dc (run_f670d244849e) | 0 | spec /tmp/po-draft-deadline/specs/t1t2.md |
| task | T1 | claude:sonnet | 1378a02c67 → 473d51d6cd | `bun run --cwd apps/web test:logic src/test/purchase/po/po-process-deadline.test.ts` | 0 | RED missing module; GREEN 15 passed; orchestrator rerun 15 passed; no lesson |
| task | T2 | claude:sonnet | 473d51d6cd → 28e45307bb | `bun run --cwd apps/web test:ui src/test/purchase/po/components/po-process-deadline.test.tsx` | 0 | RED unresolved import; GREEN 9 passed; PO UI suite 1586 passed after the `created_at` fixture fix in po-card-selection.test.tsx (7 RangeError fails first; no lesson: a fixture gap of a new required read); web gate 0 |
| security | T1–T2 | claude:sonnet | 28e45307bb → 98c63cadb0 | `bun run check:security -- --base "$(git merge-base origin/staging HEAD)" --head HEAD` | 0 | docs/reviews/2026-12-31-po-draft-process-deadline-fe-security.md (renamed from -security.md, review c1-ui-F1), PASS; first run 1 = evidence file missing (expected) |
| task | T3 | claude:opus | 98c63cadb0 → 81fab54b8e | `git diff --stat` | 0 | draft-po-management/ui.md: design decision, list column note, detail element, wireframe |
| review | CODE r1 | codex:gpt-6-luna high | 1378a02c67..81fab54b8e | slices c1-logic, c1-ui (/tmp/po-draft-deadline/review) | 0 | c1-logic APPROVED; c1-ui REVISE: F1 medium (evidence name must end -fe-security.md, frontend-security-review SKILL.md:191) accepted; rated low by impact (check:security passed); no lesson: the spec named the wrong file name, fixed in the spec template |
| fix | c1-ui-F1 | claude:opus | 81fab54b8e → 3f3e6ca5fe | `git mv` to -fe-security.md; `bun run check:security -- --base <mb> --head HEAD` | 0 | PASS (11 files, 1 scope) |
| review | CODE r2 | codex:gpt-6-luna high | 81fab54b8e..3f3e6ca5fe | slice c2-ui (delta) | 0 | APPROVED, no finding |
| verify | – | claude:opus | 81fab54b8e | `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/web gate`; `bun run --cwd apps/web test:ui` | 0; 0 | logic 8295 passed, 6 skipped; UI 535 files, 8068 passed; later commits docs only |
| finish | – | claude:opus | 3f3e6ca5fe | check-protected-branch, check:positions, check-commit-msg, check:plan-gate, check:golden, lessons check, check-parity --strict, check:bun | 0 (all) | /tmp/po-draft-deadline/scratch/bf1-8.log |
| live QA | – | claude:haiku | 3f3e6ca5fe | Orca browser, QA clone flamboyan_pdd_qa (4 empty manual drafts, created_at shifted in the clone only) | 0 | list: 07/01/2027 grey, "Sisa 2 hari" and "Batas hari ini" amber, "Lewat 3 hari" red; Ordered tab without the line; detail desktop beside Tanggal PO; mobile overdue visible, normal behind "Informasi PO" as Tanggal PO (by design); console clean; /tmp/po-draft-deadline/qa/shots/ |

## Record

Verify (final commit 3f3e6ca5fe; the commits after 81fab54b8e change only docs): web gate 0 (logic 8295 passed, 6 skipped),
test:ui 0 (8068 passed), check:security PASS, check-parity --strict 0. No route, config, or dependency change, so no build.

QA report: n/a — Fast tier (`docs/qa/README.md` → When a report is required); live browser QA in the ledger.

Lessons: none — the one finding came from the spec text, not from a repeatable agent mistake.
