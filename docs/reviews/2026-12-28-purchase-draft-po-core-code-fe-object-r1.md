# CODE review r1 — purchase-draft-po-core, track fe-object

- Reviewed commit: `e35c32bd13` (diff `1cec274f52..e35c32bd13 -- apps packages`, tasks T41-T45)
- Reviewer: Codex CLI `codex exec -s read-only`, model gpt-6-luna, effort high, `CODEX_HOME=~/.codex`; slices: pu1-feobj-c1-s1 pu1-feobj-c1-s2 (no verdict: truncated reads) → pu1-feobj-c1-s2b (narrow diff of the slice files) pu1-feobj-c1-s3; each in a detached review worktree; `git status --short` empty after each run
- Author: claude:sonnet (Orca worker)
- Verdict: REVISE (1 medium)

## Reply — pu1-feobj-c1-s1

Verdict: REVISE  
Summary: [Certain] The draft form handles an uncertain submit as a toast, but does not provide the outcome recovery required by FS12. The rest of this slice’s inspected create, edit, allocation, and form behavior had no confirmed high or medium finding.

Findings:
- id: pu1-feobj-c1-s1-F1
  severity: medium
  rule: FS12
  path: apps/web/src/features/purchase/po/components/form/po-editor.tsx:255
  evidence: After `ApiOutcomeUnknownError`, the handler shows a message telling the buyer to check the PO detail, then returns. It leaves the form editable and offers no “Kirim Ulang” action. FS12 requires an uncertain state that keeps the form read-only and resends the same key and payload. The submit key is retained per version, but the UI provides no path to resolve the uncertain attempt.
  fix: Keep the submit attempt and its payload in an uncertain state. Make the form read-only and provide “Kirim Ulang” using the same idempotency key and payload, with the FS12 outcome tests.

Coverage: Read AGENTS.md, product context, module README/API/UI docs, plan and its fe-object task rows and ownership, frontend rule catalog, testing policy, DESIGN.md, and the track security evidence. Inspected the requested draft-editor focus files and relevant diff sections; checked the draft save, submit, Priority, allocation, route guard, and form layout requirements, including AC8–AC10, AC25–AC28, and BR6–BR8/BR19. Did not run tests or gates, as requested.

Limitations: Runtime behavior and test results were not verified because tests and gates were explicitly prohibited.

## Reply — pu1-feobj-c1-s2

Verdict: REVISE  
Summary: [Certain] The saved diff and required review inputs were not fully read in this session. I cannot support an APPROVED verdict from partial coverage.

Findings:
- id: pu1-feobj-c1-s2-F1
  severity: medium
  rule: -
  path: /tmp/purchase-revision/review/pu1-feobj-c1-s2-e35c32bd13.diff
  evidence: The diff is 5,399 lines. The command output was truncated, so I could not inspect it in full.
  fix: Re-run the review with the diff and remaining changed files read in bounded chunks, then report concrete code findings or approve.

Coverage: Read AGENTS.md, product-context.md, the module README and portions of api.md/ui.md, the plan and selected ledger rows, frontend rule catalog, testing policy, DESIGN.md, and several focus files including po-detail.tsx, po-detail-actions.tsx, po-detail-header.tsx, po-draft-requirements.tsx, po-lines-table.tsx, po-print.ts, and po-timeline.tsx. Did not complete the required full-file and full-diff review or the AC-to-test mapping.

Limitations: Tool output truncation prevented complete inspection. I did not run Git, tests, or gates, as instructed.

## Reply — pu1-feobj-c1-s2b

Verdict: APPROVED  
Summary: [Certain] I found no high or medium findings in the reviewed slice. The detail actions, blocker display, draft history, and print preview match the reviewed requirements.

Findings:
- None.

Coverage: Read AGENTS.md, product context, purchase module README/api/ui, the plan’s fe-object task rows and Ownership row, testing policy, frontend rule catalog and review/design/UI checklists, and the requested diff chunks. Reviewed the requested focus areas and their related detail, history, and print changes against BR10, BR11, BR13, BR15, BR20 and AC12, AC13, AC16, AC18, AC35. Considered the requested idempotency, concurrent-write, and N+1 scenarios.

Limitations: Did not run tests or gates, as instructed.

## Reply — pu1-feobj-c1-s3

Verdict: APPROVED  
Summary: [Certain] No high or medium findings remain. The reviewed form, service, hook, conflict, and UI test changes align with T41–T44 requirements.

Findings:
- None.

Coverage: Read the required repository and product docs, purchase module README/API/UI docs, plan rows T41–T45, ownership and fe-object ledger, frontend rule catalog and review/design/UI skills, DESIGN.md, testing policy, security evidence, saved diff, and the listed changed files. Checked AC8–AC13, AC16, AC18, AC25–AC28, AC31, and AC34 against their stated Given/Then coverage, plus idempotency, version-conflict handling, and request/query behavior. Considered idempotency, concurrent-write, and N+1 scenarios for the reviewed changes.

Limitations: Tests and gates were not run, as instructed. Visual behavior and runtime interaction were not independently verified.

## Dispositions

- pu1-feobj-c1-s1-F1 (medium, FS12): accepted. Fix `cbc12f01ed`.
- pu1-feobj-c1-s2-F1: not a code finding (the reviewer could not read the whole diff). The slice ran again as s2b on a narrow diff: APPROVED.
- Found during the fix (worker report, confirmed by the orchestrator, medium): the form submit sent no `expected_policy_revision`. Fix `f85cd9d5fc`.
