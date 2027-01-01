# Plan: "Ubah Supplier" and "Gabung Draft" in a centered dialog

Date: 2027-01-01 · Branch: `feature/po-draft-action-dialog` (flow §2.0) · Tier: Fast · Job: feature
Modules: [purchase/draft-move-panel](../modules/purchase/draft-move-panel/README.md)

## Brief

- Goal: the user wants both draft actions in a popup form, not in the panel from the right (user, 2027-01-01).
- Expected result: "Ubah Supplier" and "Gabung Draft" open in a centered dialog, from the PO table and from the PO detail. Fields, texts, rules, and saves do not change.
- Non-goals: no change to the other right panels of the PO ("Ubah PO", "Biaya dan Termin", "Tambah Dokumen", and the history panels). No API, contract, or permission change.

## Design

- N1: both forms use one shell, `DraftActionPanel` (`draft-action/components/draft-action-panel.tsx:50`). Only this shell changes from `Sheet` to `Dialog`.
- N2: from `sm`, the dialog is centered, at most 896 px wide (`sm:max-w-4xl`) and 90% of the screen high. On a phone it fills the screen.
- N3: the header and the footer stay visible. Only the body scrolls, so a refusal stays beside "Simpan" (DS-M01, L553).
- N4: these stay as they are: the question "Buang perubahan?", the lost-answer question, no close during a save, and the focus return to the opener.
- N5: `DialogContent` gets the optional prop `closeLabel` (default "Close"), as `SheetContent` has. The close button keeps the name "Tutup".
- N6: this changes BR3 and U2 (user 2026-12-31: side panel) and deviates from DS-F04 (no form in a `Dialog`). The user decided it. The row in `docs/DESIGN.md` → Known Deviations changes to "dialog". DS-F04 itself does not change.
- Tier reason: one container of two existing forms. No Fast-path trigger applies.

Coverage: BR3 changes its container. AC3, AC16–AC19 keep their behavior.

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Verification | Depends |
|---|---|---|---|---|---|---|---|
| T1 | fe | FE | ui | `apps/web/src/components/ui/dialog.tsx`, `apps/web/src/features/purchase/po/draft-action/components/draft-action-panel.tsx`, `apps/web/src/test/purchase/po/supplier-change/move-panel.test.tsx`, `apps/web/src/test/purchase/po/merge/merge-panel.test.tsx` | `frontend-design`, `frontend-ui`, `frontend-testing` | `bun run --cwd apps/web test:ui src/test/purchase/po` (the container cases fail first: `dialog-content` and `dialog-footer`, no `sheet-content`; the close, guard, and focus cases stay green); visual: both dialogs, desktop and mobile | – |
| T2 | fe | FE | docs | `docs/modules/purchase/draft-move-panel/README.md` (BR3, Clarifications), `docs/modules/purchase/draft-move-panel/ui.md` (U2, Known deviations, floorplans), `docs/DESIGN.md` (Known Deviations row), code comments that say "side panel" for these two forms in `apps/web/src/features/purchase/po/` and `apps/web/src/app/(application)/purchase/po/` | `module-documentation`, `frontend-ui` | `git grep -n -i "side panel"` on these paths shows no hit for the two forms; typecheck | T1 |

## Execution Context

- Plan approved: user, 2027-01-01 (Plan stop, flow §5)
- Execution mode: 1 (after the Plan stop; flow §5)
- Transport: inline
- Main executor: claude:claude-opus-5-6, this session (user, 2027-01-01)
- Code reviewer: none (Fast feature, flow §2.0); the Fast security check still runs
- Review cap: n/a
- Finish: stop before push
- Team mode: team, from `docs/team.md`
- Positions: SA=n/a; ARC=n/a; BE=n/a; FE=Kujangga; QA=n/a

## Ledger

Format: `docs/ai-development-flow.md` §7. Each position adds a `self-review <code>` row before its hand-off.

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|

## Record

QA report: n/a — Fast tier

Lessons: PENDING
