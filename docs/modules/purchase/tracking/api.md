# Purchase Order Tracking API

Status: planned.

Base path `/api/app/purchase/tracking`. Shared contract `packages/shared/src/purchase/tracking/`. Mount the tracking router under Purchase and expose typed routes through the existing RPC entry.

| Method | Path | Purpose | Permission | Success | Consumer |
| --- | --- | --- | --- | --- | --- |
| GET | `/` | Find accessible active or historical PO rows. Return paged results and the filtered count. | Tracking read | 200 | [List report](ui.md#pelacakan-po) |
| GET | `/:poSlug` | Read the PO, payment state, items, tracking availability, quantity summaries and capabilities. | Tracking read | 200 | [Detail](ui.md#po-tracking-detail), [shipment form](ui.md#shipment-page) |
| GET | `/:poSlug/shipments` | Read the paged shipment summaries and item allocations. | Tracking read | 200 | [Shipments](ui.md#po-tracking-detail) |
| GET | `/:poSlug/shipments/:shipmentSlug` | Read a shipment and its revision. | Tracking read | 200 | [Shipment form](ui.md#shipment-page) |
| GET | `/:poSlug/changes` | Read the paged audit journal, including actor, before and after values, and reason. | Tracking read | 200 | [Change history](ui.md#po-tracking-detail) |
| PUT | `/:poSlug/items/:poItemSlug/production` | Set the production progress for one PO Item. | Tracking write | 200 | [Production dialog](ui.md#po-tracking-detail) |
| POST | `/:poSlug/shipments` | Add a shipment, with confirmation date if already shipped. | Tracking write | 201 | [New shipment](ui.md#shipment-page) |
| PATCH | `/:poSlug/shipments/:shipmentSlug` | Update shipment facts or correct a completed PO's shipment. | Tracking write | 200 | [Existing shipment](ui.md#shipment-page) |

## Access and response boundaries

- Register `purchase:tracking:read` and `purchase:tracking:write`. Writes also require tracking read. All requests require PO category read for each affected PO. Use the existing PO category resolver and system position policy.
- Apply category scope before counting or paging list results. For reads and writes by identifier, return 404 for an inaccessible PO or a child outside that PO. Return 403 for missing action grants on an accessible resource.
- Expose tracking via these endpoints. Preserve existing PO, QC and integration response shapes and access rules. Keep existing Purchase exports free of tracking data.
- Reuse standard envelopes, resource slug formats, pagination and date validators. Bound query strings, notes, references and shipment item arrays in the shared contract.

## Mutation contract

Send a command key with every write. Send the expected revision for existing production progress or shipment edits. Use the initial revision marker when setting production progress for the first time. Return the saved resource and its revision. On replay, return the first committed result for that command. Reusing the key with different input returns 409 `IDEMPOTENCY_CONFLICT`.

A write against a stale revision returns 409 `STALE_VERSION`. A write excluded by the PO lifecycle returns 409. Invalid values, a missing required reason or inconsistent calendar dates return 422. Query and parameter validation use the repository's 400 boundary. Authentication failure returns 401.

Declare errors and authorization in the Purchase tracking Postman folder during implementation. Use response schemas from the shared contract.
