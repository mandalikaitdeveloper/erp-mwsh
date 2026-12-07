# L478 — A terminal reload hides the cached detail

Date: 2026-12-04 · Area: frontend · Source: review · Status: active
Keywords: reload, cache, 401, 403, 404, terminal, temporary, stale detail, FS01, FS12, recovery, acknowledge, slot release

## Symptom

The PLAN reviewer found F1 (high) and F2 (high). The plan kept the last loaded Incoming detail on every failed reload while a slot held an attempt. A reload refused with 403 would still show the lots and the payload. A 409 recovery lost its dialog after the slot was released.

## Cause

The author fixed "the dialog must stay mounted" and did not ask why the reload failed. The Tracking page already splits a terminal failure from a temporary one. The author also tied the kept detail to the slot, but the outcome layer releases the slot on success and on acknowledge.

## Rule

On a failed reload, keep the cached detail only for a temporary error; hide it on 401, 403, or 404.

## Guard

None yet. Follow-up for the next lessons fold: add the line to `.agents/skills/frontend-forms/SKILL.md`. A skill edit needs its own `docs/` branch and review (flow §2.0). It stands beside L472.

## Evidence

Review `docs/reviews/2026-12-04-qc-sampling-standard-plan-r2.md` findings F1 and F2. The precedent is `apps/web/src/features/purchase/tracking/components/tracking-detail.tsx:209-232`. The fix is plan note N10 and cases T24.16, T24.19, T24.21, and T24.22.

2026-12-04, PLAN review r3: finding F1. A query key without the session scope can render the detail of the old session before the new read answers. Put the scope of `authScope` into the key, as the Tracking keys do. Test the change with the new read held open.

2026-12-04, PLAN review r4: finding F1. The scope in the key is not enough. A scope that comes back finds its old entry, and a late read can still answer. Remove the entries of other scopes on each change, and guard each read with its scope.

2026-12-04, PLAN review r5: finding F1. Bind the guard to one read, not to a scope value. A scope that comes back makes a value check true again for the old read.
