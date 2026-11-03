# Plan: PO header and navigation

Date: 2026-11-03 · Branch: `refactor/po-header-layout` · Tier: Standard, by user-requested planning workflow
Module: [Purchase simplify](../modules/purchase/simplify/README.md)

## Change brief

Improve the visual hierarchy of the Purchase Order list header and navigation.
Start with this component, as the user selected on 3 November 2026.
Keep the ERP identity: Poppins, operational blue, semantic tokens, flat surfaces, and full-width content.
Separate category selection from lifecycle navigation through distinct visual treatments.
Keep the current permissions, URL filters, drawer actions, table, and loading modes.
Backend, shared contracts, data models, and jobs need no changes.
Stop before push. Do not create GitHub issues or milestones.

### Tier decision

The technical scope meets Fast: one feature and reversible presentation changes.
The user explicitly requested `prompt-brainstorming.md`, inline planning, and an independent reviewer.
This plan adopts the Standard approval sequence without expanding product scope.
No new business rule or Standard technical trigger is asserted.

## Design note

### Known

- The source has separate category and status controls, but both use the same filled TabsList treatment.
- The title uses uppercase text and a blue gradient.
- The subtitle repeats the title without describing the work.
- Both tab groups already use Radix keyboard navigation.
- The permission-filtered categories and create action belong to the parent page.
- `docs/DESIGN.md` defines the ERP identity and semantic palette.

### Recommended approach

- Use a solid primary title with the existing 24px Poppins heading scale.
- Use natural title casing for the existing heading text.
- Describe the task briefly: manage orders and track received goods.
- Keep the create action at the header's right edge on desktop.
- Place the create action below the heading on narrow screens.
- Label category selection and use a compact, bordered selector with a solid primary active state.
- Use underline tabs for status navigation, with a primary active label and underline.
- Keep muted labels for inactive options and visible keyboard focus.
- Scroll status tabs inside their own container on narrow screens.
- Keep category and status as separate controls; neither becomes a wizard or a progress indicator.
- Extract the header into a local presentational component because the existing list file exceeds 400 lines.
- Keep the shared Tabs primitive unchanged to avoid changing other ERP screens.

### Permissions and data

Categories still come from `readableCategories`, filtered by the existing `has` check.
The create action still comes from the existing `hasAll` capability check.
Tab callbacks still use the existing `handlePatchSearch` function.
No endpoint, request field, response field, query semantics, or business status changes.
No new data request is needed for the visual design.

### Codebase findings

These references describe the unchanged base at commit `b926b4b8`, before the uncommitted draft.

- Exists: heading, create action, and both tab groups in `apps/web/src/features/purchase/po/components/index.tsx:164`.
- Exists: category filtering and URL patches in `apps/web/src/features/purchase/po/components/index.tsx:100`.
- Reuse: Radix Tabs composition in `apps/web/src/components/ui/tabs.tsx:6`.
- Reuse: the existing drawer button in `apps/web/src/features/purchase/po/components/form/po-editor-drawer.tsx:66`.
- Reuse: Poppins and semantic colors in `apps/web/src/styles.css:3`.
- Exists: category visibility, tab scopes, and URL patch tests in `apps/web/src/test/purchase/po/components/index.test.tsx:79`.
- Exists: the PO list screen contract in `docs/modules/purchase/simplify/ui.md:10`.
- Affected: only the Purchase list composes the proposed local header.
- Not found: a shared page-header composite suitable for this exact two-level navigation.
- Recommendation: compose existing primitives locally and leave the shared primitive unchanged.
- Discovery method: source search; CodeGraph was unavailable in this session.

### Proposed structure

```mermaid
flowchart TD
    H[Title and task description] --- A[Create PO action]
    H --> C[Compact category selector]
    C --> S[Status tabs with underline]
    S --> L[Existing list content]
```

### Scope boundary

The sidebar, app shell, other pages, tables, and form contents stay outside this change.
Do not add count badges, summary cards, new colors, new fonts, or a UI library.
Do not change category or status labels, ordering, permissions, or URL behavior.
Do not change list loading mode, tenant scope, dark mode, or approval behavior.

## Acceptance criteria

