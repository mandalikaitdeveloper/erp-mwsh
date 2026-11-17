# L181 — A guard list built from a verb grep misses routes

Date: 2026-11-17 · Area: security · Source: review · Status: active
Keywords: guard, route-list, caller, grep, act-as, design, forbidActAs, apiFetch

## Symptom

The DESIGN r1 review of act-as found five gaps in the guarded paths (F1–F5). The `forbidActAs` list missed `POST /qc/handover/:slug/reject`. The design also missed the 401 retry in `apiFetch`, the explicit-email log callers, the sidebar gate, and the self-service folder exemption.

## Cause

The author built the route list from a grep of verbs such as approve, submit, and receive. A decision route named `reject` did not match. The author also named callers from memory of one file, not from a full read of each path the guard changes.

## Rule

To list the routes or callers a guard must cover, read every write route and caller, never a verb grep.

## Guard

The act-as plan adds a test that names every guarded route. No skill line yet: a skill change needs its own `docs/` branch and a reviewer.

## Evidence

`docs/reviews/2026-11-17-act-as-design-r1.md`, findings F1–F5; the fixes are in the commit of this lesson. The same pattern came back in the plan of the same branch. The T9 Files named the reset helpers but not their five callers (`docs/reviews/2026-11-17-act-as-be-security.md`, F1). The fe row missed `use.navigation.ts` and two `qc/handover` test fixtures (plan ledger, 2026-11-17). Run `codegraph callers <symbol>` for each changed function before the Files cell is final (L103).
