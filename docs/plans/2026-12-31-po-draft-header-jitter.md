# Plan: Stabilize the PO detail header

Date: 2026-12-31 · Branch: `bugfix/po-draft-stepper` · Tier: Bug · Job: bugfix
Modules: [Purchase](../modules/purchase/README.md)

## Brief

- Goal: Stop the PO detail header from switching repeatedly during scrolling.
- Expected result: The header stays stable near the compact transition. The user supplied the expected behavior.
- Non-goals: Change PO data, permissions, or the visual design.

## Design

- The supplied recording shows the expanded and compact states alternating on consecutive frames.
- Trigger: scroll near the compact threshold on a draft PO with a tall summary.
- On `origin/staging` at `7d702bcf11`, `po-detail-navigation.tsx:91-95` uses scroll position to change state.
- The state hides the summary at line 175. The height change can make scroll anchoring change the scroll position.
- A local Chrome probe at 120 px returned to 0 and expanded the header. Disabling scroll anchoring kept 120 px and the compact header.
- Limit any anchoring change to the PO detail scroll content. Check hash links, pinning, manual controls, and edit focus.
- The user chose `origin/staging` at `7d702bcf11` as the branch base.

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Verification | Depends |
|---|---|---|---|---|---|---|---|
| T1 | fe | FE | interaction | `apps/web/src/features/purchase/po/components/po-detail-navigation.tsx` and the narrowest PO detail container; relevant tests | `frontend-dev-flow`, `frontend-testing` | Reproduce first; verify stable scroll around the threshold in Chrome. Check manual toggle, pinning, hash navigation, and edit focus. Run affected UI tests and web typecheck. | – |

## Execution Context

- Plan approved: user, 2026-12-31 (Plan stop, flow §5)
- Execution mode: 1 (after the Plan stop; flow §5)
- Transport: inline.
- Main executor: Codex (this session)
- Code reviewer: claude:sonnet, effort high, cap USD 5
- Review cap: 5
- Finish: stop before push
- Team mode: team
- Positions: SA=Kujangga; ARC=Kujangga; BE=n/a; FE=Kujangga; QA=Kujangga

## Ledger

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| task | T1 | Codex | 082b2e61d2 → fd728d557a | `bun run --cwd apps/web test:ui src/test/purchase/po/components/po-detail-navigation.test.tsx src/test/purchase/po/components/po-detail.test.tsx` | 0 | 117 baseline tests pass. Chrome fixture: 120 px remains stable; manual toggle, pin, and section link respond. |
| review fix | T1 | Codex | 082b2e61d2 → fd728d557a | `bun run --cwd apps/web test:ui src/test/purchase/po/components/po-detail-navigation.test.tsx src/test/purchase/po/components/po-detail.test.tsx`; `bun run --cwd apps/web typecheck` | 0 | 119 tests pass; short-page test failed first. L702. |

## Record

Security: security-quality: PASS (12 changed files, 1 security scope(s)); no findings.

QA report: n/a — Bug tier; no report requested.

Lessons: L702.

Bug: The PO detail header alternates between expanded and compact while scrolling.
Root cause: Scroll anchoring and header height changes can feed back into the compact threshold. A short page can also lose its scroll range.
Fix: Disable anchoring within the PO detail and keep the summary expanded when the scroll range is too short.
Test: Short-page regression failed first and passed after the fix. Both focused PO UI test files passed (119 tests).
Verification: Web typecheck passed. Chrome fixture confirmed the anchoring behavior. Full gate was stopped at the user request.
Review: See `docs/reviews/2026-12-31-po-draft-header-jitter-code-branch-r3.md`.
Related risks: Dynamic content can shift the reading position. The edit page shares the short-page guard. Its anchoring behavior is outside the reported scope.
