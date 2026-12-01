# L366 — Node Playwright when Python lacks it

Date: 2026-12-01 · Area: tooling · Source: browser · Status: active
Keywords: playwright, python, browser_session, NODE_PATH, bun cache, chromium, browser QA

## Symptom

`import playwright` failed with `ModuleNotFoundError` on every Python on the machine, so
`frontend-testing/scripts/browser_session.py` could not run. Chromium 1255 was already in
`~/Library/Caches/ms-playwright`.

## Cause

The cached Chromium came from Node Playwright 1.65.1 in the Bun cache, not from the Python
package. The browser gate assumes the Python package.

## Rule

Without Python Playwright, load from a folder outside the repo a Node Playwright package matched to the cached Chromium build.

## Guard

None yet. Follow-up: add the fallback to `frontend-testing` → Browser and E2E gate.

1. Find the Playwright version whose `browsers.json` (in `playwright-core` of the Bun cache) names the cached Chromium build.
2. Install that version into a tool folder outside the repo: `bun add playwright@<version> --prefer-offline`. The flag uses the cache when the package is there.
3. Run `NODE_PATH=<folder>/node_modules bun <harness>` from `.design-board/qa/<topic>/`. The run reuses the cached Chromium, so no browser download runs.

## Evidence

Plan ledger, row `env T17 browser slot`. The browser run passed with it (`4ce637017`).
