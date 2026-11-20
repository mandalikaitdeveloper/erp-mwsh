# Purchase — API

Status: implemented. Paths are relative to `/api/app`. See [screen elements](ui.md#elements) for consumers.

`<category>` is the authorized PO category. Candidate buckets use the existing category path mapping.

| Method and resource | Contract and purpose | Permission | Consumer | Status |
|---|---|---|---|---|
| GET /purchase/po | Keep the list response. Add explicit open and all scopes, and supplier-name search. See status mapping below. | Category PO read | Main PO list | Implemented |
| GET /purchase/po/lines | Existing per-item list with exact lifecycle status. | Category PO read | Main PO list, per-item view | Reuse |
| GET /purchase/po/deleted-drafts and /purchase/po/deleted-drafts/{id} | Existing draft history and entry detail. | Category PO read | Draft history | Reuse |
| GET /purchase/po/{slug} | Existing detail DTO, completeness and QC coverage. | Category PO read | Detail and draft wizard | Reuse |
| GET /purchase/po/candidates/ready | New paged query. Optional category, year and month, and material search. Default page 1 and take 25. Cap take at 100. Default to the current ERP business month. Scope before counting or paging. Return category in the page envelope rows. | Category PO read | None in the web app since 2026-11-20 (the “WO Siap Dibeli” section is removed; a follow-up issue decides removal of the endpoint) | Implemented |
| GET /purchase/po/candidates/{bucket}/{rm_slug}/suppliers | Existing comparison and merge information. | Category PO read | Supplier selection | Reuse |
| POST /purchase/po/candidates/{bucket}/{rm_slug}/add-to-draft | Existing WO allocation and idempotency. Return the persisted draft. | Category PO write | WO draft entry | Reuse |
| POST /purchase/po | Existing draft create and idempotency. | Category PO write | Manual wizard | Reuse |
| PUT /purchase/po/{slug} | Existing draft replacement and version check. | Category PO write | Edit wizard | Reuse |
| GET /purchase/po/settings | Keep the existing strict response. Resolve the effective policy on the server. | Any category PO read | Navigation | Implemented |
| GET /purchase/po/settings/approval-policy | Return the saved or inherited mode and its revision. The inherited revision identifies the effective mode. | Any category PO read or `system:settings:manage` | PO detail and Pengaturan System | Implemented |
| PUT /purchase/po/settings/approval-policy | Set the mode with the last observed revision and a nonblank reason. Return committed mode and revision. | `system:settings:manage` and a normal session | Pengaturan System | Implemented |
| POST /purchase/po/{slug}/submit | Existing PO version and idempotency. Accept an approval policy revision. Reject a stale revision before any new effect. | Category order plus category publish in direct mode | PO detail | Implemented |
| GET /purchase/po/{slug}/approval-preview | Existing approval preview. | Category approve | PO detail | Reuse |
| POST /purchase/po/{slug}/approve | Existing approval action and scope checks. | Category approve and eligible hierarchy | PO detail | Reuse |
| POST /purchase/po/{slug}/request-correction | Existing correction action and scope checks. | Category approve and eligible hierarchy | PO detail | Reuse |
| PATCH /purchase/po/{slug}/amend | Existing amendment action. | Category amend | PO detail | Reuse |
| PATCH /purchase/po/{slug}/cancel | Existing cancellation action. | Category order | PO detail | Reuse |
| PATCH /purchase/po/{slug}/payment-terms/{term_slug}/pay or /unpay | Existing payment term actions. | Category pay | PO detail | Reuse |
| GET /qc/incoming | Existing arrival history for an authorized PO. | QC incoming read and PO category read | Optional arrival history section | Reuse |
| POST /qc/incoming | Existing delivery note and allocation action. | QC incoming create and PO category receive | Catat Kedatangan | Reuse |

The wizard reuses lookup calls from the current editor for suppliers, materials, warehouses, exchange rates, and charge categories. See [form elements](ui.md#formulir-draf-po).
Retained supporting routes are linked from the [existing Purchase API](../api.md).

## Status mapping

| Tab | Document query |
|---|---|
| Draf & WO | `status=DRAFT` for drafts |
| Menunggu Persetujuan | `status=PENDING_APPROVAL` |
| Terbuka | `scope=open`, includes ORDERED and PARTIALLY_RECEIVED |
| Selesai | `status=RECEIVED` |
| Dibatalkan | `status=CANCELLED` |
| Semua | `scope=all` |

## Compatibility and errors

- Preserve the existing strict PO settings response. Give policy revision its own read contract.
- Accept a legacy submit request without a policy revision while the effective mode still comes from deployment configuration. Once the runtime policy changes, require the revision for a new submit.
- Replay a completed submit under its original key, even after the policy changes. A different payload under that key remains a conflict.
- Return 409 `STALE_PURCHASE_APPROVAL_POLICY_REVISION` for a stale or missing policy revision after the runtime change. Preserve the draft and refetch the policy. Keep existing permissions, completeness checks, and version errors.
- Return 409 on settings revision conflict. Reload current policy before retry. Keep the entered reason for review. Require a trimmed reason of at most 500 characters. Reject a blank reason before writing.
- Enable `PURCHASE_PO_APPROVAL_POLICY_WRITES_ENABLED` after all API instances and the web client support policy revisions. The default is off. Policy writes receive 503 while the gate is off. Reload older web tabs after a policy conflict.
- Keep the existing candidate endpoints and payloads for Forecast, approvals, and print. The ready-only view filters approved, eligible WOs before counting and paging. Order by material name, stable material identifier, then WO ID.
- The open and all scopes are opt-in. Requests with omitted scope keep their prior results. Supplier search uses a bounded indexed query and the existing category scope.
