# L605 — Run a browser check with Playwright from the bun cache when no browser tool exists

Date: 2026-12-19 · Area: tooling · Source: browser · Status: active
Keywords: playwright, browser, chromium, executablePath, bun

## Symptom

The user approved a browser check on `localhost:3221`. The session had no `Claude_Browser` tools (ToolSearch found none), and the repo has no Playwright dependency. A first script that reused a saved `storageState` got `POST /auth/refresh` 401 and landed on the login page.

## Cause

The built-in browser exists only in some hosts. Playwright was in `~/.bun/install/cache`, and Chromium in `~/Library/Caches/ms-playwright`. The cached Chromium revision (1259) differs from the revision that Playwright 1.65.2 expects (1255). The refresh cookie of a saved state was no longer valid in a new context.

## Rule

Without a browser tool, link cached playwright offline and launch the cached Chromium; log in per script.

## Guard

None yet. Fold into `frontend-testing` (browser checks). These steps worked:

- Pin `playwright` in a scratch dir outside the repo and run `bun install --prefer-offline`.
- Launch with `chromium.launch({ executablePath: <cached Chromium app binary> })`.
- Log in at the start of every script.
- Read credentials from env vars; never write them in the evidence scripts.

## Evidence

`.design-board/qa/qc-supplier-batch/EVIDENCE.md` and `lib.mjs` (QA browser check B1–B8 of `docs/plans/2026-12-19-qc-supplier-batch.md`, ledger row "QA browser check (part)").
