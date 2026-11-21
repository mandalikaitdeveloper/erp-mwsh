# L205 — Give each worktree its own ports, databases, and Redis indexes

Date: 2026-11-21 · Area: tooling · Source: user · Status: active
Keywords: port, proxy, vite, worktree, browser, QA, parallel, redis, database

## Symptom

The sso-multi-app QA ran its API on port 3000 and its web app on port 3001. The flow allows only one browser check at a time (`docs/ai-development-flow.md` §6.4, Ports row). The user corrected this on 2026-11-21: one worktree must not wait for another. Each worktree can have its own ports, databases, and Redis indexes.

## Cause

`apps/web/vite.config.ts:14-21` hard-codes the `/api` proxy target to `http://localhost:3000`. A second worktree can start its API on another `PORT` and Vite on another `--port`. Its web app still calls the API on port 3000. The databases and Redis indexes per worktree already exist (O3, flow §6.4). Only the proxy target blocks parallel browser QA.

## Rule

Give each worktree its own API port, Vite port, databases, and Redis indexes; never queue browser QA behind another.

## Guard

none yet. Follow-up `chore/` branch: read the proxy target from an env value in `apps/web/vite.config.ts`, with the default `http://localhost:3000`. Then change the Ports row of flow §6.4 and orchestrator O3: assign an API port and a Vite port per worktree. That branch needs a reviewer of another model family (flow §2.0).

## Evidence

User message 2026-11-21 in the sso-multi-app session; QA environment in `docs/qa/2026-11-20-sso-multi-app.md` → Environment; follow-up GitHub issue #389. Live repeat the same day (QA BB42): the `PO-Tracking` worktree held port 3001 and `[::1]:3000`. This worktree's Vite moved to port 3002, and its proxy to `localhost:3000` reached the `PO-Tracking` API on IPv6. The page showed "Client integrasi tidak ditemukan." and the retest fell back to a unit test.
