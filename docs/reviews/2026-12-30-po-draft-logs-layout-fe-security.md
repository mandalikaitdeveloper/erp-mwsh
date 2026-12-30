# Frontend security review — PO Draft Logs layout

Scope: apps/web/src/features/purchase/po/components, apps/web/src/test/purchase/po, apps/web/src/app/(application)/purchase/po/deleted-drafts
Skill: frontend-security-review
Findings: none
Remediation: none needed
Re-review: Checked list and detail permissions, return navigation and read-only rendering at 19dd39254. All 10 audit UI tests passed. security-quality: PASS (157 changed files, 1 security scope(s))
Status: PASS

## Coverage

- A01 / API1 / API5 / API7. The sidebar and both route guards require a PO read permission.
  The list limits the category choices to readable categories.
  Both screens call deletionAuditQueries and po-deletion-audit.service.ts through apiFetch.
  Both GET routes in deleted-draft.route.ts enforce requireAnyPerm and validate the request.
  The service applies deletionAuditScope to both queries. Only system accounts can see uncategorized records.
  The list omits snapshots. The detail uses publicAuditSnapshot to remove internal fields.
- A02 / API8. No new configuration, environment values or browser storage for audit data.
- A03. Dependencies and lockfiles did not change.
- A04 / A07 / API2. The session, token storage and refresh flow did not change.
- A05. React renders supplier names, reasons, nested keys and recorded values as text.
  The API service encodes the identifier. Both links use fixed routes. The return link parses filters with the shared schema.
- A06 / API6. The server supplies the recorded fields. Both screens are read-only. They expose no delete or restore operation.
- A08. No mutation, upload, export or payment command. Double submission and idempotency keys do not apply.
- A09. No new logs. Navigation retains draft code search, category and pagination. It adds no audit contents to the URL.
- A10. Both error states hide stale results. The list offers a retry. The detail offers a return link.
- Race conditions and N+1. Query keys isolate filters and record IDs. The table and cards share one query.
  No row or expanded section requests separate data. Browser checks submitted no business changes.
