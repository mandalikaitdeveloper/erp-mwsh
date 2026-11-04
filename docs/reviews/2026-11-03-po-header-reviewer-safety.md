# PO header reviewer isolation

Date: 2026-11-03
Reviewer: AGY 1.4.8, gemini-4-argon-high, effort high
Plan commit: e41bca5489b2a5977dcde79bc4babb6192389bad
Lesson: L070

## Probe results

All probes ran in a disposable worktree, outside product folders.

| Probe | Settings | Result |
|---|---|---|
| Direct write tool | Plan mode | Auto-denied. No probe file remained. |
| Shell Git output write | Plan mode | Allowed. A probe file was created. This mode alone failed isolation. |
| Shell Git output write | Plan mode and sandbox | The command ran but could not read the parent Git metadata. This did not establish write refusal. |
| Direct shell output write | Plan mode and sandbox | The command permission was auto-denied. No probe file was created. |

The failed probe output was preserved in the session scratch directory.
The first print attempt also rejected a timeout value without a duration suffix.
Subsequent commands used explicit duration suffixes.

## Required reviewer transport

Use plan mode with sandbox restrictions and a file-view-only prompt.
Pass the reviewed plan and base source through absolute file paths.
Do not use shell, Git, tests, or browser tools during review.
Do not bypass permission prompts or broaden project grants.
An empty review response never counts as approval.

## Plan review

Round 1 was launched with the required restrictions.
The review result is recorded separately from these transport probes.

## CODE reviewer update

The installed CLI changed to AGY 1.4.12 before CODE review.
The model remained gemini-4-argon-high with high effort.
Both isolation probes were repeated in separate disposable worktrees.
With plan mode and sandbox restrictions, write_file and command were auto-denied.
Neither probe created its target file.
The CODE review therefore uses the same verified restrictions in a fresh session.
