# Frontend security review — PO Delivery layout

Scope: apps/web/src/features/purchase/tracking/components, apps/web/src/test/purchase/tracking
Skill: frontend-security-review
Findings: none
Remediation: none needed
Re-review: Checked the T2 follow-up at 863c5de14. All 654 Tracking UI tests passed. security-quality: PASS (157 changed files, 1 security scope(s))
Status: PASS

## Coverage

- A01 / API1 / API5 / API7. The Delivery sidebar and route still require tracking and category access.
  The API checks tracking read and write permissions in tracking.route.ts.
  Both list layouts use one scoped query. Terminal access errors hide cached data and counts.
  The item and form retain their write, category, shipment and document checks.
- A02 / API8. No configuration or environment exposure changed. The development footer uses a build flag for spacing.
- A03. No package or lockfile changes.
- A04 / A07 / API2. No token, storage or authentication changes.
- A05. React escapes supplier names, document names, references, reasons and notes.
  Document links still use trackingDocumentAddress. Navigation targets stay fixed.
- A06 / API6. The server determines shipment quantities and states. Only an eligible item exposes the send action.
  Received shipments retain their field locks. Read-only panels have no save action.
- A08. The save handler, attempt slot, retry rules, validation and attachment checks did not change.
  The component suite covers stale data, unknown outcomes and duplicate submissions.
- A09. No added application logs, raw error messages or identifier parameters.
- A10. Temporary failures retain retry controls. Terminal errors hide protected content.
- Race conditions and N+1. Only one layout observes the next page. A card uses the existing shipment row.
  The page adds no request per item. Focus restoration sends no request.

The local browser checks did not submit a shipment or upload a document.

The follow-up at 84e5392d3 changes the visible shipment action labels and icon.
The existing canWrite check, shipment slug and click handler remain in place.
The reader and writer assertions passed with the full tracking suite.

The shipment count controls visual emphasis only. The edit button still depends on canWrite.
The view action, document link permissions and shipment target remain unchanged.
The role tests cover a single record, repeated actions and read-only access.
Browser checks opened the first and second shipment panels on separate orders without saving.
