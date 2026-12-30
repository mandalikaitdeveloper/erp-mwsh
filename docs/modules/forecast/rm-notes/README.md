# Forecast — RM notes per month

> **Since the Estimasi Pembelian job** (`docs/plans/2026-12-29-ppic-purchase-estimate.md`): the Kandidat WO page, its endpoints, the six candidate keys, and the old sign routes are removed. The unfinished legacy units move to the new flow at the release ([purchase-estimate README BR11–BR15](../purchase-estimate/README.md)). Text in this module folder about them is history.

Status: implemented ([plan](../../../plans/2026-11-11-rm-notes.md))
Owner modules: backend `apps/api/src/modules/application/forecast/rm/note/` (new), contract `packages/shared/src/forecast/rm/note.schema.ts` (new), frontend `apps/web/src/features/forecast/rm/` and `apps/web/src/features/forecast/discontinue/`
Base path: `/api/app/forecast/rm/notes`
Files: [data](data.md) · [flow](flow.md) · [api](api.md) · [ui](ui.md)

## Purpose

A planner writes a free-text note ("Catatan") on one raw material (RM) for one month. The note
explains the decision of that month, for example "Supplier libur Lebaran, order maju".
Each month keeps its own note, so older months stay readable. Every change is kept as a
revision, so no text is lost.

## Codebase findings

- Exists: the RM screens are one route `/forecast/rm`. Without `group` it shows "Master RM"; with `group` it shows the Recommendation of `FFO | FP_IMPORT | FP_LOCAL | TESTER` (`packages/shared/src/forecast/rm/rm-planning.schema.ts:7`, `apps/web/src/features/forecast/rm/components/index.tsx:216`). The period comes from `start_month` and `start_year` (`index.tsx:271-275`).
- Exists: the Discontinue material view at `/forecast/discontinue` reads one `month` and `year` and returns one row per `rm_slug` (`packages/shared/src/forecast/discontinue/discontinue.schema.ts:119-131`).
- Exists: two per-RM-per-month tables with the key `@@unique([rm_id, month, year])`: `RMPlanningVisibility` and `RMRecommendationCorrection` (`apps/api/prisma/schema.prisma:924-942`, `:1950-1963`). The scope query only filters and pages `rm_id` values (`apps/api/src/modules/application/forecast/rm/internal/rm-planning.scope.shared.ts:225-245`). The RM list reader then loads the per-month data of the page in one `Promise.all` batch of `findMany` calls by `rm_id IN (...)` (`rm-forecast.read.shared.ts:528-567`).
- Exists: the Discontinue material service builds its rows in memory from recipes and anchors; it has no SQL join to extend (`apps/api/src/modules/application/forecast/discontinue/material/material.service.ts:48-107`).
- Not reusable: `RMRecommendationCorrection.reason` (VarChar 500) is the reason of a Work Order correction quantity. It exists only with a correction, and the Work Order flow owns it (`apps/web/src/features/forecast/rm/components/recommendation-columns.tsx:233`).
- Not found: any general note on an RM forecast row, in `apps/api/src`, `apps/web/src`, or `packages/shared/src`.
- Exists: a per-RM history endpoint and dialog to copy, `GET /forecast/rm/workorder/:rm_slug/history` (`apps/api/src/modules/application/forecast/rm/rm-forecast.route.ts:235`, `packages/shared/src/forecast/rm/work-order.schema.ts:36-72`, `apps/web/src/features/forecast/rm/components/work-order-history-dialog.tsx`).
- Exists: CSV writers guard text cells against formula injection (`rm-planning.report.shared.ts:160`, `discontinue/material/material.service.ts:323-327`). The web print helper escapes HTML (`apps/web/src/lib/utils/print-report.ts:21-58`).
- Exists: Work Order corrections store the actor email in `created_by` (`rm-planning.mutation.shared.ts:142`). Change logs use `String @id @default(uuid())`, for example `RMWorkOrderChange` (`schema.prisma:1127-1128`).
- Affected: `RmPlanningColumnSchema` (`packages/shared/src/forecast/rm/rm-planning.schema.ts:23-28`) gets `note`. Its readers must handle it: `singleValue` throws on an unknown column (`apps/api/src/modules/application/forecast/rm/internal/rm-planning.report.shared.ts:79-105`), the report labels in `apps/api/src/modules/application/forecast/rm/rm-forecast.service.ts:513`, and the web `labels: Record<RmPlanningColumnDTO, string>` and `valueFor` (`apps/web/src/features/forecast/rm/planning-report.ts:29-45`). `DISCONTINUE_MATERIAL_REPORT_COLUMN_KEYS` (`packages/shared/src/forecast/discontinue/discontinue.schema.ts:183-209`) gets `note`.
- Not affected: the Prodev Recommendation (`apps/api/src/modules/application/prodev/recommendation/`) and the PO Candidate (`apps/api/src/modules/application/purchase/po/candidates/`). They do not show the RM list rows and get no note (Scope).
- Constraint: `apps/web/src/features/forecast/rm/components/index.tsx` has 392 lines. The 400-line advisory limit means that the new column and dialogs go into new files.
- Recommendation: add one table `rm_planning_notes` with the key `(rm_id, month, year)` and a `version` for optimistic locking. Add one append-only table `rm_planning_note_revisions` for every change. Every list reads the notes of its page in one batch read (`rm_id = ANY(ids)`, month, year) through one shared reader, inside the existing `Promise.all` of the RM reader and once in the Discontinue material service. Reason: one note per RM and month is the user's rule. The revision table keeps every text after an edit or a delete. The forecast run and reset never touch either table.

