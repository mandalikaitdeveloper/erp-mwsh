# CODE review r1 — item issuance mode, track fe

Reviewed SHA: 0ef3e59ab (diff 224d234e6..0ef3e59ab, 38 files) · Reviewer: codex:gpt-6-luna, effort medium, 8 parallel slices of at most 5 files (Orca workers, detached review worktree) · Builder: claude:sonnet

Verdict: APPROVED (every slice APPROVED; 0 findings)

## Slice s1-auth-move

  - apps/web/src/features/auth/rm-issuance-mode.ts
  - apps/web/src/features/auth/use.rm-issuance-disabled.ts
  - apps/web/src/features/auth/components/rm-issuance-disabled.tsx
  - apps/web/src/features/inventory/issuance/rm/use.issuance.ts
  - apps/web/src/test/auth/rm-issuance-mode.test.ts


Verdict: APPROVED
Summary: [Certain] Reviewed the auth move slice and found no open high or medium findings. The RM Inventory behavior and session guard remain consistent with the reviewed requirements.
Findings:
- None
Coverage: rm-issuance-mode.ts, use.rm-issuance-disabled.ts, rm-issuance-disabled.tsx, RM use.issuance.ts, rm-issuance-mode.test.ts; BR1-BR6, AC1-AC17, T13-T17/T22, N4-N8.
Limitations: Tests and gates were not run; API-side behavior not verified.

## Slice s2-inventory-callers

  - apps/web/src/features/inventory/issuance/rm/components/form/bulk-save-dialog.tsx
  - apps/web/src/features/inventory/issuance/rm/components/form/lock-dialog.tsx
  - apps/web/src/features/inventory/issuance/rm/components/index.tsx
  - apps/web/src/features/inventory/issuance/rm/components/rekap.tsx
  - apps/web/src/features/inventory/issuance/rm/import/components/index.tsx


Verdict: APPROVED
Summary: [Certain] SHA cocok; slice hanya memindahkan impor komponen/helper sambil menerapkan flag disabled dengan judul RM. Tidak ada temuan high atau medium.
Findings:
- None
Coverage: AGENTS.md; module README, ui.md, api.md, flow.md; lima file slice dan diff 224d234e6..0ef3e59ab; aturan frontend, DESIGN, testing-policy, checklists.
Limitations: tidak menjalankan tests atau gates.

## Slice s3-inventory-import-sidebar

  - apps/web/src/features/inventory/issuance/rm/import/components/progress-panel.tsx
  - apps/web/src/features/inventory/issuance/rm/import/use.import.ts
  - apps/web/src/test/inventory/issuance/rm/components/rm-issuance-disabled.test.tsx
  - apps/web/src/components/layout/sidebar.config.ts
  - apps/web/src/test/layout/sidebar.permissions.test.ts


Verdict: APPROVED
Summary: Slice s3-inventory-import-sidebar sesuai perilaku dan kontrol akses yang ditentukan; tidak ditemukan temuan high atau medium.
Findings:
- None
Coverage: lima file slice, diff, module docs, plan, design, rules, policy, FE/security/auth checklists, security evidence.
Limitations: tidak menjalankan tes atau gate.

## Slice s4-item-hooks

  - apps/web/src/features/item/issuance/use.issuance.ts
  - apps/web/src/test/item/issuance/use.issuance.test.tsx
  - apps/web/src/features/item/issuance/import/use.import.ts
  - apps/web/src/test/item/issuance/import/use.import.test.tsx


Verdict: APPROVED
Summary: [Certain] Reviewed the four assigned hook and test files against the requested docs and rules. No actionable high or medium findings were identified.
Findings:
- None
Coverage: use.issuance.ts and its test; import/use.import.ts and its test; module issuance-mode README, ui, api, flow; frontend rules, design, testing policy, security evidence.
Limitations: Tests and gates were not run; output was truncated during broad document reads.

## Slice s5-item-pages

  - apps/web/src/features/item/issuance/components/issuance-list-page.tsx
  - apps/web/src/features/item/issuance/components/issuance-rekap-page.tsx
  - apps/web/src/features/item/issuance/import/components/issuance-import-page.tsx
  - apps/web/src/features/item/issuance/import/components/import-progress-section.tsx
  - apps/web/src/test/item/issuance/ui/issuance-rm-disabled.test.tsx


Verdict: APPROVED
Summary: [Certain] The five files in slice s5-item-pages preserve RM Issuance behavior and implement the documented disabled-mode page and import progress behavior. No high or medium findings.
Findings:
- None
Coverage: five slice files and diffs against BR1-BR6, AC1-AC17, ui.md, api.md, flow.md, T13-T17, T22, N4-N8, rules, DESIGN.md, testing policy, checklists, security evidence.
Limitations: source review only.

## Slice s6-item-ui-tests

  - apps/web/src/test/item/issuance/ui/import.test.tsx
  - apps/web/src/test/item/issuance/ui/issuance-fixtures.tsx
  - apps/web/src/test/item/issuance/ui/issuance-qa-fixes.test.tsx
  - apps/web/src/test/item/ui/sidebar.item-menu.test.tsx
  - apps/web/src/test/item/ui/item-list.fg.test.tsx


Verdict: APPROVED
Summary: SHA 0ef3e59ab matches. Reviewed the five assigned test files and their diffs; no findings.
Findings:
- None
Coverage: import.test.tsx, issuance-fixtures.tsx, issuance-qa-fixes.test.tsx, sidebar.item-menu.test.tsx, item-list.fg.test.tsx; RM flag setup and sidebar/FG menu cases against BR4, BR5, AC11.
Limitations: no tests run; output truncation on long docs.

## Slice s7-item-rm-others

  - apps/web/src/features/item/components/item-list-screen.tsx
  - apps/web/src/features/item/rm/components/rm-item-form-sheet.tsx
  - apps/web/src/test/item/ui/item-list.rm.test.tsx
  - apps/web/src/test/item/ui/rm-item-form.test.tsx
  - apps/web/src/test/item/rm/rm-item-form-sheet.test.tsx


Verdict: APPROVED
Summary: No high or medium findings. The Others visibility and preservation logic match BR5 and N8, and RM/FG list behavior is covered.
Findings:
- None
Coverage: five assigned files and diff, module docs, plan T13-T17/T22 N4-N8, AGENTS.md, frontend rules, DESIGN.md, testing policy.
Limitations: no tests run; other slices not reviewed.

## Slice s8-role-editor

  - apps/web/src/features/rbac/role/permission-selection.ts
  - apps/web/src/test/rbac/permission-selection.test.ts
  - apps/web/src/test/rbac/permissions-dialog.test.tsx
  - apps/web/src/test/rbac/use.permission-editor.test.tsx


Verdict: APPROVED
Summary: [Certain] The slice implements Item RM Issuance pinning consistently with Inventory. No high or medium findings.
Findings:
- None
Coverage: permission-selection.ts and three RBAC test files; README BR1-BR6, AC1-AC17, ui.md, api.md, flow.md; T13-T17, T22, N4-N8; rules and checklists.
Limitations: only this slice reviewed; no tests run.

Candidate lessons: none (no finding).