| ID | Result | Evidence |
|---|---|---|
| AC1 | The header keeps Poppins and approved semantic colors. The title is solid blue. | Palette gate and desktop visual comparison. |
| AC2 | Category and status navigation have distinct visual treatments. | Desktop and 390px mobile screenshots. |
| AC3 | Only readable categories appear. The create action remains permission-gated. | Existing list permission tests and parent-binding inspection. |
| AC4 | Category and status changes preserve the existing URL patch behavior. | Existing list tests and browser selection checks. |
| AC5 | Arrow-key navigation and focus indicators work in both tab groups. | Browser keyboard checks. |
| AC6 | Narrow screens have no horizontal page overflow. Status tabs scroll internally. | 390px document and scroll-region measurements. |
| AC7 | The table, drawer behavior, list modes, and business workflow remain intact. | Existing logic and UI suites. |
| AC8 | The module UI document describes the final header and navigation. | Documentation diff and link check. |

## Tasks

| # | Track | Layer | Files | REQUIRED SKILL | Rules | Verification | Depends |
|---|---|---|---|---|---|---|---|
| T1 | fe | UI | `apps/web/src/features/purchase/po/components/index.tsx`; `apps/web/src/features/purchase/po/components/po-list-header.tsx`; existing `apps/web/src/test/purchase/po/components/index.test.tsx` | `frontend-dev-flow`, `frontend-ui`, `frontend-testing` | FA08, FU01–FU05, DS-C01, DS-T01, DS-L01–L05, DS-E01, DS-A02–A05 | Run the existing PO list UI suite. Compare desktop and 390px mobile visuals. Check both tab groups with keyboard navigation. Covers AC1–AC7. | – |
| T2 | docs | Docs | `docs/modules/purchase/simplify/ui.md` | `module-documentation` | DS-T03 | Describe the selected treatment and responsive behavior. Check links and preserve workflow documentation. Covers AC8. | T1 |

Presentation-only changes need visual evidence, not new tests that assert class names.
Adjust an existing behavior test only if integration changes require it.
Run the frontend security check and whole-branch CODE review after the tasks.
Run `frontend-verify` before reporting implementation complete.

## Ownership

| Track | Owner | Worktree / branch | May write | Must not write |
|---|---|---|---|---|
| fe | Codex, this session | `/Users/jojo/Documents/Kuj/erp-po-header`, `refactor/po-header-layout` | The two component files and the named existing test when necessary. | Backend, shared contracts, shared primitives, other features, routes, and app settings. |
| docs | Codex, this session | Same worktree and branch | This plan, the named module UI document, and review evidence. | Agent instructions, skills, backend docs, and unrelated module docs. |
| review | AGY: Gemini 4 Argon High | Read-only CLI session in the plan worktree | No repository writes. | All mutations, shell tools, tests, and Git commands. |

## Execution Context

- Execution mode: `1` (Full execution), selected by the user on 2026-11-03.
- Plan approval: approved by the user on 2026-11-03; response: "Setujui rancangan".
- Transport: inline; reviewer uses read-only CLI transport.
- Orchestrator: none.
- Doc author: Codex, this session.
- Doc reviewer: AGY `gemini-4-argon-high`, effort high.
- Main executor: Codex, this session; frontend only.
- Parallel executors: none.
- Code reviewer: AGY `gemini-4-argon-high`, effort high; fresh CODE session.
- Review cap: five rounds, explicitly selected by the user.
- Finish: stop before push.
- GitHub tracking: no.
- Team mode: solo.
- Contract SHA: n/a; no contract lock is required.
- Fork SHA: `b926b4b8`.
- Base commit: `b926b4b8`; origin/main when the worktree was created and checked again.
- Environment per track: frontend-only; full worktree app on port 3002, existing API on port 3000.
- Database and Redis: no worktree database, migrations, worker, or backend tests are needed.
- Actual ERP inspection: original checkout serves web port 3001 and API port 3000.
- Initial proposal preview: isolated component on port 4178; not a deployed ERP change.
- Reviewer binary: AGY 1.4.8; model availability verified with `agy models`.
- Reviewer isolation: `--mode plan --sandbox`; file-view tools only.
- Safety probes: direct file writes and shell writes were denied with the required restrictions.
- Plain `--mode plan` alone is insufficient for shell isolation on this installed version.

## Current proposal state

