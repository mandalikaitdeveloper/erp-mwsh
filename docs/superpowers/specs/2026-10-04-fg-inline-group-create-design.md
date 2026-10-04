# Create forecast groups from FG forms

User request: execute directly; clarification 2026-10-04 18:38 WIB confirms
creating a forecast group from FG Create/Edit, rather than creating another FG.

## Scope and design

Create/Edit expose `Buat Grup` beside the searchable group selection. An inline
panel asks for the group name, with explicit `Buat & pilih grup` and cancel
actions. Inline entry preserves the surrounding FG draft and avoids nested HTML
forms. The shared picker opts into this capability; Builder keeps its current
behavior because it is outside the request.

Reuse `useFormSettingsGroup().create`, its existing notification/invalidation,
and `RequestForecastGroupSchema.omit({ version: true })`. Send a trimmed name
and `members: []`. The existing POST groups endpoint creates empty groups;
no database, shared-contract or backend changes are needed. Cache the returned
canonical group under `settingsQueries.group(id).queryKey`, then select its
returned ID/version with null role/source, reset picker search/page and close
the inline panel. The normal FG Save later attaches the FG atomically using
the established create/update grouping payload.

The panel clearly states that creating a group saves it immediately and that
the FG is attached only on product Save. Cancelling the product form does not
delete the newly created group. This follows existing Settings persistence.

## Safety and edge cases

- Require existing FG write, forecast read and forecast settings permissions.
  No new permission or bypass; permission-gated mounting prevents unauthorized
  use of the group mutation hook.
- PENDING FG cannot create/select a group. Existing eligibility rules remain.
- Validate name through the canonical schema; show Indonesian errors for empty
  and overlong names. API errors stay inline and preserve name/FG drafts.
- While creation is pending, block duplicate creation, picker changes, grouping
  reload and FG Save, including programmatic submission.
- Enter in the name field creates the group without submitting the FG form.
  Cancelling the inline panel makes no request and retains the old assignment.
- If the whole form unmounts during a pending request, ignore late UI selection
  callbacks. The group request follows existing server persistence.
- Preserve Edit's captured current-group version when selecting a new group.
  Existing product/group conflict logic remains intact.

## Acceptance and verification

TDD component integration is warranted by nested form submit, asynchronous
selection/cache, parent Save gating and draft-preservation risks. Cover successful
trimmed payload/autoselection/cache, permission/eligibility, validation, API error,
pending duplicates, Enter, cancel, unmount and Create/Edit integration. Retain
existing grouping/permission/Edit regressions; run full frontend logic/UI,
check/typecheck, build, workflow/parity/security and independent review.
Browser remains excluded by the user's explicit earlier choice; rendered layout,
keyboard/focus and live network proof remain unverified.

## SOP compliance

| Rule | Decision |
| --- | --- |
| F001/F006 | Typed canonical DTOs and callbacks; no any/unknown return contracts |
| F002/F004 | Existing typed useFormSettingsGroup mutation reused |
| F003 | Inline creator separate from picker; files under 400 lines |
| F005/F007 | Canonical schemas only; no mirrors or coerce |
| FS1 | Reuse cross-feature hooks/query factory; no service import |
| FL1–FL3/FN1 | Component-only integration; feature-local leaf filenames |
| Database/backend/RBAC | No changes; existing empty-group contract verified |

Status: ready for direct execution under the user's existing FULL authorization.
