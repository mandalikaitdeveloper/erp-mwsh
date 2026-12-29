# Frontend security review of the purchase estimate page (track fe-estimate)

Scope: apps/web/src/features/forecast/recommendation/purchase-estimate, apps/web/src/lib/utils/print-signature.ts, apps/web/src/test/forecast/recommendation/purchase-estimate
Skill: frontend-security-review
Findings: No open findings.
Remediation: None required.
Re-review: Reviewed the diff 0596de92fa..c5978a9b59 of apps/web (23 files, T21–T26) and the delta 2a9f1feccd..58fae93279 of apps/web (2 source files, 2 tests; live QA fixes 1119a645b5 and 9a56110bb0), head 58fae93279. Delta result: no finding. The print header passes `data.label` through `escapeHtml`; the Unit trigger label renders as React text; no new data reaches a URL or storage. Scan output at head 58fae93279 (base abb5cda1d3e53802d231328f44b5be4cc158f19a): `security-quality: PASS (324 changed files, 2 security scope(s))`.
Status: PASS

## Entry points reviewed

1. Page `PurchaseEstimatePage` → `usePurchaseEstimate` → `purchase-estimate.service.ts` `read` → `GET /api/app/forecast/recommendation/unit/purchase-estimate`.
   Planned key: `forecast:rm:purchase-estimate:read` (api.md AB1).
2. CSV download: `downloadPurchaseEstimateCsv` → `buildPurchaseEstimateCsv` → `downloadTableReportCsv`. The browser builds the file from the one read.
3. Print: `printPurchaseEstimate` → `renderPurchaseEstimatePrintHtml` → `printHtmlInHost`.

## Checks

- FS03, print escape. Every interpolated value in `purchase-estimate-print.ts` passes through `escapeHtml`.
  This includes SKU, item name, supplier name, unit name, currency, rate labels, totals, notes, the printer identity and the stage label.
  Numbers pass through it too. Signature names and notes use `renderSignatureBlock`, which escapes them.
  An image `src` passes `safeSignatureSrc`. The print uses the noopener print host.
  Tests in `purchase-estimate-print.test.ts` cover hostile values.
- FS03, page rendering. The components render text through React. The scan found no `dangerouslySetInnerHTML`, `eval`, `new Function`, `href` or `target="_blank"`.
- CSV formula escape. Every text cell passes `escapeSpreadsheetFormula` and then RFC 4180 quoting.
  A number is written raw from a server number. The header labels are fixed text.
  `purchase-estimate.csv.test.ts` covers the formula prefixes `=`, `+`, `-` and `@` for item and supplier names.
  The shared `escapeSpreadsheetFormula` also handles tab and carriage return.
  The file name keeps only letters, digits and dashes (`purchaseEstimateCsvFilename`).
- FS09, no client totals. The page and the print only format the server totals, amounts and rates.
  No function sums, multiplies or converts an amount. The request holds `kind`, `key`, `month` and `year` only.
- FS11, URL content. The search holds the unit kind, the unit key, the month and the year. It holds no name, phone, email or address.
  `parsePurchaseEstimateSearch` falls back to defaults for a value that does not fit the schema.
- Transport. The service uses `apiFetch` and parses the response with the shared Zod schema. No own `fetch` and no own `Authorization` header.
- Tokens and storage. The scan found no `localStorage`, `sessionStorage`, `import.meta.env` or `console.*` call in the new files.
  `window.location.origin` is read only inside a click handler, for the image source rule.
- Errors. `LoadFailure` shows fixed Indonesian text or the mapped backend message. It never renders a stack or an object dump.
  A print failure goes through `printFailureMessage`.
- Mutations and idempotency. The track has no mutation. The `idempotency_key` rule does not apply.
- Dependencies. The change adds no package. `check:audit` is not required.

## Verify after merge

The route file, the `<Can>` layer, `permission-scopes.ts` and `sidebar.config.ts` belong to another track (the plan ownership row).
The whole-branch review checks these items after the merge:

1. Route `beforeLoad` uses `requirePermission` with `PERMISSIONS.forecastRm.purchaseEstimateRead`.
2. The sidebar entry has `perm:` with the same key.
3. The backend route calls `requirePerm(forecast:rm:purchase-estimate:read)` before `requireReleased`.
4. The read returns a price, so the key must stay separate from `forecast:rm:read`.

The page has no write control, so it needs no `<Can>` around a button.

## Commands run

- `bun run --cwd apps/web test:logic src/test/forecast/recommendation src/test/lib`: 41 files, 606 tests, exit 0.
- `bun run --cwd apps/web test:ui src/test/forecast/recommendation`: 12 files, 508 tests, exit 0.
- `bun run --cwd apps/web typecheck:heap`: no error, exit 0.
- `bun scripts/base-branch.ts --fetch --require` and `bun .agents/skills/frontend-verify/scripts/verify-greps.ts`: no hit (1770 added lines), exit 0.

## Coverage (owasp.md)

- Access control: UI layers verify after merge; the read page has no write path.
- Injection and XSS: print escaped, React text only, CSV formula escape.
- Data exposure: URL holds no personal data. The price data depends on the backend key.
- Idempotency and race conditions: no write. Double submit does not apply.
- HTTP N+1: one read per unit and month. No call per row.
- Dependencies: no change.
