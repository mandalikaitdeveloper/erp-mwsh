# Forecast Percentage — Frontend Verification

## Review remediation — 2026-10-05

Automated FE suite: **232 files / 1578 tests PASS**. Final Growth clear/year
regressions: **28/28 PASS**. FE check/typecheck and build PASS. Browser remains
unverified by explicit owner choice; automated results do not close manual cases.
Full BE/FE evidence and environment recovery:
[remediation report](../superpowers/reviews/2026-10-05-forecast-percentage-remediation.md).

Additional manual cases, still unverified:

| Case | Expected |
| --- | --- |
| Percentage gross 1000, opening stock 300 | Table, print row/KPI and CSV Need Produce agree at 700 |
| MODEL/RM/Others print | Existing stock deduction unchanged |
| Settings changed while dialog closed | Each open fetches current settings; fetching/error blocks run; Percentage warning matches fresh method |
| Dirty Growth draft then change year | Previous-year values cannot save into new year; delayed/failed fetch disables save |
| Clear configured Growth month | Save sends null only for edited month; zero stays zero and untouched months unchanged |

Date: 2026-10-04. Scope: Task 7 of
`docs/superpowers/plans/2026-10-04-forecast-percentage-engine.md`.
Branch: `feature/forecast-percentages`; base/PR target: `main`.
Mode: FULL EXECUTION. Owner explicitly authorized frontend execution against
the evolving workspace shared contract at 22:45 WIB. Backend owns database,
shared contract, engine, services and their handoff evidence. This report does
not claim backend completion or database readiness.

## Frontend scope and skills

Loaded: `feature-context-load`, `frontend-dev-flow`, `executing-plans`,
`frontend-schema-dto`, `frontend-query-hooks`, `frontend-ui-design`,
`frontend-type-safety`, `frontend-testing`, `verification-before-completion`.
Applied `docs/conventions/testing-policy.md` and frontend SOP rules.
Direct shared imports; existing settings/run query factories and mutations.
No transport, route, permission key or environment-variable changes.

`docs/DESIGN.md`, `docs/conventions/reference-features.md` and
`docs/conventions/gotchas.md` are absent. Operational baseline: current
`styles.css`, `frontend-ui-design`, frontend SOP, and existing Forecast RM
service/query/hook/dialog neighbor. Anti-pattern checks: no local wire schema,
no statistical Percentage option, no double stock deduction in presentation,
persisted row marker rather than current method for edit protection.

## Automated evidence

- Settings baseline: 20/20 PASS.
- Settings RED: 20 PASS, 2 FAIL (inactive selection and visible validation).
- Settings GREEN: 22/22 PASS.
- Run-dialog baseline: 8/8 PASS; four new behavior cases RED; final dialog
  tests 15/15 PASS (FG 10, RM 5).
- Row controls baseline: 28/28 PASS; three new persisted Percentage behavior
  cases RED; final row/column tests 33/33 PASS.
- Integrated focused command (five changed Forecast test files): 70/70 PASS,
  exit 0, after parallel work completed.
- `bun run check`: exit 0; conventions 0 errors/warnings, architecture 9/9
  PASS, typecheck exit 0.
- `bun run build`: final production build exit 0 after parallel edits.
- Changed-file security scan: 8 production files, 0 findings, exit 0.
- Manual `frontend-security-review`: PASS, no findings; evidence at
  `docs/superpowers/reviews/2026-10-04-forecast-percentage-fe-security-evidence.md`.
- `git diff --check`: exit 0.
- Security checkpoint approved by owner with `continue` at 22:55 WIB.
- Full FE suite (`bun run test --maxWorkers=2`): 231 files / 1566 tests PASS,
  0 failures, exit 0; duration 572.98 seconds. Covers logic, UI and architecture
  in one run; separate partition commands were not repeated.
- Independent and coordinator `frontend-code-review`: 8 production files and
  5 changed test files inspected against Task 7, shared contracts, settings/run
  hooks and frontend SOP. No urgent issues or suggestions found. Code-review
  checkpoint approved by owner with `setuju` at 23:14 WIB.

