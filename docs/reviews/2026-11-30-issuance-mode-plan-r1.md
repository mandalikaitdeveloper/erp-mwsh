# PLAN review r1 — issuance-mode

- Reviewed commit: eaf025e32
- Reviewer: Codex CLI (Orca worker, dispatch `ctx_48500aaa2c5e`), model `gpt-6.2-sol`, effort `high`
- Author: Claude Code (`claude-opus-5-5`)
- Review worktree `git status --short` before and after: empty (review valid)

Verdict: REVISE
Summary: [Certain] Every AC1–AC40 and BR1–BR13 is named in a Verification, but several clauses lack a runnable check. AC40 fixes DESIGN F48 (without October usage the ASC fallback puts E/F before G, while tied demand by id puts G first). Revisions are needed in the Others scope, the import transaction, and the cross-track verification.

## Findings and dispositions (all accepted; fixed in the next commit)

- P1 high (BR11) — `rm-forecast.read.shared.ts:510`, `:600-615` skip the outlet safety and planning overlay for `is_others=true`; changing the source only leaves `OTH-REC` on the engine row. → N4 runs the overlay and outlet safety for `is_others=true` while active; T9 adds a fixture whose FG_BOM value differs from the stored row.
- P2 medium (T07) — domain checks (`issuance.service.ts:285-300`, `:380-382`) can answer before the mode; RM deleted before the re-read (`:309`). → N1: plain mode read first for schema-valid requests, locked read final; 404 `RM_NOT_FOUND` on the re-read. T7 tests the priority.
- P3 medium (D12, J05) — empty rows return success before any gate (`bulk.upsert.ts:32`); cache and channel checks (`worker :36`, `:46`) run before the gate; `failedReason` is text. → N3: gate first, empty return after it, `UnrecoverableError("RM_ISSUANCE_DISABLED")` matched by exact string. T8 tests both.
- P4 medium (D09, D10, T07) — order shape undefined; no Others-demand page-2, filter, `sortBy=code`, or list/report equality cases. → N7 (one SQL fragment, predicate before demand and LIMIT/OFFSET); T10 tests added, plus "active order SQL reads no `rm_issuances`".
- P5 medium (T06, L174) — `rm-category-filter.test.ts:134-172`, `buffer/buffer.sort.test.ts:113-119` depend on the mode. → Added to T10 with pinned modes.
- P6 medium (L174, L228) — `apps/api/src/test/reports/forecast-reports.service.test.ts:147-155`, `:229-258` unowned. → BE owns it; T10 pins the mode and tests SELECTED with an excluded Others RM (409).
- P7 medium (L007, L217) — `sidebar.permissions.test.ts:579-585`, `issuance-routes.test.tsx:66-67`, master picker mocks. → T15 and T16 list them; dialog tests mock the new picker.
- P8 medium (FD05, FS01) — act-as `/me` path (`use.act-as-session.ts:36-51`), login/logout reset, out-of-order refetch, list/rekap invalidation. → N6 (flag on the user state, sequence number); T14 owns act-as; T15 names the invalidation.
- P9 medium (L217, L268) — T19 lacks `test:ui`; a global scope filter would change `permission-summary.tsx:10`. → T19 runs `permissions-dialog.test.tsx`; the filter lives in the editor only.
- P10 medium (BR3, BR4, L268) — preview and execute 409 before a `jobId` (`upload-panel.tsx`, `preview-table.tsx`); three URLs; lock in a stale dialog; job result after a flag change. → T16 owns them and tests each.
- P11 medium (BR10, H06, L268) — AC18 report clause unassigned; responses without parts. → T10 asserts the CSV total and no parts in print/CSV; T18 shows the total without a tooltip when parts are missing.
- P12 medium (L007, L268, T07) — Others and anchor safety, run snapshot flip, report/export scope in both modes. → T9 and T7 add those cases.
- P13 medium (L228, flow §6.3) — FG test and security files outside May write; §6.3 rows; two ledger writers. → Ownership rows fixed; §6.3 owners named; only the orchestrator writes the ledger.
- P14 medium (FQ06, L120) — T20 merged self-review, gate, and merge; browser approval not recorded; AC37 in BB; export/print skills. → T20 self-review and T21 hand-off split; gate order stated; browser QA asked in the start bundle; race ACs cite integration tests; `export-csv`, `print-report` on T7 and T10.
- P15 low (T06) — AC5 bound to 2026-11 by the wall clock. → Tests compute the open month with `latestClosedPeriod()`.
- P16 low (H06) — role update and Forecast RM changes missing from api.md and Postman. → api.md RBAC table; T22 Postman scope widened.

AC40 (DESIGN r6 F48): confirmed fixed by the reviewer.
