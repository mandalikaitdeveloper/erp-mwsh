# Frontend security review — Purchase Payment layout

Scope: apps/web/src/features/purchase/payment, apps/web/src/test/purchase/payment, apps/web/src/app/(application)/purchase/payment
Skill: frontend-security-review
Findings: none
Remediation: none needed
Re-review: Checked the changes from dde01c412 to 08663c31d. All 69 payment UI tests passed. security-quality: PASS (150 changed files, 1 security scope(s))
Status: PASS

## Coverage

- A01 / API1 / API5 / API7. The sidebar and requirePaymentAccess check paymentRead and at least one category read grant.
  The summary, terms, payments, forecast and supplier queries use payment.service.ts. Each payment.route.ts read enforces both checks.
  The desktop and card views use the same category checks for payment and invoice actions.
  The payment-term and term-document services verify the category grant on the target PO.
- A02 / API8. The change introduces no configuration, storage or environment reads.
- A03. The dependency manifest and lockfile did not change.
- A04 / A07 / API2. The change leaves session bootstrap, tokens, access errors and refresh behavior intact.
- A05. React renders supplier names, notes, invoice identifiers and titles as text.
  PO links retain their fixed route. The page still parses its query with parsePaymentSearch.
- A06 / API6. The server supplies amounts and status. No client calculation or permission grants changed.
  Payment history offers no mutation. Forecast selects a due range or overdue status.
- A08. RecordPaymentDialog uses useFormPurchaseOrderPayment and recordPurchaseOrderPayment.
  The outcome handler retains its command and key for an uncertain result.
  TermDocumentPanel uses useActionPurchaseOrderTermDocument and uploadTermDocument with the existing payload key and validation.
- A09. No new logs or URL parameters. Existing filters remain in the URL.
- A10. The feed retains its retry, empty and loading states. The read-only browser check submitted no payment or document.
- Race conditions and N+1. The layout switch mounts one list and one sentinel. Shared row actions use the same PO target.
  A row uses the feed data. The detail request still starts on action selection.

## Approved filter follow-up

The filter panel reuses the current query fields and supplier lookup. A draft does not update list queries before Apply.
The PO set and search keep their live behavior. Category options still use the category read grants.
React renders the selected supplier name as text. The component adds no browser storage or request fields.
The payment action keeps the same grant and remaining amount checks. Only the cell alignment changed.
The browser verified filter removal, navigation and cancellation without writes. All 74 payment UI tests passed.
