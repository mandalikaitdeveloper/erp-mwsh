# Bulk FG status plan review, round 1

Reviewed commit `6bed3dad4adefd2f500eaf4eab2216015812edc3`

Reviewer Claude Code 2.1.310, Opus, high effort.

Verdict: REVISE
Summary: The plan follows the approved design on scope (only checked FG, across pages), lock order, the blocker contract, 401/403/409/413/422 coverage and stale-selection handling. Two medium SOP gaps are open in T5: the status dialog is a form dialog but the task has no forms skill or rules, and T5 changes the logic of a selection hook used by 12 screens without naming a test that fails first. Four low findings are about contract naming and docs completeness.

Findings:
- id: F1
  severity: medium
  rule: FF01, FF05, FF06, FF07 (frontend-dev-flow layer C)
  path: docs/plans/2026-11-10-fg-bulk-status.md:24
  evidence: [Certain] The design describes a form dialog: `docs/modules/inventory/fg/ui.md:27` has "Status baru | Pilih status", `ui.md:31` says "Require a status choice before confirmation", and `ui.md:39` maps server errors into the dialog. The layer map sends "form dialogs, destructive confirms" to `frontend-forms` (`.agents/skills/frontend-dev-flow/SKILL.md:69`). FF01 says forms MUST use react-hook-form with `SelectForm` (`frontend-dev-flow/references/rules.md:88`). FF06 and FF07 cover error mapping and the mutation submit (`rules.md:93-94`). T5 lists only `frontend-ui`, `frontend-auth`, and `frontend-testing`, with no FF rule. Two results follow. The executor may build the status choice with local state and a raw Select. The CODE reviewer will not check the FF rules.
  fix: Add `frontend-forms` to T5 REQUIRED SKILL. Add FF01, FF05, FF06, and FF07 to its Rules. Say in N5 that the status choice is a one-field form built on `RequestFGBulkStatusSchema`, and that 422 details go through `handleApiFormError` or the `errorAtom` fallback.

- id: F2
  severity: medium
  rule: testing-policy (frontend hooks are test-first); feature-plan task rule 3 and task rule 1; L055
  path: docs/plans/2026-11-10-fg-bulk-status.md:24
  evidence: [Certain] T5 changes the logic of `apps/web/src/hooks/use-table-report-selection.ts`: a guarded post-success clear and the removal of blocking slugs (N5, plan line 37). Today `clearSelection` resets to the closure fingerprint and nothing else (`use-table-report-selection.ts:18`), so this is new behavior. The hook has 12 callers outside the FG feature, among them suppliers, inventory/rm, issuance, and forecast (Grep for `useTableReportSelection(`). T5 Verification says "Run …" and does not name a test that fails first. The design's Codebase findings list the hook only as "Exists", with no "Affected" callers (`README.md:10`). T5 also puts hook logic (a hooks layer) and UI components in one task.
  fix: Split the hook change into its own `fe` task: layer hooks, Files = the hook and `src/test/hooks/use-table-report-selection.test.tsx`. Verification: RED → GREEN with `bun run --cwd apps/web test:ui src/test/hooks/use-table-report-selection.test.tsx`. That test file does not match the `use.*` pattern, so it stays in the UI project (`vitest.ui.config.ts:7-10`). State that the API change is additive and that `clearSelection` keeps its current behavior for the other 11 screens. Let T5 depend on that task.

- id: F3
  severity: low
  rule: H07, wire contract single source (AGENTS.md → Project)
  path: docs/plans/2026-11-10-fg-bulk-status.md:33
  evidence: [Likely] The web app must branch on the code `FG_BULK_STATUS_BLOCKED` (`api.md:9`, N4). N1 locks the request, response, and details schemas but not the code value. Without it, the API and the web app each hard-code the string. The repo already shares error codes, for example `PURCHASE_ORDER_ERROR_CODE` (`packages/shared/src/purchase/po/po.schema.ts:245`).
  fix: Add an exported error-code constant to T1 and N1, next to `FGBulkStatusBlockedDetailsSchema`. Have T3 and T4 import it.

- id: F4
  severity: low
  rule: Writing standard (one term for one meaning); H07
  path: docs/plans/2026-11-10-fg-bulk-status.md:33
  evidence: [Certain] N1 says "affected count". The design says "changed count" (`README.md:39` B5, `README.md:47` AC3, `api.md:5`, `api.md:20`). The existing Others endpoint returns `{ affected }` (`fg.service.ts:439`), so a T1 author may copy that name and its meaning. The meanings differ: Others updates every active row (`fg.service.ts:450-453`), while B5 counts only changed rows. Neither the design nor the plan names the wire fields for the count or for the blocker's product code (`api.md:13`).
  fix: Use "changed count" in N1. Name the wire fields there, for example the success count field and `blocked[].{slug, code, reason}`, so T2–T4 test against one name.

- id: F5
  severity: low
  rule: feature-plan task rule "Files: exact paths"; feature-plan step 8
  path: docs/plans/2026-11-10-fg-bulk-status.md:25
  evidence: [Certain] The Ownership row gives the docs track "Product status" (plan line 54). T6 Files leaves out `docs/prd/README.md`, whose row 45 is still `designed`. The T6 Verification step "Resolve links" names no command or check.
  fix: Add `docs/prd/README.md` to T6 Files. Rewrite "Resolve links" as a concrete check, for example a grep for the relative link targets, or run the design-board render with `--plan`.

