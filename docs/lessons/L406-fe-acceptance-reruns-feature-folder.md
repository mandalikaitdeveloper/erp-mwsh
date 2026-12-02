# L406 — FE task acceptance reruns the whole feature test folder

Date: 2026-12-02 · Area: frontend · Source: execution · Status: active
Keywords: test-folder, acceptance, stale-mock, QueryClient, verification, task, vi.mock, item-stock

## Symptom

After T19, the orchestrator reran the whole item stock web folder. Two old tests were red. `reject-detail-screen.test.tsx` failed since T18 (`8fc469ccd`): its mock had no `useActionReverseReject`. `stock-list-title.test.tsx` failed since T19: it had no `QueryClient`. Nobody saw this for two tasks.

## Cause

Each FE task ran only the test files that it wrote or changed. A hook added to a screen breaks the old tests that render the screen. Those files were not in the changed list.

## Rule

Run the whole feature test folder in every FE task Verification, not only the files the task changed.

## Guard

none yet. The follow-up is one line next to L074 in `.agents/skills/frontend-testing/SKILL.md`. A second line goes in the FE task Verification of `feature-plan`. Both name the whole feature folder. L074 covers a changed hook. This lesson covers every FE task acceptance.

## Evidence

`docs/plans/2026-12-02-item-stock-fg-reject.md`, ledger row `fe T19`: full-folder rerun, two existing tests red, fixed by mocks only. Related: L074 (folded into `frontend-testing`).
