# Purchase order draft navigation

Status: local frontend implementation, awaiting QA. SA and FE executor: Codex GPT-6, Kujangga, local session.
Owner module: `apps/web/src/features/purchase/po/`.
Baseline: [Draft PO core](../draft-po-management/README.md) and [current interactions](../draft-po-management/ui.md).

## Problem and impact

Buyers leave PO detail to correct a draft. The separate editor changes the available sections and does not remember the starting section.
A buyer should correct a payment term, verify the resulting total, and continue without searching for the PO or section again.
A buyer creating a PO should keep entering items after the first save.

Success means one action reaches the requested field, one save covers the draft, and the intended section remains visible.
Scope covers existing draft detail, create and edit entry points on desktop, tablet and phone.
Keep the current permissions, validation, calculations, approval commands, print behavior, history, data ownership and retention.
Exclude changes to the API, database, shared contract, lists and corrections after approval.

## Codebase findings

Paths below start at the owner module unless they start with `apps/`, `packages/` or `docs/`.

- Exists: detail has separate anchors and opens the edit route (`components/po-detail.tsx:114-125`).
- Affected: term and blocker links target the editor (`components/po-detail-costs.tsx:37`, `components/po-draft-requirements.tsx:43-62`, `components/po-blocker-strip.tsx:50`).
- Reuse: focus targets include delivery, the first percentage and adding a term (`po-field-focus.ts:21-22`).
- Reuse: the edit entry accepts a target and clears it after use (`apps/web/src/app/(application)/purchase/po/$slug/edit.tsx:11-33`).
- Exists: the first save replaces the create URL. Later saves keep editing (`apps/web/src/test/purchase/po/components/po-form-page.shell.test.tsx:118-133`).
- Exists: cancel returns to detail for saved drafts and the draft list for new ones (`components/po-form-page.tsx:114-121`).
- Reuse: route and unload protection (`use.po-unsaved-guard.ts:8-21`), draft checks and background refresh handling (`components/po-form-page.tsx:59-87`).
- Exists: buyers can add and remove terms (`components/form/po-payment-terms-editor.tsx:26-41`). The draft includes items, charges, terms and version (`components/form/po-form-payload.ts:68-115`).
- Not found: an independent draft term save in the editor. A panel would still need to surface errors elsewhere in the PO.
- Practice: one object page supports display, edit and create ([SAP Form and Object Page](https://help.sap.com/docs/app-development/developing-business-applications-using-productivity-tools/form-and-object-page), 2026-12-30).
- Practice: a main object can own item persistence ([SAP Fiori Complex Objects – Global Flow](https://www.sap.com/design-system/fiori-design-web/v1-108/foundations/best-practices/global-patterns/object-handling/manage-objects-with-the-global-flow), 2026-12-30).
- Practice: protect unsaved input during navigation ([TanStack Router Navigation Blocking](https://tanstack.com/router/latest/docs/guide/navigation-blocking), 2026-12-30).
- Practice: keep focused controls visible under fixed content ([W3C F110](https://www.w3.org/WAI/WCAG22/Techniques/failures/F110), 2026-12-30).
- Recommendation: keep one PO context. A full editor in a side panel conflicts with line items and multiple groups (`docs/DESIGN.md:574-584`).
- Decision (Q2=A): return to the original section after saving a correction from detail. Keep the first create save in edit mode.
- Decision (Q1=A): switch modes on the same PO page. Keep other editable sections accessible when a shortcut focuses one field.
- Example: delivery and terms can block submission together. A buyer can complete both before saving once (`components/po-draft-requirements.tsx:43-62`).

## Business rules

| ID | Rule | Source | Enforced in | Status |
|---|---|---|---|---|
| BR1 | Use one PO page for display, edit and create. Keep the PO identity and common sections recognizable. Keep history and approval records read-only. | DS-F03, DS-F04, user Q1=A | Web | Confirmed |
| BR2 | Open the requested field directly. Preserve valid edit links and line targets. | Existing focus targets, Q1 | Web | Retain existing behavior |
| BR3 | After a successful explicit save from detail, return to the originating section with current data. Cancel returns there without writing. | User Q2=A for save, existing cancel guard, Q1 for context | Web | Confirmed |
| BR4 | Keep editing after the first create save and subsequent continuous-entry saves. Keep direct edit links in continuous entry. | Draft PO core BR7, shell tests, Q2 | Web | Retain existing behavior |
| BR5 | Warn before discarding unsaved changes. Keep edits on validation failure or a temporary refresh failure. Preserve version conflict handling. | DS-O05, `components/form/po-editor.tsx:130-158` | Web | Existing |
| BR6 | Allow editing only for a draft with the existing category and lookup grants. | `packages/shared/src/rbac/purchase-capabilities.ts:30-44` | Existing guards | Existing |
| BR7 | Keep draft save and approval submission separate. A save during submission must not interrupt the approval result. | `components/form/po-editor.tsx:223-274`, `components/form/po-form-footer.tsx:26` | Editor | Existing |

## Acceptance criteria

| ID | Rule | Given / when / then | Screen | Covered by |
|---|---|---|---|---|
| AC1 | BR1 | Given a draft, when the buyer selects "Ubah Draf", then the same page becomes editable and its history stays read-only. | Detail | QA black box |
| AC2 | BR2 | Given no terms, when the buyer selects "Atur Termin", then "Tambah Termin" receives visible focus. | Detail | QA black box |
| AC3 | BR2 | Given two gaps for delivery and terms, when the buyer selects "Lengkapi Draf", then delivery receives focus and terms remain reachable before saving. | Detail | QA black box |
| AC4 | BR3 | Given a term correction from detail, when saving succeeds, then "Biaya dan Termin" shows the saved breakdown without another search. | Detail | QA black box |
| AC5 | BR3 | Given an unchanged term, when the buyer cancels, then the same section returns without a write. | Detail | QA black box |
| AC6 | BR4 | Given a supplier without items, when the buyer creates a draft and later saves an item, then the same draft stays editable. | Create | QA black box |
| AC7 | BR4 | Given a direct edit link with a valid line target, when the buyer saves, then editing continues on that draft. | Edit | QA black box |
| AC8 | BR5 | Given an unsaved quantity, when the buyer cancels or goes back and declines discard, then the quantity stays. | Edit | QA black box |
| AC9 | BR5 | Given a row without an item, when the buyer saves, then the error and inputs stay visible in edit mode. | Edit | QA black box |
| AC10 | BR5 | Given unsaved input, when a background refresh temporarily fails, then the input remains available. | Edit | QA black box |
| AC11 | BR6 | Given a PO awaiting approval, when the buyer follows an edit link, then the draft editor stays unavailable. | Edit | QA black box |
| AC12 | BR6 | Given read access without draft access, when the buyer opens detail, then the buyer can read the PO without editing it. | Detail | QA black box |
| AC13 | BR7 | Given a complete draft, when the buyer selects "Simpan Draf", then the PO remains a draft without an approval request. | Edit | QA black box |
| AC14 | BR7 | Given a successful save during submission, when approval submission fails, then the buyer sees the failure and can recover the saved draft. | Edit | QA black box |

QA covers AC1–AC14, the abuse cases and BR1–BR7.

## Abuse cases

| ID | Case | Action | Expected result | Rule | Test | Status |
|---|---|---|---|---|---|---|
| AB1 | Stale version | Save after another buyer changed the PO | Show the conflict without overwriting the newer PO | BR5 | QA black box | Proposed |
| AB2 | Repeat save | Double-click while creation is pending | Only one create request leaves the editor | BR4 | QA black box | Proposed |
| AB3 | Uncertain submission | Attempt edits during an unresolved submission | Keep the current recovery path and prevent another command | BR7 | QA black box | Proposed |
| AB4 | Category mismatch | Open an edit link for an inaccessible PO category | No draft fields or unauthorized data appear | BR6 | QA black box | Proposed |

## Coverage

| ID | Category | Status | Evidence |
|---|---|---|---|
| C1 | Problem and outcome | Clear | User request, AC2–AC5 |
| C2 | Actors and scope | Clear | Existing buyer grants, BR6. No new role or scope. |
| C3 | Non-goals | Clear | User scope, frontend only |
| C4 | Rules and examples | Clear | Q1=A and Q2=A. AC1–AC14 cover BR1–BR7. |
| C5 | Lifecycle | Clear | Draft PO core BR7–BR8. No deletion change. |
| C6 | States | Clear | BR6–BR7, existing PO transitions |
| C7 | UX and lists | Clear | Q1=A and Q2=A. No list change. |
| C8 | Failures | Clear | BR5, AB1–AB4 |
| C9 | Integrations | N/A | No integration or job changes |
| C10 | Privacy and compliance | Clear | Existing data and audit rules, Draft PO core BR13. No new data collection or financial rules. |
| C11 | Contract impact | Clear | Existing editor payload, frontend only |
| C12 | Terms | Clear | Draft PO core BR7–BR10 |
| C13 | Completion | Clear | QA black-box cases above on desktop, tablet and phone |

## Clarifications

### Session 2026-12-30

- Who records discovery? → Codex GPT-6 as SA Kujangga in this session. Local only.
- Scope → Frontend navigation only. Existing transactions remain unchanged.
- Q1. Which context should buyers use? → User chose A. One PO page has display, edit and create modes.
- Q2. What happens after saving a correction from detail? → User chose A. Show updated values in the original section immediately.

## Implementation

The user approved the mockup and excluded the three mode tabs. Use contextual actions on one object page.
See the [interaction specification](../draft-po-management/ui.md) and [local verification](../../../plans/2026-12-30-po-draft-editor.md).
The codebase findings describe the baseline before the change.