- id: F6
  severity: low
  rule: T07, A10 (exceptional conditions)
  path: docs/plans/2026-11-10-fg-bulk-status.md:34
  evidence: [Guessing] The batch locks up to 500 FG rows inside a Prisma interactive transaction. A concurrent Prodev create or adoption holds some of the same rows (BR19, `docs/modules/prodev/README.md:192`). The bulk transaction then waits, and the wait can pass the default interactive transaction timeout, giving a generic 500 instead of a typed error. The existing Others path has the same exposure (`fg.service.ts:441-447`), so this is not new. N2 tests the race outcome but not the error the user sees when a wait times out.
  fix: In N2, state the expected result of a lock-wait timeout: the existing error envelope, zero rows updated, and the web app showing the generic failure. Or record the known gap and accept it.

Coverage: Read `.agents/prompt-review.md`, the whole plan (80 lines), and all five module docs: `docs/modules/inventory/fg/README.md`, `api.md`, `ui.md`, `flow.md`, `data.md`. Checked plan claims against this code:
- **Backend:** `apps/api/src/modules/application/inventory/fg/fg.route.ts`, `fg.controller.ts`, `fg.service.ts:295-494`, `inventory/shared/prodev-member.shared.ts`, `lib/errors.ts`, `middleware/error.handler.ts`. The `FinishGood` model is in `prisma/schema.prisma:378-403`: slug is VarChar(150) and `updated_at` uses `@updatedAt`, so the 150-character bound and the timestamp claims hold.
- **Sheet sync:** FG sheet sync does not carry status, so the bulk path needs no enqueue.
- **Frontend:** `apps/web/src/lib/api.ts` (ApiClientError body carries details), `hooks/use-table-report-selection.ts`, `lib/table-report-selection.ts` (page, take, and sort are excluded from the fingerprint; trash and filters are included), `features/inventory/fg/components/index.tsx` (Others uses current-page `selectedSlugs`; reports use all `selectedIds`), `use.fg.ts:94-226` (cache invalidation and labels), `components/table/columns.tsx:95-124` (labels match), `test/inventory/fg/fg-bulk-permissions.test.tsx:1-60`.
- **Commands and paths:** the Vitest logic and UI include patterns (all test files land in the projects the plan names), the `apps/api` and `apps/web` package scripts (`postman:validate`, `test`, `test:logic`, `test:ui` exist), and the existence of every listed test file and the Postman collection.
- **Workflow and docs:** the Prodev BR12, BR19, and BR25 lock protocol, `docs/prd/README.md`, `docs/modules/README.md`, the feature-plan SKILL checklist, the frontend-dev-flow layer map, and the frontend FF/FU/FS rules. Backend rules checked: A01, D04, H05–H07, S06, S10, S22, T02, T11.
- **Mapping:** every business rule (B1–B5), acceptance criterion (AC1–AC5), and abuse case (AB1–AB6) maps to a task Verification.

### Coverage (owasp.md)
- Idempotency: not found. S11 is decided as a natural no-op (`README.md:73`, AB5). The N2 replay test covers it. There is no stock or money effect.
- Race conditions: F6 (low). Checked ID-ordered `FOR UPDATE` plus the Prodev guard under the BR19 order, N2 tests for overlapping batches and the adoption race, and that the post-lock WHERE recheck excludes rows trashed concurrently.
- N+1: not found. The plan has one lock query, one batched membership query (`findOpenProdevMemberFgIds`), and one `updateMany`. The web app sends one PATCH, and N4 asserts the exact body.
- A01 Access control / API1 / API5 / API7: not found. The route uses `requirePerm(inventory:fg:write)` (N3). `<Can>` is UX only. 401 and 403 are tested. A slug list is master data with no per-row ownership.
- A02 Misconfiguration / API8: not found. The route goes through the existing middleware stack and error envelope.
- A03 Supply chain: n/a. The plan adds no dependency.
- A04 Cryptography: n/a.
- A05 Injection: not found. The existing pattern uses `Prisma.join` in tagged templates (D04).
- A06 Insecure design / API6: not found. The batch is all-or-nothing, capped at 500 entries, and dedupes slugs.
- A07 Authentication / API2: not found. The actor comes from the session (S10, N3).
- A08 Data integrity: F3 and F4 (low, contract naming). The schema is strict, uses the shared enum, and is locked before the fe track.
- A09 Logging and alerting: not found. One activity entry after success fits the 255-character limit.
- A10 Exceptional conditions: F6 (low). 409 details are parsed with the shared schema, and other errors fall back to existing handling (N4).
- API3 Object properties: not found. The strict request rejects actor fields (AB2).
- API4 Resource consumption: not found. The body limit is 512 KiB with 413 before validation, `.max(500)`, and slugs up to 150 characters.
- API9 Inventory: not found. T6 updates Postman and the module docs (F5 for the PRD row).
- API10 Third-party APIs: n/a. There is no outbound call, and the sheet sync does not mirror status.

Limitations: I did not run tests or gates; this stage is read-only. I did not read the `backend-security-review`, `backend-code-review`, or `frontend-code-review` skill files. I did not open `apps/web/src/features/inventory/fg/fg.service.ts` or the full `docs/conventions/testing-policy.md`. The testing-policy claim in F2 relies on the AGENTS.md summary. The Prisma interactive transaction timeout in F6 is from general Prisma knowledge; I did not check it against this repo's `config/prisma.ts`.

## Dispositions

| Finding | Decision |
|---|---|
| F1 | Accept. Load the form skill and specify the shared form schema, status field, and error handling. |
| F2 | Accept. Split out the guarded selection clear and require RED → GREEN. Put its test in the existing logic project by renaming the test file. |
| F3 | Accept. Include a shared error-code constant in the contract lock. |
| F4 | Accept. Name the changed count and blocker fields in the lock. |
| F5 | Accept. Name the product status file and the documentation checks. |
| F6 | Accept the failure-path clarification. Preserve the selection and use the standard fallback on transaction failures. |

The user also requested a merge from the latest main before the PR. The plan records that step and the required verification.
