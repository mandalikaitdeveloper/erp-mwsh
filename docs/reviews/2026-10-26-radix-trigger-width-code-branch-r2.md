# CODE review r2 — Radix popover trigger width (L047)

Reviewer: Codex CLI `gpt-6-luna`, effort medium, `codex exec -s read-only`. Builder: Claude Code (claude-opus-5-5). Reviewed commit: `15a0f831` (unchanged since r1). Earlier round: `2026-10-26-radix-trigger-width-code-branch-r1.md`.

## Reviewer reply

Verdict: APPROVED  
Summary: [Certain] Fix addresses root cause and matches shared select pattern. F1 disposition is correct; no findings remain.

Findings: None.

Coverage: Read required instructions, bug report, full diff, named files, rules, DESIGN.md, writing standard, security evidence, and r1 disposition. Checked 6i shapes, roots, exclusions, test behavior, and documentation references.

Limitations: Did not run tests or gates, as requested. Author-reported results remain independently unverified.

## Dispositions

No findings. The r1 F1 rejection is accepted. CODE gate closed at `15a0f831`.

## Bug report

Bug: the dropdown of the user picker (`user-select.tsx`) and the supplier picker (`supplier-picker.tsx`) does not take the width of its trigger button. The class `w-[--radix-popover-trigger-width]` sets no usable width.
Root cause: Tailwind 4 compiles `w-[--radix-popover-trigger-width]` to `width: --radix-popover-trigger-width;`, which is invalid CSS, so the browser drops it. Tailwind 4 needs `w-(--x)` or `w-[var(--x)]`. Evidence: compiling both classes with the project compiler (`tailwindcss@4.3.3`, `compile().build()`, probe `/tmp/open-issues-batch-2/tw/probe3.mjs`) gives `width: --radix-popover-trigger-width;` for the old class and `width: var(--radix-popover-trigger-width);` for `w-(--...)`. The shared form components already use `style={{ width: "var(--radix-popover-trigger-width)" }}` (`apps/web/src/components/ui/form/select.tsx:125`, `createable.combobox.tsx:128`). Lesson L047, folded into `frontend-ui` on 2026-10-26.
Fix: both `PopoverContent` elements use the inline style of the shared form components. A new `verify-greps` check 6i flags a bare CSS variable in any Tailwind arbitrary value (`<utility>-[--x]`) in features, routes, and components, so the class cannot come back.
Test: `verify-greps.test.ts` cases "6i flags …" (two shapes) failed before the check existed (2 fail) and pass after; "6i accepts the Tailwind 4 forms of a CSS variable value" passes. On the real tree, 6i flagged exactly the two picker lines before the fix and nothing after. No component test: the bug is presentation only and jsdom has no CSS engine (testing policy: visual evidence or a written repro).
Verification: web gate (conventions 0 error 1 warn baseline, arch 9, typecheck, logic 1822) ✅; test:ui 1198 ✅; build ✅; route tree clean; verify-greps tests 27 pass; verify-greps no hit (6a-6i, 2 added lines); check:security PASS (8 files, 1 scope); bun audit skipped (no dependency change); browser skipped (not requested).
Security: none — checked: the diff changes one class to one constant inline style on two elements; evidence `docs/reviews/2026-10-26-radix-trigger-width-fe-security.md`.
Review: r1 REVISE (1 low, rejected with evidence), r2 APPROVED at `15a0f831`.
Related risks: browser check not run (FQ06 needs the user's yes); the width is the Radix variable that the shared selects already use in production.
Lessons: none — L047 already records this mistake; this branch adds its machine guard (6i).
