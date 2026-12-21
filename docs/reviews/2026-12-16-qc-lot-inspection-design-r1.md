# DESIGN review round 1: QC lot inspection (Codex gpt-6.1-sol high)

Reviewed commit: `179b912d6b50b9e3ba691d8b468e0919a629f650`. Author: Claude Code (`claude:opus-5-5`). Reviewer: `codex exec -s read-only`,
a new session. Target: the five files of `docs/modules/qc/lot-inspection/`.

Verdict: REVISE (12 findings: 1 high, 8 medium, 3 low). The author checked every finding against the docs, and F3, F4, F5, F6, and
F9 also against the code. All 12 are accepted. The fixes of F1–F11 are written on 2026-12-16, after this review. F6 is the assumption
A15, which waits for the user. F12 moves to the plan when `feature-plan` writes it. Round 2 checks them.

| ID | Severity | Finding | Disposition |
|---|---|---|---|
| F1 | high | The normal boxes subtract a weighed box sisa twice. One box sisa of 10 KG, opened and weighed, gives −1 normal boxes, so a correct count is refused (`data.md` → Calculation rules) | Accepted. The weighed box sisa replaces the box sisa in the formula. Add an AC with this example |
| F2 | medium | The start values of a later decision repeat the REJECT of the first one. AC49 then starts at REJECT 3, GOOD 397, and the server refuses it | Accepted. The start REJECT is the baris cacat that no active decision has rejected yet. AC49 states GOOD 400, REJECT 0 |
| F3 | medium | The exception of BR47 needs one decision that rejects the whole lot. REJECT 9 and then REJECT 991 is refused | Accepted. The exception reads the total of the active decisions after the save |
| F4 | medium | The PO remainder for a surplus ignores the legacy settled missing quantity (`purchase.coverage.utils.ts:33`) | Accepted. Subtract it before the limit at 0 |
| F5 | medium | The permission tables miss the PO category `read` key for the Incoming read, and for receive and count (`incoming.service.ts:669`, `qc.shared.ts:71`) | Accepted. Correct README, `api.md`, and the matrix of `ui.md` |
| F6 | medium | A lot with a partial decision from before the release must give a sample of the whole lot, also when fewer units are left | Accepted as a gap. It is a business rule: ask the user for the transition rule |
| F7 | medium | The limit of 30 photos counts new files only. With reused photos a decision can hold 31 | Accepted. The limit counts all photos of the decision. A reused photo is named once |
| F8 | medium | The uncertain save has no owner after the dialog closes, and a 422 before the replay check does not prove that the first save failed | Accepted. Keep the frozen attempt until its result is known. Name the two kinds of refusal |
| F9 | medium | The test-data note lets `tracking.fixture.ts` truncate shared tables, but its cleanup owns only its own POs (`:42-47`) | Accepted. TRUNCATE belongs to the global reset only |
| F10 | low | `ui.md` names no consumer for the shipment PATCH, and `api.md` misses the notification read endpoint | Accepted |
| F11 | low | Some Codebase findings have no `path:line` | Accepted |
| F12 | low | The README holds work order and file ownership, which belong to the plan | Accepted. They move to the plan when `feature-plan` writes it |

Candidate lessons: compute the formulas of `data.md` with one example per special row, not only with the acceptance examples (F1, F2).
Check an exception of a limit also over two saves (F3).
