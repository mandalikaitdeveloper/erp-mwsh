# Forecast RM notes FE UIT

Status: not run (browser verification needs the user's go-ahead, `frontend-testing`; the user approved one local check after the frontend CODE review).
FE source of the controls in this document: branch `feature/rm-recommendation-notes`, commits `39bee7bf` (T6), `e44fd988` (T7), `45cfccab` (T8).
If a control or a message changes after that commit, mark the case
`TBD <!-- verify after FE implementation -->` and check it again.

## Scope and environment

- FE routes: `/forecast/rm` (Master RM), `/forecast/rm?group=FFO|FP_IMPORT|FP_LOCAL|TESTER` (Recommendation), `/forecast/discontinue` (material tab).
- FE: Vite dev server on port 3001 (`bun run dev` in `apps/web`). API: local on port 3000.
- Database: a local development database. Write cases change notes only; a note never changes a forecast number (BR8).
- Storage, queue, or sheet targets: none.
- API contract: [api.md](../modules/forecast/rm-notes/api.md). Screens: [ui.md](../modules/forecast/rm-notes/ui.md).

## Actors and permissions

Use non-system accounts for every case. A system position passes every permission check (L054).

| Actor | Permission keys | Use |
| --- | --- | --- |
| A1 planner | `forecast:rm:read`, `forecast:rm:adjust` | write, change, and clear notes; history |
| A2 RM reader | `forecast:rm:read` | read notes and history only |

## Fixtures

| ID | Data | How to create |
| --- | --- | --- |
| F1 | RM X visible on Master RM and in one Recommendation group, period November 2026 | Pick an RM in the BOM of an ACTIVE FG; set the period filter to Nov 2026 |
| F2 | RM X also in the Discontinue material view of November 2026 | Discontinue FG tab: set an anchor for an FG whose recipe holds RM X |

## Case matrix

| ID | Actor | Steps | Expected result | Result |
| --- | --- | --- | --- | --- |
| U-01 | A1 | F1; Master RM, column "Catatan" of RM X, "+" → type "Order maju" → Simpan | Toast "Catatan disimpan"; the cell shows "Order maju" (AC1) | Not run |
| U-02 | A1 | After U-01, open the Recommendation group of RM X, same period | The cell shows "Order maju" (BR1) | Not run |
| U-03 | A1 | After U-01, change the period to Okt 2026 | The cell shows "—" (AC2) | Not run |
| U-04 | A1 | F2; Discontinue material tab, Nov 2026 | The "CATATAN" cell of RM X shows "Order maju" (AC10) | Not run |
| U-05 | A1 | ✎ on RM X, clear the text, Simpan | Toast "Catatan dihapus"; the cell shows "—"; the RM row stays (AC3) | Not run |
| U-06 | A1 | 🕘 on RM X | "Riwayat Catatan — <RM>" lists "Dibuat" and "Dihapus" with periods, actor, and time; filter "Nov 2026" keeps only that month | Not run |
| U-07 | A1 | Two browser sessions open the dialog of one note; save in session 1, then in session 2 | Session 2: toast "Catatan sudah diubah pengguna lain. Data dimuat ulang."; the dialog stays open with the typed text; a second Simpan succeeds (AC4) | Not run |
| U-08 | A2 | Open Master RM and a Recommendation group | No ✎ or "+" button; 🕘 opens the history (AC5) | Not run |
| U-09 | A1 | Hover over or tap the preview of a long note with line breaks | The cell shows one line. The popover shows the full text with line breaks | Not run |
| U-10 | A1 | A note with `<b>x</b>` | The cell, popover, and history show the literal text (AB6) | Not run |
| U-11 | A1 | Column picker with "Catatan" on, export CSV and print | CSV column "NOTE" (RM) or "Catatan" (Discontinue) holds the text; a note that starts with `=` starts with `'`; print shows the escaped text (AC9) | Not run |
| U-12 | A1 | Finalize the RM period of Nov 2026, then edit the note | Save succeeds (AC6) | Not run |
| U-13 | A1 | Hover over a note preview, click it, then move the pointer away | Hover opens one popover. Click keeps it open. Moving away closes it | Not run |

## Evidence

Automated coverage (Vitest, branch `feature/rm-recommendation-notes`):
`apps/web/src/test/forecast/rm/note/` (service, queries, hooks, cell, edit dialog, history dialog),
`apps/web/src/test/forecast/rm/components/columns.test.tsx` and `recommendation-columns.test.tsx` (the column on Master RM and Recommendation),
`apps/web/src/test/forecast/discontinue/components/material-tab.test.tsx` (the column and the period on the Discontinue material view),
`apps/web/src/test/forecast/rm/planning-report.test.ts` (print escaping). Backend coverage: `apps/api/src/test/forecast/rm/note/`.
