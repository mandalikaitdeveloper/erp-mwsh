# Purchase integrated CODE review — round 1

- Reviewer: Gemini Hydrogen High in AGY plan mode with high effort.
- Reviewed commit: `56e3c9ecbaeef71ca3a7afca882ca0fba26889c5`.
- Base: `a744a8d4430ada3a0085878f226d98684b9d4d1f`.
- Verdict: CHANGES REQUESTED.
- Correction dispatch: `ctx_e89c505b077b`, task `task_c013712de821`.

The review covered the integrated diff in ten partitions. Five approved. Five requested frontend changes.
Each response is retained in `/tmp/purchase-flow-execute/code-branch-r1-*.out.txt`.
The integrated backend, contract, documentation, and QC hand-off callback partitions approved.

| ID | Severity | Location | Disposition |
|---|---|---|---|
| O7-F1 | High | `po-editor.tsx:105-111,170-173,213-217,284` | Navigate from the summary using current client or server validation issues. Test the affected form submission paths. |
| O7-F2 | Medium | `purchase/po/new/index.tsx:9-13`, `po-wizard-page.tsx:25-27` | Guard draft lookup mounting during auth bootstrap. Verify scoped lookup and wizard permissions. |
| O7-F3 | Medium | `po-wizard-page.tsx:26,49,57-60` | Reset state per draft or category. Honor an explicit step change while keeping form values. |
| O7-F4 | Medium | `submit-dialog.tsx:51-68,122-175` | Keep the rejected policy revision blocked if reload fails. Show a retry message and require new confirmation. |
| O7-F5 | Medium | `approval-policy-page.tsx:85-115` | Keep the proposed mode and reason after conflict. Block apply and label the stale data while a reload fails. |
| O7-F6 | Medium | `ready-work-order-section.tsx:101-152` | Recover from an empty last page or out-of-range URL. |
| O7-F7 | Medium | `po-list-page.test.tsx:137-138,305-312` | Assert the existing category paging reset and lookup permission gate. Restore essential retained list coverage. |
| O7-F8 | Medium | `use.candidates.test.tsx:74-109`, `rm-supplier-compare-dialog.test.tsx:204-235` | Verify new idempotency key after a changed allocation payload and preservation for a same-payload retry. |
| O7-F9 | Medium | `po-editor.wizard.integration.test.tsx:215-218`, `routes.wizard.test.ts:26-81` | Exercise manual submit payload and the route and capability boundaries. |
| O7-F10 | Medium | `approval-policy-page.test.tsx:148-159` | Exercise the actual 400 field error from the settings PUT. Keep its API contract. |

Frontend low findings include read-only supplier comparison, preserving typed rates on refresh, and summary presentation. Address relevant behavior with this correction.
Backend low findings include broad supplier ID transfer, transient read snapshots, and three optional coverage additions. Preserve the accepted planner disposition.
Shared revision values compare as strings. An out-of-range revision cannot reach an integer write through this path. Direct schema tests exist in the test partitions.