## Actors and permissions

| Actor | Can | Permission key | Scope (S05) | Status |
|---|---|---|---|---|
| Planner | Write, change, or clear the note of an RM and a month | `forecast:rm:adjust` (exists) | all | implemented |
| Forecast user | Read notes on the six screens, and the note history | `forecast:rm:read` (exists) | all | implemented |

No new permission key. A system position passes every check.

## Scope

In scope:
- A "Catatan" column on Master RM, on the four Recommendation groups, and on the Discontinue material view. The column shows the note of the selected month.
- Write, change, and clear a note in a dialog.
- A "Riwayat Catatan" dialog per RM: the notes of all months and every revision.
- The note in the reports of the six screens: CSV and print on the RM screens, CSV on the Discontinue material view (it has no print) (ASSUMPTION A1).

Out of scope:
- A note per screen or per planning group. One note per RM and month shows on every screen (BR1).
- A note on a Finished Good (FG), a Purchase Order (PO), or a Work Order.
- Search or filter by note text. A "has note" filter is a possible follow-up.
- Rich text, mentions, attachments.

## Business rules

| ID | Rule | Enforced in | Status |
|---|---|---|---|
| BR1 | One note per RM and month (`rm_id`, `month`, `year`). The same note shows on Master RM, every Recommendation group, and the Discontinue material view. | DB unique | implemented |
| BR2 | The request text is 0–2000 characters; line breaks are allowed. The service trims it. A stored note is 1–2000 characters after trim. | shared schema (max 2000, empty allowed) + DB VarChar(2000) + CHECK | implemented |
| BR3 | An empty or whitespace-only note clears the note: the current row is deleted. The revision keeps the old text (ASSUMPTION A2). | service | implemented |
| BR4 | Each create, change, and clear writes one revision row in the same transaction: RM, month, year, text before, text after, actor email, time. Revisions are never changed or deleted through the API. | service transaction | implemented |
| BR5 | A save carries the `version` that the client read (0 when no note exists). A different current version gives 409; the client reloads and retries. | service: atomic `update ... where version` | implemented |
| BR6 | A save with the same trimmed text as the current note (or an empty save without a note) changes nothing and writes no revision. The service checks BR6 before BR5, so a retried save returns 200, not 409. | service | implemented |
| BR7 | A finalized RM period does not lock its notes. A note is a comment, not a calculation input. | service (no period guard) | implemented |
| BR8 | A note never changes a forecast, recommendation, Work Order, or report number. The forecast run and reset do not read or delete notes. | scope | implemented |
| BR9 | The month is 1–12 and the year is 2000–2100, as on the RM screens. An RM that does not exist gives 404. | shared schema + service | implemented |

## Acceptance criteria

