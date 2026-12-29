# L688 — Prove a QA server restart by port owner

Date: 2026-12-29 · Area: process · Source: browser · Status: active
Keywords: qa, restart, port, lsof, stale

## Symptom

A worker fixed BB74 (`6547480520`) and "restarted" the live QA API: it killed the pid of the pid file and started a new
process. Live QA round 3 then failed BB74 against the old server.

## Cause

The old process (started 19:44) kept port 3000, and the new one died. The worker proved the fix with an in-process
`app.request` probe. That probe always loads the new code, so it printed 200 against a stale server.

## Rule

After a live server restart, prove it by the port owner and probe the live port over HTTP.

## Guard

The orchestrator worker spec template for QA restarts: run `lsof -tiTCP:<port> -sTCP:LISTEN` and
`ps -o lstart -p <pid>`, then probe `http://localhost:<port>` over HTTP. Never use `app.request` as proof of a live server.

## Evidence

Fix `6547480520` (BB74); live QA round 3 of PU3 (2026-12-29).
