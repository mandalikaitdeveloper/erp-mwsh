# Item names in QC Incoming

- Status: implemented
- Plans: [2026-12-21-qc-incoming-item](../../../plans/2026-12-21-qc-incoming-item.md)
- Owner modules: `apps/api/src/modules/application/qc/incoming/`, `packages/shared/src/qc/incoming/`, `apps/web/src/features/qc/incoming/`
- Base path: `/api/app/qc/incoming`

## Purpose

Help QC readers compare Incoming items without leaving the list.

## Problem and impact

QC staff currently open each Incoming to identify its items. This adds a navigation step for every arrival they compare.
Readers should see up to three names immediately and reach all names without leaving the list.
Success means zero clicks for up to three items and one click for any longer list.

## Scope

Show names after Supplier on the existing paged list. Keep every status, filter, number search, quantity, balance and detail link.
Exclude item search, barcodes, per-item quantities, lot details and changes to other screens.

## Codebase findings

Findings refer to the baseline at `ed062d6ff`. Paths below use API for `apps/api/src/modules/application/qc/incoming/` and web for `apps/web/src/features/qc/incoming/`.

- Exists: arrivals record the shipment subset (API `internal/incoming-arrival.shared.ts:326`). Prisma links each Incoming item to its PO item (`apps/api/prisma/schema.prisma:3358`).
- Exists: the route checks read access (API `incoming.route.ts:67`). The service filters by purchase category and paginates before mapping (API `incoming.service.ts:159–190`).
- Exists: the list reads items for balances (API `internal/incoming-read.shared.ts:42–59`). The detail orders by creation time and ID (line 64).
- Reuse: the detail names each row with the item of its PO line (`qcItemFields`, API `internal/qc.shared.ts`). The staging back-merge replaced the RM snapshot fallback (BR3 of the [back-merge plan](../../../plans/2026-12-22-back-merge-qc-incoming-special-test.md)).
- Reuse: the shared list schema (`packages/shared/src/qc/incoming/incoming.schema.ts:608`) and its parser (web `incoming.service.ts:30`) own the list response.
- Reuse: the existing paged table (web `components/incoming-list-table.tsx:15`) and scrollable QC popover (web `components/incoming-sampling-plan.tsx:44–68`).
- Affected: list and detail share `mapIncomingSummary` (API `incoming.service.ts:190`, `internal/incoming-read.shared.ts:248`). Keep detail responses unchanged.
- Affected: the list loader (`apps/web/src/app/(application)/qc/incoming/index.tsx:14`) and list page (web `components/index.tsx:24`) share the query.
- Affected: PO coverage (web `components/po-qc-coverage.tsx:17`) and Goods Issue (`apps/web/src/features/qc/issue/components/issue-dialog.tsx:112`) also read the list.
- Affected: API `incoming.service.ts:159`, web `incoming.service.ts:27–30` and web `components/incoming-list-table.tsx:10` currently use the detail type for list rows.
- Practice: [ADR 0026 section 3](../../../architecture/0026-paged-list-take-500.md) requires list-only fields and one array parameter for coverage IDs (L132). See `apps/api/src/modules/application/purchase/internal/purchase.coverage.shared.ts:268–270` for one array parameter.
- Not found: item names in the current list response, a separate preview component or a queue for this read. Development data: not read.
- Practice: select only needed relation fields ([Prisma 7, Select fields](https://www.prisma.io/docs/orm/v7/prisma-client/queries/select-fields)).
- Practice: limit response properties to authorized data ([OWASP API3, Broken Object Property Level Authorization](https://owasp.org/API-Security/editions/2023/en/0xa3-broken-object-property-level-authorization/)).
- Practice: Escape closes the popover and restores trigger focus ([Radix Popover, Keyboard interactions](https://www.radix-ui.com/primitives/docs/components/popover#keyboard-interactions)).
- Recommendation: add names to the paged result. Avoid detail requests per row. Keep full items absent as tested in `apps/api/src/test/qc/incoming/incoming.service.test.ts:221`.

## SOP decisions

| Rule | Decision | Reason |
|---|---|---|
| S05 | Keep the existing category predicate on the list and its total. | Names belong to authorized rows only. |
| D04, D09 | Use a tagged, batched PO item name read with one array parameter. | Avoid per-row queries and composite parameter growth. |
| FT08 | Key names by Incoming item slug. | Equal names can represent different items. |
| D10, FD04 | Retain server paging, the existing window, query and URL state. Check take 500 per ADR 0026 and L132. | The preview changes no list controls. |
| D11 | Keep current retention and deletion policies. | No new persistent data. |
| H06 | Accept the additive list field as optional during rollout. | Old and new clients can read both versions. |
| FU01, FU05 | Reuse the QC popover and an accessible button. | Readers can dismiss the list without navigating. |

## Actors and permissions

| Actor | Can | Permission key | Scope | Status |
|---|---|---|---|---|
| QC Incoming reader | Read names | `qc:incoming:read` | Existing readable purchase categories only | Existing |

Permission registry: `packages/shared/src/rbac/permissions.ts:189`. The same scope applies to the preview and popover.

## Business rules

| ID | Rule | Source | Enforced in | Status |
|---|---|---|---|---|
| BR1 | Show each Incoming item once in detail order with its detail name, regardless of lot count. | User scope and detail mapping above | API | implemented |
| BR2 | Show up to three names after Supplier by default. Show a dash for zero items. | User request and existing missing-value convention | List | implemented |
| BR3 | Only above three items, show `+N lainnya` where N equals the item count minus three. | User request | List | implemented |
| BR4 | Open all names in a scrollable popover without moving rows or navigating. Preserve list state on dismissal. | User choice and Radix Popover | List | implemented |
| BR5 | Return names only for readable rows. Keep full item records out of the list. | Existing access and response tests | API | implemented |
| BR6 | Preserve number search, filters, pagination and detail navigation. | User exclusion and existing list behavior | API and list | implemented |

## Acceptance criteria

All cases use `/qc/incoming` or its existing list API. Test names describe intended checks.

| ID | Rule | Given / when / then | Screen | Covered by |
|---|---|---|---|---|
| AC1 | BR1 | Given PO items A, B and C, when only B arrives in two lots, then the row shows B once. | `/qc/incoming` | Service |
| AC2 | BR1 | Given a renamed item, when the detail shows its new name, then the list shows that same name. | `/qc/incoming` | Service |
| AC3 | BR2 | Given three items and default columns, when the list loads, then all three names appear after Supplier without a click. | `/qc/incoming` | UI |
| AC4 | BR2 | Given an empty item list, when the row renders, then it shows a dash without a trigger. | `/qc/incoming` | UI |
| AC5 | BR3 | Given three items, when the row renders, then it has no popover trigger. | `/qc/incoming` | UI |
| AC6 | BR3 | Given eight items, when the row renders, then it shows the first three names and `+5 lainnya`. | `/qc/incoming` | UI |
| AC7 | BR4 | Given eight items, when the reader clicks `+5 lainnya`, then the popover shows all eight in order without resizing the row. | `/qc/incoming` | UI and QA |
| AC8 | BR4 | Given a long list, when the reader scrolls the popover, then the last name remains reachable. | `/qc/incoming` | QA |
| AC9 | BR4 | Given a filtered second page, when the reader presses Escape, then focus returns to the trigger on that page. | `/qc/incoming` | UI and QA |
| AC10 | BR5 | Given a local-only reader, when the list loads, then no import Incoming or its names appear. | – | Service |
| AC11 | BR5 | Given a readable Incoming, when the list loads, then it includes names and omits full item and lot records. | – | Contract and API |
| AC12 | BR6 | Given an item name unrelated to any number, when the reader searches for that name, then it yields no match. | – | Service |
| AC13 | BR6 | Given a matching PO prefix and status, when the reader clicks the resulting Incoming number, then its detail opens. | `/qc/incoming` | QA |

QA scope: black box AC1–AC13, white box BR1–BR6.

## Abuse cases

AB4 is the reserved scope case. AB3 concerns stock writes and does not apply.

| ID | Case | Attempt | Expected result | Rule | Test | Status |
|---|---|---|---|---|---|---|
| AB1 | No token | Request the list anonymously | 401 | BR5 | Route | implemented |
| AB2 | Missing permission | Request the list without the read key as a non-system user | 403 | BR5 | Route | implemented |
| AB4 | Cross-scope read | Filter by an import PO as a local-only reader | No row or names from that PO | BR5 | Service | implemented |

## Coverage

| # | Category | Status | Source |
|---|---|---|---|
| C1 | Problem and outcome | Clear | User complaint and success signal above |
| C2 | Actors, permissions, scope | Clear | API `incoming.route.ts:67` and `incoming.service.ts:159–164` |
| C3 | Scope and non-goals | Clear | User excluded search |
| C4 | Rules and examples | Clear | BR1–BR6 and AC1–AC13 |
| C5 | Data lifecycle | N/A | Existing read only, no stored changes |
| C6 | Transitions | N/A | No QC action or status change |
| C7 | UX and list mode | Clear | BR2–BR4. Keep paging, loading, retry and empty states in web `components/index.tsx:50–66`. |
| C8 | Edge and abuse cases | Clear | AC1, AC4, AC8 and AB1, AB2, AB4 |
| C9 | Integrations and jobs | N/A | Synchronous list read only |
| C10 | Limits and privacy | Clear | BR5. Existing page size applies. No per-row request, new personal fields, stock changes or exports. |
| C11 | Impact and contract | Clear | Shared list readers in findings |
| C12 | Terminology | Clear | User wording and `docs/product-context.md:179` |
| C13 | Completion signal | Clear | AC1–AC13 and QA scope |

## Clarifications

### Session 2026-12-21

- Should search include names? → No. Keep number search unchanged (user).
- How should readers see more than three items? → Use a popover (user).
- Which items appear first? → Use detail order, including its ID tie-break (BR1).
- Where does Item appear? → After Supplier by default. Existing custom orders append new columns (shared table behavior).

## Ready

Ready: 2026-12-21, user.

SA hand-off to ARC (Kujangga), 2026-12-21. Self-review passed for BR1–BR6, AC1–AC13, abuse cases, screen flow, elements and permissions. No open questions.

ARC self-review passed on 2026-12-21. Part B covered the read scope, compatibility, data sources, consumers, keys and query bounds.

## Open questions

None.
