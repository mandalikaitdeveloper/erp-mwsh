# CODE review: item stock S7c1, QA fix delta (fe)

Date: 2026-12-04 · Stage: CODE (delta) · Reviewer: claude:claude-opus-5-5 (read-only subagent)
Author: codex:gpt-6.1-terra · Scope: commit `9ef4c9cba` (4 files in `apps/web`) · Checked at HEAD `bf7430e1f`
Reason: QA white box finding Q5. This commit came after the branch CODE review `b91d21b0c` and had no record.

Verdict: APPROVED

## Checks

1. Same behavior. Before the fix, `invalidateQueries({ refetchType: "none" })` made the detail query stale, so `fetchQuery` went to the network. `queryClient.query({ ...transferQueries.detail(slug), staleTime: 0 })` also always fetches. A version reload needs fresh data, so `staleTime: 0` is correct. HEAD keeps the fix: `transfer-form.tsx:120`, `transfer-reduce-dialog.tsx:46`. `query` exists in `@tanstack/query-core@5.104.0`.
2. No FD05 method remains in the two source files.
3. The tests are not weaker (FQ05). The mocks change from `fetchQuery` to `query` only. The retry test now waits for `spinbutton "Jumlah"` of the next step, a real condition, instead of the "Lanjut" button that was already on screen. No skip, no only, no longer timeout. Commit `2b6fdbd9e` later added `staleTime: 0` assertions.

## Findings

None.