## Task 7 delivery checklist

- [x] FG/RM statistical options imported from shared subset.
- [x] FG Percentage submissions omit model selection and `model_used`.
- [x] Targeted group recalculation/draft replacement explained.
- [x] Persisted Percentage gross/net meanings and labels displayed.
- [x] Inactive FG prevents Percentage selection and validation errors display.
- [x] Persisted Percentage manual and additional-safety controls protected.
- [x] Optional skip details displayed; existing responses remain compatible.
- [x] Behavioral regression coverage, full FE suite, check/typecheck/build.
- [x] Changelog and FE evidence updated; security review approved.
- [x] Code-review checkpoint acceptance (`setuju`, 23:14 WIB).
- [ ] Browser/visual matrix — skipped by explicit owner choice.

FE implementation and automated checks are complete. Browser evidence,
backend integration and deployment readiness are not claimed. No FE commit
or push performed by this executor; backend/shared work remains independently
owned.

Security and code review checkpoints remain required by `frontend-dev-flow`.
Browser verification: skipped — owner explicitly declined at 22:53 WIB.
TestSprite: skipped — not requested.

## Browser case matrix

Use existing authorized actors and fixtures. Obtain explicit browser approval
before opening a browser or starting/restarting servers. Do not invent fixtures
or mutate unrelated records. Mutation cases require an approved isolated test
group and periods with restorable settings/drafts. Otherwise record blocked.

| ID | Actor / precondition | Actions / scope | Expected UI and request evidence |
|---|---|---|---|
| FE01 | Settings manager, FG active, MODEL | Select Percentage and save; settings write | Percentage selectable; PUT retains active FG; growth controls shown. Restore original settings after approved writes. |
| FE02 | Settings manager, FG inactive, MODEL | Inspect method buttons; read-only | Percentage disabled with explanation; MODEL unchanged. |
| FE03 | Settings manager, Percentage selected | Turn FG off and save; invalid form | Field error visible; no PUT; method remains Percentage. Selecting MODEL permits save. |
| FE04 | Read-only actor | Settings and Forecast dialogs; read-only | Existing write permission gates retained; settings controls disabled; run action unavailable without existing run permission. |
| FE05 | FG active, MODEL | Open global and per-FG run; approved draft write if run | Statistical choices include AUTO, exclude Percentage; MODEL payload unchanged. |
| FE06 | FG active, Percentage, configured isolated group | Open per-FG run; approved draft write if run | No model field; group recalculation/draft replacement notice; request omits `model_used`. Confirm completed response and group rows when backend ready. |
| FE07 | Settings loading / failed request | Open FG run; read-only with intercepted read failure | Loading/error shown; run submission blocked; no guessed method. |
| FE08 | Persisted Percentage draft, then MODEL setting | Inspect month and safety controls; read-only | Percentage label; gross is after EDAR, final is net of allocated stock; manual final/ratio/additional safety unavailable despite MODEL setting. |
| FE09 | MODEL draft and Others fixture | Inspect original controls; read-only | Existing editable behavior retained; finalized rows remain protected. |
| FE10 | Completed FG run with skip details | Inspect completion; read-only | FG and reason readable until explicit close; old responses without details remain compatible. |
| FE11 | RM run dialog under either FG method | Inspect dialog; read-only | Statistical choices only; no Percentage; existing RM payload/control behavior. |
| FE12 | All affected dialogs/settings | 375px / 768px / desktop; Tab, Shift+Tab, Enter, Escape | No unintended horizontal overflow; readable notices/errors; visible focus; modal focus/close behavior; in-progress jobs cannot close. |

For each browser case capture URL, actor/permission, fixture, viewport,
observable controls, relevant request/response, console/page errors and
screenshot. Run read-only cases first, approved mutations second; restore
exact original settings/drafts and verify cleanup. Report blocked cases
separately from PASS. Build and Vitest do not prove browser behavior.
