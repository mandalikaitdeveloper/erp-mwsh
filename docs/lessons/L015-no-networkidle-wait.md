# L015 — Never wait for networkidle in a browser check

Date: 2026-10-20 · Area: frontend · Source: browser · Status: active
Keywords: networkidle, playwright, vite, browser_session, timeout

## Symptom

In the flow trial, `browser_session.py` timed out on every page of the Vite dev server.

## Cause

The dev server keeps a live connection open, so the network never goes idle.

## Rule

In a browser check, wait for a visible element or a URL, never for networkidle.

## Guard

`.agents/skills/frontend-testing/scripts/browser_session.py` (no `networkidle`); `.agents/skills/frontend-testing/references/patterns.md`.

## Evidence

`docs/reviews/2026-10-20-trial-skill-fixes-design.md`; commit caa4364a.
