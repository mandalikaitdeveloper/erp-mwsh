# PLAN review round 1: QC lot quantity, and QC lot quality with release (Codex gpt-6.1-sol high)

Reviewed commit: `9e5341d7d`. Author: Claude Code (`claude:opus-5-5`). Reviewer: `codex exec -s read-only`, a new session. Target: both plans of 2026-12-16
([quantity](../plans/2026-12-16-qc-lot-quantity.md), [quality and release](../plans/2026-12-16-qc-lot-quality-release.md)), with the module docs of
`qc/lot-inspection` and `qc/lot-release`.

Verdict: REVISE (9 findings: 8 medium, 1 low). The author checked each finding against the code and the rules. All are accepted and fixed on 2026-12-16.
"Q" is the quantity plan, and "R" is the quality plan.

| ID | Severity | Finding | Disposition |
|---|---|---|---|
| P1 | medium | R N2 misses two places that list every owner or document type: `attachment.route.ts:18` and the type `AttachmentRow` (`qc.shared.ts:265`) with its callers | Accepted. N2 names all of them. R T10 changes the type, so the API type check is green again |
| P2 | medium | R T21 moved `Terima Fisik` to Gudang QC before the count reads the place. A count of 990 then takes 10 from an empty destination, so the tests of T21 cannot pass | Accepted. The order is now readers (T21), writers (T22), required column (T7), then the helper without its second source (T23). N1 states the reason |
| P3 | medium | R T6 can start while the type errors of the lock still exist, but its check needs none | Accepted. T6 depends on T9, T10, and T27 |
| P4 | medium | `setup.ts`, `docs/DESIGN.md`, and `docs/design.rules.json` belong to ARC, but BE and FE tasks change them | Accepted. `setup.ts` is in both locks (T4). The design rules have their own ARC tasks: Q T39 and R T47. Both Ownership tables agree |
| P5 | medium | The new tables refuse a row delete and restrict their parent, so the present test cleanups fail | Accepted. Q N11 and R N14: the two QC-wide resets truncate the new tables first. The scoped tracking cleanup never truncates, as today (`sampling-standard.reset.test.ts:196`). Both resets get a test with stored rows. The design text in lot-inspection `data.md` was wrong and is corrected |
| P6 | medium | Some screen criteria have no UI test of their value: AC5, AC32, AC34, AC48, AB9, and S3 AC4, AC25, AC27 | Accepted. Q T24 and T28, and R T29, T30, T31, T34, T35, and T36 name more values. New R T49 covers the column "Di QC". R N15 names the three criteria that show nothing new |
| P7 | medium | T13 needs golden fixtures for the two calculations. No task, owner, or approval exists | Accepted. New Q T40 and R T48. The expected values are in `## Golden cases` of each plan, and the user approves them in the start bundle |
| P8 | medium | In an act-as session, the person behind the account would get the bell. `QCActor` does not carry `act` | Accepted. Q T9 adds it before the fork, and T15 tests both accounts |
| P9 | low | `stock-opname.routes.test.ts` sends no QC count | Accepted. Removed from Q N4, R N9, and the commands |

Found by the author while fixing P6: the hint of "Di QC" says "(bulan ini)" (`recommendation-columns.tsx:192`, `planning-columns.tsx:183`). S3 BR21 makes that text
wrong. The S3 `ui.md` has the new text, and R T49 changes it.

Candidate lessons, for the close of this branch: change the readers of a new column before its writers (P2); check each path of a task against
`docs/team.md` → Path ownership (P4); a plan that cites T13 holds its golden table (P7).

Limits: static review. No test and no gate ran. The reviewer could not reach `origin/main` for `team:whoami`.
