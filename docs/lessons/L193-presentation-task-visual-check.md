# L193 — A presentation task names a visual check

Date: 2026-11-18 · Area: process · Source: review · Status: active
Keywords: Verification, visual, browser, screenshot, presentation, favicon, plan

## Symptom

CODE review r1 F1 (medium) of `env-favicon-marker`: task T2 changed a favicon, the tab title,
and a topbar badge. Its Verification ran only `test:ui`, so nobody saw the result in a browser.

## Cause

The plan mini gave the UI task the same Verification form as a logic task: one test command.
`docs/conventions/testing-policy.md` asks for visual or browser evidence for presentation work,
but the task table had no place that forced it.

## Rule

Give a UI or asset task a visual or browser check in its Verification, not only a test command.

## Guard

`docs/conventions/testing-policy.md` → Planning and review states the rule. none yet for a
check. Follow-up: a task-table check in `feature-plan` for layer `ui`.

## Evidence

`docs/reviews/2026-11-18-env-favicon-marker-code-branch-r1.md` (F1);
`docs/plans/2026-11-18-env-favicon-marker.md` → Record (browser evidence).
