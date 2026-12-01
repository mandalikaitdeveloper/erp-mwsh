# Transfer UI QA evidence

Scope: frontend transfer list, wizard, detail, preparation and receipt. Stock validation is deferred.

## Black-box evidence

Automated component cases cover list status views, next steps, wizard navigation, warehouse selection, changed-source confirmation, receipt suggestions, stale edits, and leave confirmation. Focused transfer UI suite: 120 tests passed before final fixes; affected suites passed after each fix. The complete frontend UI suite passed 3,141 tests before the final focused changes.

Live QA: Codex Luna checked list, filters and the first create step in Orca on desktop and mobile 390×844. No transfers or configured destination route were available, so item selection, detail, preparation and receipt remain unverified in the browser. An empty destination exposed a technical validation message; the form now names the required warehouse.

## White-box evidence

Existing route and mutation permissions remain in place. Next-step links use actionable server steps. Receipt suggestions use free quantity, and the server remains authoritative. Existing idempotency hooks remain in use. Security scan passed; see `docs/reviews/2026-12-01-transfer-ui-fe-security.md`.

## Status

Result: PENDING (user black-box sign-off). Code review approved at `977d15b90`; see `docs/reviews/2026-12-01-transfer-ui-code-r3.md`. Visual QA of later steps and real-router leave-flow verification remain pending.
