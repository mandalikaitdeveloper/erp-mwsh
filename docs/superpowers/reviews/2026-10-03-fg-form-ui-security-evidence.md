# FG form UI review

Scope: apps/web/src/features/inventory/fg/components/ and apps/web/src/features/inventory/fg/builder/components/ and apps/web/src/app/(application)/route.tsx

Skill: frontend-security-review, frontend-code-review, frontend-ui-design.

Findings: No blocking security findings in the presentation changes.

Remediation: Create/update dialogs share responsive, bordered sections and consistent save controls. The builder uses full-width layout, semantic step indicators, a fixed bottom footer with reserved content space, and a fixed internal back link to /inventory/fg. The shell supplies a CSS sidebar-width variable so the footer aligns with both expanded and collapsed desktop navigation. Builder options sit alongside planning parameters.

Re-review: Permission checks, authentication bootstrap, API transport, validation and mutation logic remain in place. The new back link targets a literal internal path. No untrusted HTML, credentials in storage, public secrets, or user-controlled redirect is introduced. Styling uses semantic tokens, Poppins and existing shadcn primitives. No theme controls are added.

Status: PASS

Browser evidence: The actual React forms were rendered in an isolated Vite/Chrome harness using fixture hooks and a staff permission fixture. Create/update and all four builder steps were inspected at 1440x1000 and 390x844. Checks cover dialog scrolling, immutable edit code, required-field validity, keyboard focus, no horizontal overflow or clipped action buttons, footer bottom geometry and the back-link target. This is component visual verification; it does not certify live authenticated E2E or database persistence.

Verification: Web check/typecheck and build pass; scoped builder plus palette tests pass (31 tests), and the existing UI suite passes (675 tests). Additional browser geometry checks pass for expanded sidebar (256px), collapsed sidebar (64px), and mobile (zero sidebar offset). Working-tree security scan reports zero findings and zero evidence errors.