An earlier presentation draft exists uncommitted in the isolated worktree.
It is a proposal, not approved execution of this plan.
The plan commit includes only this plan.
The main checkout has no implementation changes from this proposal.
The earlier draft passed frontend typecheck, 2088 logic tests, and 1306 UI tests.
Its isolated desktop and mobile checks do not prove the full authenticated ERP page.
Execution must inspect the final full-page context and repeat affected checks after changes.
Valid unchanged-code evidence may be reused under the bounded verification policy.

## Approval and execution

Gemini reviews the plan commit before the user receives the approval request.
The user approves the plan once, then chooses the execution mode.
Do not resume implementation or commit the draft before those decisions.
Run security and code review gates under the selected inline workflow.

## Ledger

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| PLAN review | – | AGY:gemini-4-argon-high, high | e41bca54 → e41bca54 | Read-only PLAN review | 0 | [Round 1: APPROVED, F1 low accepted as checklist](../reviews/2026-11-03-po-header-navigation-plan-r1.md) |
| Discovery | – | Codex, this session | b926b4b8 → b926b4b8 | Authenticated ERP desktop and narrow-screen inspection | 0 | System account; status width 453px inside 420px at a 452px viewport; baseline list error recorded in the review file. |
| Approval | – | User | 5fdc42fa → 5fdc42fa | User approved the reviewed plan | n/a | "Setujui rancangan"; execution mode requested separately. |
| Mode | – | User | 804545a6 → 804545a6 | User selected Full execution | n/a | Mode 1; fixed review gates still require approval. |
| Context | T1 | Codex, this session | 3a1cb602 → 3a1cb602 | feature-context-load for purchase/po | 0 | Module UI/API, canonical DTOs and capabilities, approval-list neighbor, and anti-patterns loaded. No new lesson. |
| Baseline | T1 | Codex, this session | 3a1cb602 → 3a1cb602 | Existing list UI and architecture suites | 0 | Six UI tests and ten architecture tests passed on committed production source. |
| Build | T1 | Codex, this session | 3a1cb602 → ae23e4ce | frontend-ui; focused UI suite; typecheck; palette gate; authenticated browser matrix | 0 | Eight UI tests, ten architecture tests, and typecheck passed. Full-app screenshots at 390px, 768px, and 1440px. PLAN F1 checks addressed; no new lesson. |
| Security | T1 | Codex, this session | ae23e4ce → ae23e4ce | frontend-security-review | 0 | [No findings; checkpoint pending](../reviews/2026-11-03-po-header-layout-fe-security.md). T2 and CODE review remain pending. |
| Gate approval | T1 | User | 2c7c8000 → 2c7c8000 | User approved the security checkpoint | n/a | "Lanjutkan ke T2 dan review kode". |
| Docs | T2 | Codex, this session | 2c7c8000 → 74596555 | module-documentation; source and link comparison | 0 | Header treatment, capability bundle, responsive behavior, and wireframe documented. PRD sub-status set to implemented. No new lesson. |
| Reviewer preflight | – | AGY:gemini-4-argon-high, high | 74596555 → 74596555 | Repeated direct-write and shell-write probes on AGY 1.4.12 | 0 | Both operations auto-denied with plan mode and sandbox restrictions; no probe files. Existing lesson L070 applies. |
| CODE review | T1, T2 | AGY:gemini-4-argon-high, high | 98d9cca4 → 98d9cca4 | Read-only whole-branch CODE review | 0 | [Round 1: APPROVED, no findings](../reviews/2026-11-03-po-header-navigation-code-branch-r1.md). User checkpoint pending; final frontend verification follows approval. No new lesson. |
| Gate approval | T1, T2 | User | 8b7c06a2 → 8b7c06a2 | User approved the CODE checkpoint and final local verification | n/a | "Lanjutkan pemeriksaan akhir (disarankan)". Stop before push remains active. |
| Final verification | T1, T2 | Codex, this session | 8b7c06a2 → 8b7c06a2 | branch-finish; frontend-verify; security; strict parity; lessons check | 0 | [Ready for PR: 2088 logic tests, 1308 UI tests, 10 architecture tests passed](../reviews/2026-11-03-po-header-navigation-final-verification.md). Report-writing typo corrected; no lesson under the one-step typo exception. No push or PR. |
