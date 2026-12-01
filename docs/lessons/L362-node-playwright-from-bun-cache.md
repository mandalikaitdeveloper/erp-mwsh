# L362 — Node Playwright when Python lacks it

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

When Python Playwright is missing, run Node Playwright from the Bun cache through NODE_PATH; install nothing.

## Guard

None yet. Follow-up: add the fallback to `frontend-testing` → Browser and E2E gate. Match the
version to the cached Chromium with `browsers.json` of `playwright-core` in the Bun cache. Put
the package in a tool folder outside the repo (`bun add playwright@<version> --prefer-offline`).
Run `NODE_PATH=<folder>/node_modules bun <harness>` from `.design-board/qa/<topic>/`.

## Evidence

Plan ledger, row `env T17 browser slot`. The browser run passed with it (`4ce637017`).