| ID | Given / when / then | Covered by |
|---|---|---|
| AC1 | Given RM X and November 2026 without a note. When a planner saves "Order maju". Then the Master RM and the FFO Recommendation of November 2026 show "Order maju" for X. October 2026 shows no note. | route test + UI test |
| AC2 | Given RM X with a note for November 2026. When a planner saves a note for December 2026. Then November 2026 keeps its text, December 2026 shows the new note, and the history returns revisions of both months. | route test |
| AC3 | Given RM X with a note. When the planner saves an empty text. Then the RM X row stays in the list with "—" in the "Catatan" column, the `rm_planning_notes` row is deleted, and the history shows a revision with the old text and an empty after-text. | route test |
| AC4 | Given two planners who read version 1. When both save. Then one gets 200 and the other gets 409. | parallel service test |
| AC5 | Given only `forecast:rm:read`. Then the lists and the history return 200 and the save returns 403. Without a token, 401. | route test |
| AC6 | Given a finalized RM period. When a planner saves a note for that month. Then 200. | route test |
| AC7 | Given a note. When the RM forecast of that month runs or resets. Then the note and its revisions stay. | service test |
| AC8 | Given notes on a list page of 500 RM. Then the list reads the notes in one batch query for the page (one reader call inside the reader's `Promise.all`), not per row. The Discontinue material view reads them in one reader call. | service test (query count) |
| AC9 | Given a note that starts with `=`. When the CSV is exported. Then the cell starts with `'`. Given `<b>` in a note. Then print shows the literal text. | report test |
| AC10 | Given a note. Then the Discontinue material view of the same month shows it for that RM. | route test |

## Abuse cases

| ID | Case | Attack | Expected result | Rule | Test | Status |
|---|---|---|---|---|---|---|
| AB1 | Client-set fields | Body carries `created_by`, `updated_by`, `rm_id`, or unknown fields | 422 (strict schema); the actor comes from the token | S10 | route test | implemented |
| AB2 | Lost update | Two saves with the same `version` | One 200, one 409; one revision per accepted save | BR5, D13 | parallel service test | implemented |
| AB3 | Double create | Two parallel first saves for one RM and month | One 200; the other 409 (P2002) | BR1, D13 | parallel service test | implemented |
| AB4 | Cross-scope read | Not applicable: RM notes belong to no warehouse, outlet, or client scope | — | S09 | N/A | implemented |
| AB5 | Oversized text | A note over 2000 characters, or a body over the body limit | 422; 413 for the body limit | BR2 | route test | implemented |
| AB6 | Formula or HTML injection | A note starts with `=HYPERLINK(...)` or holds `<script>` | CSV cell prefixed with `'`; print and screen show the literal text | S18 | report test | implemented |
| AB7 | History rewrite | A client tries to change or delete a revision | No such endpoint; 404 | BR4 | route test | implemented |

## SOP decisions

| Rule | Decision | Reason |
|---|---|---|
| D11 | Note: hard delete on clear. Revision: append-only, never deleted. RM foreign keys `onDelete: Restrict` | The revision table is the history the user asked for |
| D13 | Unique `(rm_id, month, year)`; atomic update with a `version` guard; P2002 → 409 | Holds BR1 and BR5 under parallel saves |
| D09 (no N+1) | One batch read per page or report: `rm_id = ANY(ids)`, month, year (L132) | Lists hold up to 500 RM; reports up to 50,000 |
| H06 | Additive only: optional `note` on the RM row and on the Discontinue material row; new report column id `note` | Existing clients still parse the responses |
| S05 | No row scope; permission only | Planning data is global |
| D10, FD04 | History: paged, `take` ≤ 100, newest first. Mode: paged in the dialog | One RM can collect many revisions |
| J02 | n/a: no job | Single-row writes |
| A-rules | Discontinue reads notes through a reader in `forecast/rm/internal/`, never through a service import | No cross-feature service import |

## Decisions and open questions

- Decided 2026-11-11 (user): the note shows on Master RM, the four Recommendation groups, and the Discontinue material view.
- Decided 2026-11-11 (user): one note per RM and month, shared by every screen.
- Decided 2026-11-11 (user): each month keeps its own note; every change is a revision, and a "Riwayat Catatan" dialog shows it.
- Decided 2026-11-11 (user): a finalized period does not lock notes; write needs `forecast:rm:adjust`, read needs `forecast:rm:read`.
- Approved 2026-11-11 (user, with the docs): A1, the note column goes into the reports of the six screens (Discontinue material: CSV only, it has no print).
- Approved 2026-11-11 (user, with the docs): A2, an empty save clears the note; the revision keeps the old text.
- Known effect: a note written on the Discontinue view also shows on the General Recommendation (BR1).
