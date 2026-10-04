# FG inline group creation implementation plan

Goal: Create/Edit can create and immediately select forecast groups while keeping
FG drafts and established save/conflict behavior.

Architecture: Reuse canonical Settings group mutation and query factory. A lazy
inline creator lives inside the shared picker; Create/Edit opt in and propagate
creation busy state to product Save. Builder retains its existing picker behavior.

## Execution Context

- Execution mode: FULL EXECUTION — explicit existing user choice retained;
  current request additionally directs immediate implementation.
- Executor/owner: root, inline execution with independent code/security review.
- Branch: feature/fg-toolbar-filters; base eaf0f535.
- Spec: docs/superpowers/specs/2026-10-04-fg-inline-group-create-design.md.
- Database/shared/backend gate: inspected no-change decision. Existing canonical
  create schema accepts members []; service creates group version 1 transactionally.
- Baseline: eaf0f535 FE logic802/UI723, scoped37, check/build/security PASS.
- Browser: excluded by existing explicit user choice.

## Task 1 — behavioral RED evidence

Owner: root. Files:
`apps/web/src/test/inventory/fg/create-forecast-group.test.tsx` and existing
`edit-grouping.test.tsx` / `forecast-group-fields.test.tsx` as integration requires.

REQUIRED skills: frontend-testing, test-driven-development, frontend-type-safety.

Verification: from apps/web, `bun run test:ui src/test/inventory/fg/create-forecast-group.test.tsx --maxWorkers=2`.

- [x] Test real picker/inline creator with mocked Settings mutation and canonical
  returned fixtures. Verify `{name: "New group", members: []}` request, returned
  ID/version selection, null role/source and typed cache entry.
- [x] Verify no group mutation on cancel/invalid name; pending duplicate/FG
  submission blocked; failed request preserves draft; Enter does not submit FG.
- [x] Verify permission/eligibility and late callback after unmount.
- [x] Run RED before production edits; record missing feature failures.

## Task 2 — creator and picker integration

Owner: root. Create
`apps/web/src/features/inventory/fg/components/form/create-forecast-group.tsx`.
Modify `forecast-group-fields.tsx`, `create.tsx`, `edit.tsx`, and
`edit-forecast-group-fields.tsx` in the same directory.

REQUIRED skills: frontend-ui-design, frontend-dev-flow, frontend-query-hooks,
frontend-type-safety, frontend-testing, test-driven-development.

Verification: `bun run test:ui src/test/inventory/fg/create-forecast-group.test.tsx src/test/inventory/fg/forecast-group-fields.test.tsx src/test/inventory/fg/edit-grouping.test.tsx src/test/inventory/fg/fg-form-permissions.test.tsx --maxWorkers=2`.

- [x] Lazy creator uses existing hook; canonical create validation precedes
  `create.mutateAsync({ name, members: [] })`. Inputs are not nested in a form.
- [x] On success cache returned group using canonical query key and call typed
  onCreated callback. Catch API errors inline; retain inputs; ignore unmounted UI.
- [x] Add optional `allowCreate`/creation-busy callbacks to picker. Gate control
  with existing permissions and eligibility. Reset search/page on success and
  select `{id,version,role:null,mirror_source_fg_slug:null}`.
- [x] Opt Create/Edit in; track creation busy separately from reload and block
  both button and submit handler. Disable competing grouping reload while busy.
- [x] Explain immediate group persistence in the panel. Run GREEN and existing
  regressions; update old fixture mocks only when the opted-in creator needs them.

## Task 3 — review, gates and documentation

Owner: root; independent read-only reviewer. Update CHANGELOG.md,
docs/testing/fg-create-group-fe-uit.md, this checklist and a new frontend security
evidence report under docs/superpowers/reviews/.

REQUIRED skills: frontend-code-review, frontend-security-review,
requesting-code-review, verification-before-completion.

Verification: from apps/web `bun run check`, `bun run test:logic --maxWorkers=2`,
`bun run test:ui --maxWorkers=2`, `bun run build`; root workflow, strict parity,
security changed-range scan and `git diff --check`.

- [x] Independent review and remediation/re-review complete: no findings.
- [x] Fresh full frontend gates pass; record counts and browser limitation.
- [x] Update docs/TODO/security evidence; commit locally with active hooks.
- [x] Keep current branch; no push/merge requested.

Task 1/2 evidence: initial RED 11 fail/3 pass; eligibility race RED 2 fail/14 pass;
final focused GREEN 53/53 including 16 new integration tests, exit 0.

Task 3 evidence: logic802/802 (119 files), UI739/739 (108 files), root75/75,
conventions zero issues, architecture/palette9/9, typecheck/build exit0.
Workflow/strict parity/security helpers PASS; eleven changed/new files, one
frontend scope, zero security/evidence errors. Independent code/security review
PASS; browser remains excluded. Status: COMPLETE after local commit succeeds.
