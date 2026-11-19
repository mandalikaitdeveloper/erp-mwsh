# Purchase frontend CODE review — round 1

- Reviewer: Gemini Hydrogen High in AGY plan mode with high effort.
- Author: Claude Sonnet Medium.
- Base: `bb46653a0c70f3df181e50a57f59dd91e844bf74`.
- Reviewed: `f9649d603851fc9d1847519733ba9b9295a66266`.
- Verdict: CHANGES REQUESTED.
- Correction dispatch: `ctx_9a3a2e8fa32c`, task `task_2fe5e3c4bef9`.

The reviewer received exact diff partitions with the approved UI and frontend rules.
The first test partition exceeded the input limit. Three smaller inputs completed its review.
The original responses are in `/tmp/purchase-flow-execute/code-fe-r1-part*.out.txt`.

## Findings and disposition

| ID | Severity | Location and rule | Finding and disposition |
|---|---|---|---|
| FE1 | High, rejected | `po-editor.tsx:304`, Tailwind hidden state | Tailwind 4.3.3 Preflight gives `[hidden]` an important display rule. Verify one visible step in the integrated browser. |
| FE2 | Medium | `purchase/po/$slug/edit.tsx:20`, `purchase/po/index.tsx:28`, `use.po.ts:48`, FD05 | Canonical greps confirm three deprecated calls. Replace them and preserve fresh reads on conflict. |
| FE3 | Medium | `po-draft-diff.ts:5-45`, `po-editor.tsx:266-270`, wizard design | Reload can discard same-length charge and term edits and fields absent from the diff. Retain all unsaved changes for review. |
| FE4 | Medium | `po-wizard-summary.tsx:10,68,77`, FD08 | Use shared dates, quantities, and amounts. |
| FE5 | Medium | `use.po-list-search.ts:8-28`, `ready-work-order-section.tsx:35-39`, FD04, FT05 | Use the shared URL debounce and retain Back navigation state. |
| FE6 | Medium | `ready-work-order-section.tsx:34,139-156`, AC1, AC3 | Refresh the quantity, version, and quotes after a conflict. Require confirmation against the refreshed state. |
| FE7 | Medium, conditional | `use.po.ts:95-96`, FD10 | The policy hook reads one resource. Check refetch behavior before applying the combined-hook skipToken recommendation. |
| FE8 | Medium | `po-ready-wo-section.test.tsx:108-127`, FQ05 | Fix tests that depend on the current month. |
| FE9 | High | `approval-policy-page.test.tsx:18-38`, FQ03 | Use the real SelectForm and an isolated store. Retain failure and pending coverage. |
| FE10 | Medium | `po-list-page.test.tsx:16-65`, `po-editor.wizard.test.tsx:28-48`, FQ03 | Correct the mock boundaries for list tests. Use component hook mocks or an explicit integration test for the wizard. |
| FE11 | Low | `po-editor.tsx:294,345,350`, wizard design | Show labels for new materials and keep displayed values aligned with the current form. |
| FE12 | Low | `submit-dialog.tsx:122-129`, AC32 | Remove the invitation to confirm when publish access prevents confirmation. |
| FE13 | Low | `approval-policy-page.tsx:61,85`, FT06, FF03, FF06 | Name the props. Map the policy field error to its form control. |
| FE14 | Low | New components and `purchase/po/new/index.tsx`, FT06, FA01 | Use named props and feature-owned validation where needed. |
| FE15 | Low | `po-infinite-lists.tsx:110`, FU07, FU08 | Localize the empty state status. |
| FE16 | Low | `components/index.tsx:118-149`, AC19 | Make the manual PO category explicit when the current filter does not select an eligible category. |
| FE17 | Low | `menu-search.test.tsx:233-239`, FQ05 | Restore two-option keyboard coverage. |
| FE18 | Low, accepted legacy pattern | `po-detail.test.tsx:35-38`, FQ03 | Preserve the existing integration boundary. Review any Purchase arrival test addition. |
| FE19 | Low | `system-settings/routes.test.ts:20-41`, `routes.wizard.test.ts:74`, FQ04, FQ05 | Check the unloaded user state and assert the specific edit authorization rejection. |
| FE20 | Low | `po-list-page.test.tsx:84,88`, `po-ready-wo-section.test.tsx:39`, FT01 | Parse test search values with the feature schema. |

The author reported a gap in the Purchase arrival success message (AC14). The correction may add a narrow callback to the existing dialog. Keep the QC receiving workflow intact.
