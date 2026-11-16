# Finished Goods create and grouping UIT

> Item master (2026-11): the screens and controls tested here changed or were removed (pair dialogs, paired stock setting, `FAVOURITE`). This record is history. The current UIT is [item-master-fe-uit.md](item-master-fe-uit.md).

## Create/Edit presentation parity — 2026-10-04

Create and Edit now share product/planning fields, dialog framing and actions.
Create grouping has its own section, matching Edit. Wider screens show code/name
side by side; narrow screens stack fields. Required-field/code hints clarify entry.
The dialog body scrolls separately from its header and footer. Existing grouping
selectors, permissions, validation, defaults and mutation behavior are preserved.
Edit header identifiers display uppercase, for example `#A10M-24H`.

Independent source code/security review PASS, including final shared-dialog review.
Focused grouping/Edit/permission tests: 37/37 PASS. Full quality-gate evidence is
recorded in [the current review](../superpowers/reviews/2026-10-04-fg-form-parity-security-evidence.md).

Browser remains skipped by explicit user choice. Desktop/mobile geometry, focus,
contrast and dropdown placement for this revision remain unverified. The historical
browser results below do not certify this presentation change.

## Inline group creation — 2026-10-04

- [x] Create/Edit offer permission-gated Buat Grup; Builder remains unchanged.
- [x] Trimmed name creates an empty group through the existing Settings hook;
  returned ID/version is cached and selected with null role/source.
- [x] Product draft and Edit baseline version survive creation; normal product
  Save attaches/moves using the existing atomic grouping payload.
- [x] Pending creation blocks duplicate requests, product button/programmatic
  submit and competing grouping reload. Enter does not submit the product.
- [x] Cancel makes no request; errors preserve input/assignment and allow retry.
- [x] PENDING disables creation; status changes during an in-flight request
  prevent automatic assignment. Unmounted forms ignore late selection callbacks.
- [x] Persistence hint explains that the new group exists even if product entry
  is cancelled, and membership is written only with product Save.

TDD: initial RED 11 failures/3 passes from the missing feature; initial GREEN
exposed an incorrect test event for the existing Popover status selector, corrected
to click. Eligibility race RED 2 failures/14 passes; final scoped GREEN 53/53
across four files, including 16 new integration cases.

Browser remains excluded. Rendered geometry/focus/popup and live authenticated
network/persistence are not verified for this revision. Current gate/review
results: full frontend logic802/802, UI739/739, root75/75; check/typecheck,
architecture/palette9/9, build, workflow/strict parity and security scan PASS.
[Independent review and gate evidence](../superpowers/reviews/2026-10-04-fg-inline-group-create-security-evidence.md).

## Earlier verification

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

At the searchable-selector revision above, the shared grouping picker appeared in Create FG and Create Lengkap.
Edit FG had no grouping picker: its HTTP update route rejected the creation-only
forecast_group field; the service stripped it defensively. That UI revision did not add a
new reassignment flow to Edit; existing grouping management remained in Settings.

## Edit grouping — 2026-10-04

Approved follow-up adds Edit FG using the same searchable group/source picker.
Canonical PATCH field `forecast_group_change` is distinct from create-only
`forecast_group`. Evidence below belongs to this revision; prior browser proof
does not verify it. Browser remains skipped by explicit user choice.

- [x] Initialize existing group/role/source; exclude this FG from mirror options.
- [x] Without grouping permissions, hide picker and make no Settings query.
- [x] Ordinary save omits grouping; explicit attach/move/role/source/detach saves.
- [x] Product/grouping writes atomic; stale version409 preserves dialog/draft.
- [x] Explicit grouping reload preserves unrelated unsaved product fields.
- [x] Backend rejects source dependencies, self/cross-group sources and cycles.
- [x] Actual serialized API response parses with shared ResponseFGSchema.
- [x] Record scoped/full gates and independent security/code reviews.
- [ ] Manual desktop/mobile geometry, keyboard and live request/rendering proof
  (skipped by user; remains unverified).

Automated evidence: shared402/402, scoped FG329/329 including26 Edit tests;
final focused Edit26/26 after test typing fixes; full API2448/2448. Frontend
focused43/43, logic802/802 and full UI723/723. Independent spec review precedes
security/code-quality review, both PASS. Root scripts75/75 and typecheck PASS;
workflow/strict parity PASS. Working-tree security scan23files/two scopes,
zero findings/evidence errors. API/frontend typechecks, checks and builds exit 0. Frontend final check has zero
convention issues and architecture/palette 9/9. After two frontend typing guards,
focused Edit 21/21 passes. Cache reversal proof: 1 failed / 3 passed with the
conditional removed, 4/4 after exact source restoration.

Remediation evidence: full API initially2446passed/2failed because new test log
counts included other fixtures; counts now actor-scoped. Frontend deferred reload
tests catch Save during both reload paths; Save/programmatic submit now waits.
Untouched grouping adopts externally moved membership on explicit reload;
modified grouping and ordinary unsaved product drafts remain intact.
