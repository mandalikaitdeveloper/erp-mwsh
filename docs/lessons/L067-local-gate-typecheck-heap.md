# L067 — Run local gate with a bigger heap

Date: 2026-11-03 · Area: tooling · Source: verify · Status: active
Keywords: typecheck, OOM, SIGABRT, max-old-space-size, NODE_OPTIONS, gate, heap

## Symptom

`bun run --cwd apps/api gate` aborted in its typecheck step:
`error: script "typecheck" was terminated by signal SIGABRT (Abort)` with a V8 heap stack trace (exit 134).

## Cause

The agent ran the gate line of `AGENTS.md` → Definition of done (backend) literally. That line sets no heap.
The API typecheck needs more than the default Node heap. `backend-verify` row 6 already uses `typecheck:heap`,
and CI sets `NODE_OPTIONS=--max-old-space-size=4096` (`docs/testing/ci.md`).

## Rule

Run the local apps/api gate with NODE_OPTIONS=--max-old-space-size=8192; the default heap aborts typecheck.

## Guard

`backend-verify` row 6 (`typecheck:heap`) and the `NODE_OPTIONS` lines in `frontend-verify`. Follow the verify
skill, not the bare `gate` line. Follow-up: add the heap to the `AGENTS.md` Definition of done gate line.

## Evidence

Branch `bugfix/stock-import-wide-format`, 2026-11-03: the gate failed with exit 134, then passed with
`NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api gate`.
