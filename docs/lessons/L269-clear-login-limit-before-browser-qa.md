# L269 — Clear login limit before browser QA

Date: 2026-11-24 · Area: tooling · Source: browser · Status: active
Keywords: rate

## Symptom

After a subagent ran about 40 API black-box cases with POST /api/auth/login, the browser login of a QA account showed "Gagal Masuk" and "Too many login attempts. Try again later."

## Cause

The login limiter keys (`login_attempts:*`) live in the dev REDIS_DB and count every scripted login from 127.0.0.1. The scripted run spent the budget that the browser QA needed.

## Rule

After a scripted API QA run, clear login_attempts keys in the dev REDIS_DB before browser login.

## Guard

none yet. The next fold adds the step to `frontend-testing` (browser checks) or `orchestrator` O7b. Only clear keys in the worktree's own REDIS_DB index (L105).

## Evidence

`docs/plans/2026-11-23-wo-recommendation-signature.md` ledger row `qa black box` (T24): three `login_attempts:*` keys deleted in REDIS_DB 14, then the login passed.
