# L550 — Stop a dev server by its listening socket only

Date: 2026-12-11 · Area: process · Source: orchestrator mistake (termin-tracking S1 live QA) · Status: active
Keywords: kill, lsof, port, dev server, Orca Helper, embedded browser, LISTEN, processes you started, L219

## Symptom

Stopping the QA API and web servers with `kill $(lsof -t -i :3120 -i :3121)` also killed an `Orca Helper` process (PID 29931). The
Orca embedded browser pane held a client connection to port 3121, so `lsof -i` listed it too. Orca kept running.

## Cause

`lsof -t -i :<port>` lists every process with a socket on that port, clients included, not only the server that listens.

## Rule

Stop a dev server with `lsof -t -sTCP:LISTEN -i :<port>`, and check each PID's command before kill.

## Guard

None yet. L219 (stop only processes you started) stays the rule; this lesson names the command that keeps it.

## Evidence

Session log of 2026-12-11 (termin-tracking S1), the kill output listing `Orca Helper` beside `bun src/server.ts` and the web dev server.
