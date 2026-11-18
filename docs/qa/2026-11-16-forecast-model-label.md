# QA: Forecast Model Label

- Date: 2026-11-17
- Branch: `feature/forecast-fg-model-label`
- Source commit: `f974b2a28`
- Scope: [Forecast Model Label](../modules/forecast/model-label/README.md)

Result: PASS

## Environment

Used isolated local databases, an isolated Redis instance, and saved test forecasts.
Used real app components and report renderers in a local Chrome test fixture.
Used A4 landscape with 12 monthly columns for Forecast FG, Master RM, and Recommendation.
The local visual files are in `.design-board/forecast-model-label-qa/`.

## Black box

| ID | AC | Type | Steps | Expected | Actual | Result | Evidence |
| --- | --- | --- | --- | --- | --- | --- | --- |
| BB1 | AC1 | Main | Load the FG list in Model with one saved statistical model. Print FG. | One label above the months and under Nama FG. | The row and name cell each show one matching label. | PASS | FG list test, `screen-4.png`, `fg-print.pdf` |
| BB2 | AC2 | Negative | Switch Forecast FG to Percentage. Project a previously saved statistical model. | Omit the label. | The list omits it. The print API returns null. | PASS | FG list and report tests |
| BB3 | AC3 | Main and negative | Set FG inactive in Model. View and print RM engine and BOM results. | Label RM engine results. Omit it on BOM rows. | Master RM and Recommendation show eligible labels. BOM rows omit them. | PASS | RM list, Recommendation, anchor, and report tests, `rm-print.pdf`, `recommendation-print.pdf` |
| BB4 | AC4 | Boundary | View horizons of 1, 2, 4, and 12 months. Include a long model name and conflicting history. | A single label fits inside the width of the month strip. Omit mixed-model labels. | Each label stayed within the strip. A conflict beyond month 1 hid its label in longer windows. | PASS | `screen-1.png`, `screen-2.png`, `screen-4.png`, `screen-12.png` |
| BB5 | AC5 | Selection | Print all and selected rows. Use both valid names and a hidden name column. Export CSV. | Place each label under its own name. The print projection stays out of CSV. | The report selection and row tests passed. The transport kept the existing CSV requests. | PASS | API report and web report tests |
| BB6 | AC6 | Access and compatibility | Request reports with a legacy body or without read permission. | Legacy bodies keep the original payload. Existing guards return 401 or 403. | Both legacy DTOs parsed. The original authorization and validation tests passed. | PASS | `table-report.schema.test.ts`, `forecast-reports.routes.test.ts` |

## White box

| ID | BR / AC | Code location | Test evidence | Result |
| --- | --- | --- | --- | --- |
| WB1 | BR1–BR3, AC1–AC3 | Shared mode gate and FG/RM report services | Contract, list entry-point, and API report tests | PASS |
| WB2 | BR4, BR6, AC4 | `resolveForecastModel` | `model-label.test.ts` and mixed-history report/list tests | PASS |
| WB3 | BR5, AC5 | FG and RM production print renderers | `forecast-reports.test.tsx` asserts position, row identity, and name weight | PASS |
| WB4 | BR7, AC6 | Print-only schemas and existing read guards | Strict shape, legacy responses, CSV exclusions, and route tests | PASS |
| WB5 | AB1–AB3 | Report routes, scope, and HTML renderers | Route authorization, exact selected membership, and escaped name tests | PASS |

## Security review

| Track | Evidence file | High or medium open | Result |
| --- | --- | --- | --- |
| Backend | [Security review](../reviews/2026-11-17-forecast-model-label-be-security.md) | 0 | PASS |
| Frontend | [Security review](../reviews/2026-11-17-forecast-model-label-fe-security.md) | 0 | PASS |

## Final verification

- Backend suite: 5,712 passed. The isolated retry resolved one QC architecture timeout.
- Shared suite: 1,349 passed.
- Frontend logic: 2,696 passed. Frontend UI: 1,847 passed.
- API and web type checks, contract parity, and security scan passed.
- Frontend conventions returned two advisory warnings. The frontend verification passed.

## Sign-off

Local implementation and visual evidence are available in the feature worktree.
Black-box visual sign-off: User, 2026-11-17. The user approved the local screen and PDF previews.
