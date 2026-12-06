# L451 — A QA spec that starts the web app sets both API origins

Date: 2026-12-06 · Area: tooling · Source: incident · Status: active
Keywords: QA, spec, VITE_API_URL, API_URL, SSR, localhost:3000, dev server, browser, orchestrator

## Symptom

On S7g the first QA web session (port 3131) sent browser and SSR requests to the user's own dev API on `localhost:3000`. About three login attempts for a QA account failed there. QA made no write call to that server.

## Cause

The orchestrator QA spec set only the Vite `/api` proxy target. `apps/web/src/lib/ssr.ts` falls back to `http://localhost:3000` when `API_URL` and `VITE_API_URL` are unset, and the proxy does not serve browser calls (L053, folded into `frontend-testing`). The S7f spec had the same gap; its QA run only did not hit it.

## Rule

In every QA or browser spec, set `API_URL` and `VITE_API_URL` of the web process to the QA API origin.

## Guard

`orchestrator/references/worker-spec.md` QA section and `worktree-env.md` → Dev server ports: name both variables. Fold in a skills job.

## Evidence

Report `docs/qa/2026-12-06-item-stock-s7g.md` → Environment → Incident; plan ledger row `QA`, `docs/plans/2026-12-06-item-stock-s7g-outlet-sales.md`.
