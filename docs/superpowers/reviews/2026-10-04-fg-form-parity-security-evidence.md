# FG Create/Edit form parity review

Scope: apps/web/src/features/inventory/fg/components/fg-form-dialog.tsx and apps/web/src/features/inventory/fg/components/form/

Skill: frontend-ui-design, frontend-dev-flow, frontend-type-safety, component-refactoring, frontend-testing, frontend-code-review, frontend-security-review, requesting-code-review, verification-before-completion.

Findings: Independent read-only code/security review found no blocking issues.

Remediation: Product and planning fields, dialog framing and footer use shared
presentation components. Create grouping moves into a separate section to match
Edit. The dialog contains an independently scrolling body with nonshrinking header
and footer. Code/required-field hints and responsive identity rows clarify entry.
Accessible DialogDescription replaces unassociated description paragraphs.

Re-review: Final shared dialog consolidation reviewed independently; PASS.
Existing permission gates, canonical form validation/defaults, numeric conversion,
master picker search, immutable Edit code, mutation payloads, conflict handling
and draft behavior remain intact. No backend/shared contract, credential, storage,
redirect, authentication, environment or database changes.

Status: PASS

Browser evidence: Skipped by the user's existing explicit choice. Source review
checks semantic tokens, responsive classes, accessible labels and flex containment.
This does not verify rendered desktop/mobile scrolling, focus, contrast or popup
placement. Historical browser proof belongs to earlier revisions.

TODO / delivery checklist:

- [x] Share product/planning fields and dialog/footer between Create and Edit.
- [x] Place Create grouping in a separate optional section with existing gates.
- [x] Retain schema, permissions, immutable Edit code and request behavior.
- [x] Complete independent frontend code/security review and final re-review.
- [x] Record final frontend quality gates below.
- [ ] Manual visual/browser checks remain excluded by user choice.

Verification: Focused Edit/grouping/permission UI tests 37/37; full frontend logic
802/802 across 119 files and UI 723/723 across 107 files, exit 0. Frontend conventions
zero errors/warnings, architecture/palette 9/9 and TypeScript zero errors. Final
build including uppercase Edit identifiers exits 0. Workflow and strict parity
checks report zero errors; whitespace check clean. Working-tree security helpers
scan all eight changed/new files, one frontend scope, zero findings/evidence errors.
