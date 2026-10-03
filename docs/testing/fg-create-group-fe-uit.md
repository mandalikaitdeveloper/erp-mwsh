# Finished Goods create and grouping UIT

Environment: FG index, Create/Update dialogs, `/inventory/fg/builder`. Staff permission cases: FG read/write; grouping additionally requires forecast read/settings. Test records must be isolated. Current browser evidence uses real components and mocked hooks, without dev database writes.

| Flow | Expected behavior | Evidence |
| --- | --- | --- |
| Index toolbar | Toolbar inside table Card; primary Tambah FG; dropdown Buat Lengkap; Alat data contains Sheet, Sync and Import | Desktop/mobile browser PASS |
| Create without group | Null/omitted assignment; same FG behavior | Shared/backend tests PASS |
| Group picker | Search/pagination; selected group remains across pages; role/group changes clear stale mirror source | Vitest and browser PASS |
| Permission | Without both grouping permissions, picker hidden and no Settings query | Three actual Create component permission cases and six POST permission cases PASS |
| Eligible status | ACTIVE/FAVOURITE can join; PENDING rejected; disabled choices and explanatory text in UI | Backend PASS; UI implementation reviewed |
| Builder | Forecast before Review; optional skip; Review group/role/source; return preserves assignment | Logic/browser PASS |
| Error states | Query loading/empty/retry; missing group/source mapped to field; stale 409 jumps to Forecast and asks explicit reload | Vitest/backend PASS; conflict UI reviewed |
| Atomic submission | Membership, initial ACUAN and history persist together; later builder error rolls back all writes | Real Postgres backend tests PASS |
| Update | Code stays immutable; create-only grouping rejected by PATCH | Browser/route tests PASS |
| Responsive/accessibility | 1440x1000 and 390x844; no document/dialog overflow; fixed bottom footer; semantic labels, keyboard dropdowns | Browser PASS |
| Browser sanity | No page/console errors in prepared matrix; literal back/import/builder routes | Browser PASS |
| Authenticated live network | Signed-in app request/response, real permission refresh and persistent UI create | Latest-seed isolated live run: four Save 201 + redirect/reload/search PASS; Independent/Mirror persistence and source confirmed by API/DB; duplicate 400; restricted seeded actor redirected to rendered Dashboard and API 403 |

Latest toolbar revision (single combined search/action panel, Trash in action group): additional UIT skipped at explicit user request; code/type/security checks retained. Earlier toolbar browser captures predate this final consolidation.

Sign-off: historical component UI/backend integration and the scoped authenticated live Builder acceptance are verified 2026-10-03. Latest toolbar additional UIT remains skipped; conditional writer UI permutations/extra recipe combinations are covered by automated tests rather than this live matrix. Additional desktop/mobile read-only proof confirms visible duplicate-recipe errors and pairing-only manual-row Review. Frozen-install defect is reproduced/fixed locally with Bun 1.3.14; newly pushed PR #59 CI must pass before merge. [Prepared fixture matrix](../superpowers/reviews/2026-10-03-fg-group-browser-matrix.md) and [fresh Builder continuation](fg-builder-uit.md) are separate evidence.


## Searchable grouping selectors — 2026-10-04

- [x] Existing SelectFilter is reused for group and mirror-source selection.
- [x] Group search input is inside the dropdown, with debounced server search
  and page reset; search is limited to 100 characters. Pagination stays inside
  the dropdown so moving pages preserves the query; closing resets search. Selection remains across pages.
- [x] Mirror-source dropdown searches FG code/name locally.
- [x] Role/group changes retain the original version/source reset rules;
  loading/error/retry, optional no-group selection and ineligible-status rules remain.
- [x] Existing grouping interaction/permission cases plus new search cases:
  focused 19/19 across grouping, toolbar and filter-dialog tests, exit 0.
- [x] Full frontend logic 796/796 (117 files), UI 702/702 (106 files), exit 0.
- [x] Conventions zero issues, architecture/palette 9/9, TypeScript zero errors,
  and build exit 0. Focused whitespace search recheck 13/13, exit 0.
- [x] Independent requirement review then security/code-quality review: PASS.
- [x] Workflow/strict parity zero errors; working-tree security scan six changed
  files/one frontend scope, zero findings/evidence errors; diff whitespace clean.

Overlong-input regression: RED 12 pass/1 fail, then GREEN. Shared selection
primitive clamps optional search limits before local and remote state. No shared
wire contract, backend endpoint, permission, migration or environment changes.

Browser verification skipped by existing explicit user choice. Earlier browser
captures certify the previous controls, not these new dropdowns. Responsive
geometry and live focus behavior remain unverified for this revision.

The shared grouping picker currently appears in Create FG and Create Lengkap.
Edit FG has no grouping picker: its HTTP update route rejects the creation-only
forecast_group field; the service strips it defensively. This UI change does not add a
new reassignment flow to Edit; existing grouping management remains in Settings.
