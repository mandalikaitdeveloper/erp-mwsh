# Inventory RM UI cleanup

Date: 2026-10-07
Branch: `feature/inventory-rm-ui`
Base: `main`, `c2f50e0c`
Status: written specification awaiting user review.

## Problem and approved direction

The user approved cleaning up `/inventory/rm`, including its list and
create/edit forms, using Inventory FG as the visual reference. The current
list spreads six actions across its page heading, nests a padded filter panel
inside a padded card header, and allocates more padding around the table.
Create/edit forms use unconditional two- and three-column grids.

Evidence comes from current source inspection of Inventory RM, Inventory FG,
Unit, and Supplier. Browser appearance has not yet been verified.

## Approach

Use the existing FG layout and shadcn primitives. This provides established
interaction patterns and a focused change surface. A cosmetic spacing-only
pass would leave competing actions in the heading. A new dashboard with KPI
cards would add information and design beyond the requested master-data task.

## List layout

- Full-width root: `flex w-full min-w-0 flex-col gap-5`.
- Plain foreground heading, `Raw Materials`, with current descriptive text.
  Remove gradient and forced uppercase. Keep `Tambah RM` as heading action.
- One flat bordered card with compact header, following Inventory FG.
- Toolbar contains search, result count, Filter, Aksi, and icon-only Refresh.
  Search expands on mobile; remaining controls wrap within page width.
- Aksi uses the established FG popover pattern: Print PDF and export, then
  Sync Sheet and Import, then Trash/Lihat Aktif. Preserve existing permission
  wrappers, callbacks, disabled states, export scope, and confirmations.
- Keep Bersihkan Trash visible only in trash mode, with current permission and
  destructive confirmation. Do not trigger destructive actions by opening menus.
- Filter retains category, unit, supplier, applied-filter count, draft/apply
  interaction, URL-backed state, and reset behavior. The toolbar must not add
  separate query state or duplicate requests.
- Selection controls remain conditional on existing selected rows. Allow them
  to wrap on small screens; give clear-selection button an accessible name.
- Table uses current DataTable, table ID, columns, sorting, selection, pagination,
  and supplier tooltip. Reduce surrounding padding to match FG.
- Existing row actions become compact `size-8` icon buttons with accessible
  names and tooltips. Keep separate Edit, Sync, Delete/Restore/Permanent actions
  and existing confirmations; no new row-action menu state is needed.
- Retain cell content and number formatting. Maintain semantic colors and
  row/column borders provided by DataTable.

## Create and edit forms

Both dialogs use the same presentation components and section structure:

1. **Identitas material**: name, barcode, unit, category. Responsive grid starts
   with one column and becomes two columns where space permits.
2. **Supplier**: current supplier picker, native price with currency and live
   IDR hint, MOQ, lead time, preferred supplier, add/remove controls. Keep one
   field-array instance and current conversion/preferred-supplier behavior.
3. **Pengaturan**: Min Stock, Z-Value, Others checkbox and existing explanation.

Use semantic bordered section surfaces, consistent labels, and dialog headings
with an icon and description. Dialog width remains suitable for the supplier
table. Dialog content scrolls vertically within viewport; supplier table has
its own horizontal overflow container. Add supplier table cell borders and
accessible row-specific input names without replacing its editing model.

Use the canonical `<Form methods={form}>` wrapper. Inspect its API before
replacing existing FormProvider/native-form wrappers to avoid nested forms.
Share field/section presentation between create and edit while preserving
their existing initialization, reset, submit, validation, and error handling.
Keep numeric null/default conversion and all existing request field names.
Footer contains Batal and Tambah/Simpan with current pending state.

## Data and architecture boundaries

This is a frontend presentation change. Database models, migrations, API routes,
shared Zod contracts, services, query factories, and business rules need no
change. Existing RequestRMDTO/ResponseRMDTO remain canonical in `@erp/shared`.
The current route and hooks remain the data and URL-state owners. No backend
implementation or Postman artifact is needed.

Presentation extraction stays within
`apps/web/src/features/inventory/rm/components/`: list toolbar, shared form
fields/sections, dialog shells, supplier table, and row action presentation.
Reuse UI primitives; do not alter FG or other master pages. Keep component
files below 400 lines. Do not introduce unchecked casts or unrelated cleanup.

## SOP Compliance

| Rule | Applies? | Design compliance |
| --- | --- | --- |
| F001: no any/forced any/bare Function | Yes | Typed props and existing RM DTOs; no new escape casts. |
| F006: specific exported return types | Yes | Presentation functions return JSX; no unknown DTOs. |
| F002: mutation hook naming | No new hooks | Existing useForm/useAction hooks retained. |
| F003: component size | Yes | Extract toolbar and shared form presentation; each file under 400 lines. |
| F004: explicit mutation generics | No new mutations | Existing data hooks retained. |
| F005: no schema mirrors | Yes | Direct shared schema/DTO imports. |
| F007: no z.coerce | Yes | Existing numeric conversion at input boundary retained. |
| FS1: no cross-feature service imports | Yes | Reuse current selectors/hooks; no new service imports. |
| FL1–FL3: layer direction | Yes | Components consume hooks/contracts, never reverse. |
| FN1: leaf-prefix naming | Yes | RM-specific component names stay in inventory/rm. |
| Visual system | Yes | Poppins, semantic tokens, flat shadcn surfaces, light-only responsive UI. |
| Security | Yes | Preserve authorization/confirmation behavior; no tokens, env changes, HTML injection, or user-driven redirects. |
| Testing policy | Yes | Existing logic/UI tests and gates; browser evidence for presentation, no mandatory new component TDD. |

## Acceptance and verification

- At desktop 1440×900 and mobile 390×844, heading/toolbar/forms fit viewport;
  horizontal scrolling is confined to data tables.
- Header contains one primary create action. Secondary tools remain discoverable
  under labeled Aksi control. Keyboard navigation and visible focus work.
- Search/filter/reset/sort/page state still reaches the same request and URL.
- Existing columns and result count remain available. Selection controls wrap.
- Create/edit dialog shows the same three sections and retains all field values.
  Opening and cancelling forms does not mutate RM records.
- Supplier add/remove/preferred selection changes only local form state until
  submission. Native currency, IDR conversion hint, MOQ, lead time remain visible.
- Existing loading, empty, error, pending, trash, and confirmation states remain
  usable. Do not claim every state was exercised unless recorded evidence proves it.
- Before browser work, prepare a bounded case matrix and script. Ask for browser
  verification under frontend-testing policy; any live database write requires
  explicit fixture and action authorization. Read-only inspection plus cancelled
  form edits is sufficient for visual validation; unrun writes are reported.
- Run web palette architecture test, `bun run check`, `bun run typecheck`,
  existing `test:logic`/`test:ui` suites, and web build after changes stabilize.
- Run frontend security/code reviews and applicable root documentation/security
  gates. Record exact results and browser limits in verification report.
- Update relevant TODO and CHANGELOG. API docs, architecture, README and env
  examples need no change because their contracts/settings remain unchanged.

## Prerequisite and evidence limits

`RTK.md` and `docs/DESIGN.md` were absent at inspected paths. Use current
`styles.css`, frontend-ui-design, and frontend SOP rules as the provisional
visual baseline, as directed by `.claude/CLAUDE.md`. CodeGraph CLI returned
`error: unknown command 'explore'`; current source was inspected directly.
Spec/plan approval and explicit execution-mode choice are required before
production edits under repository workflow.
