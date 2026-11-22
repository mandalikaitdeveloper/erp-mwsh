# L216 — One command owns the field

Date: 2026-11-22 · Area: backend · Source: browser · Status: active
Keywords: arrived_on, single writer, request schema, shipment, Tandai Tiba, bypass

## Symptom

Live walkthrough Q3: a PATCH of shipment SJ-QA-02 with `arrived_on` answered 200. The shipment showed "Tiba" with no QC incoming, past the arrival room (Open 450), with no ship date. Its Tandai Tiba action disappeared.

## Cause

The design made the arrival command the only path that sets `arrived_on`, but the plan changed only the new command. The older shipment create and update kept their `arrived_on` field (`tracking.schema.ts:194`, `:214`; `tracking.service.ts:588`, `:700`). No review or test looked for other writers of that column.

## Rule

When a command becomes a field's only writer, remove that field from every other request schema and service.

## Guard

Route tests in `tracking.routes.test.ts` and `tracking.write.test.ts`: create or update with `arrived_on` answers 422 and changes nothing. Owner skill line: none yet (next lessons fold into `feature-plan` ownership rules next to L167).

## Evidence

Fix `9ee0c7b56` (contract, API, tests), web form `1a87281bd`; QA report finding Q3; review `docs/reviews/2026-11-21-purchase-receipt-flow-code-branch-r3.md`.
