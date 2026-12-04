# Item purchase data (S2) — CODE review whole branch r2

Reviewed commit: 6eee0a817 (delta 98f33182a..6eee0a817 -- apps packages)
Reviewer: codex gpt-6-luna, effort medium, cli `codex exec -s read-only`
Previous round: [r1](2026-11-29-item-purchase-code-branch-r1.md). Review worktree detached at 6eee0a817; `git status --short` empty before and after.

## Reply

Verdict: REVISE
Summary: W-W0-1, W-F4-1, W-B2b-1, and W-F1a-1 are fixed. W-F1b-1’s rejection is supported, but W-B1a-1 remains open because the new description limit does not account for text added by the logger.

Findings:
- id: W2-1
  severity: medium
  rule: BR15
  path: apps/api/src/modules/application/item/shared/item-log.shared.ts:67
  evidence: `withSupplierDeltas` limits its description to 255 characters. The activity logger can prepend an `[act-as …]` identity before applying its own 255-character limit, so it may truncate supplier changes that fit here. Long item-field changes can also consume the available space before the supplier summary is appended.
  fix: Reserve space for the logger’s identity prefix and item-field changes when building the description. Ensure the stored log retains the changed supplier values or an intact count of omitted changes.

Coverage: Checked the requested delta and each listed disposition. Confirmed the upper-bound migration, shared FG query DTO, AB label changes, shared form field schemas and maximums, and W-F1b-1 evidence. Reviewed the activity description logic against the platform logger’s truncation behavior.
Limitations: Did not run tests, as instructed.

## Dispositions

- W2-1 (medium, BR15): **accepted.** The description budget must leave room for the act-as prefix of `apps/api/src/lib/activity-logger.ts:36-38` and keep the omitted-count tail intact. Fix dispatch to the be owner.
- W-W0-1, W-F4-1, W-B2b-1, W-F1a-1: confirmed fixed. W-F1b-1: rejection confirmed.
