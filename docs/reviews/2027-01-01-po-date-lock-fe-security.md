# Frontend security review: PO date lock (T13)

Plan: `docs/plans/2027-01-01-po-date-lock.md`. Self-review by the builder (FE). It never closes the CODE gate.

Scope: apps/web/src/features/purchase/po, apps/web/src/test/purchase/po, range d284b821c..3dd0f3140 (FE commits 2a044317d, 3dd0f3140)
Skill: frontend-security-review
Findings: none
Remediation: none needed
Re-review: no fixes were needed
Status: PASS

## Entry points reviewed: 3 (no route, service, hook, or guard file changed)

- `/purchase/po/new`, `/purchase/po/$slug/edit` → `PurchaseOrderEditor` → existing draft hooks → `POST` and `PUT /api/app/purchase/po` (key `purchase:po:<category>:write`).
- `/purchase/po/$slug` → `PurchaseOrderDetailSummary` → existing detail query → `GET /api/app/purchase/po/:slug` (key `purchase:po:<category>:read`).
- `Ubah PO` drawer → `hintForRule` → `PATCH /api/app/purchase/po/:slug/amend` (key `purchase:po:<category>:amend`).

Route side: verify after the `be` merge that the create and replace controllers drop a client `po_date` (AB1, AC4, AC5).

## `ui.md` Elements and permission matrix against the components (L230)

| `ui.md` row | Component | Result |
|---|---|---|
| `Tanggal PO` text, saved draft: `po_date` | `po-editor-sections.tsx` read-only block, `poDetailDate(storedPo.po_date)` | matches |
| `Tanggal PO` text, new draft: "Hari ini, otomatis" | same block | matches |
| Helper "Ikut tanggal draft dibuat. Koreksi lewat Ubah PO setelah Ordered." | same block | matches |
| Buat Draf and Simpan Draf without `po_date` | `po-form-payload.ts`, `po.form.schema.ts` (`omit`) | matches; payload tests |
| Draft preview date | `draftPoDate` → `onDraftPreview`, print preview `PoPreviewContext.poDate` | matches |
| `Tanggal PO` fact | `po-detail-summary.tsx` | matches |
| `Tanggal Dibuat` fact, `d MMM yyyy, HH.mm`, hidden on a phone until "lainnya" | `po-detail-summary.tsx`, `poCreatedAt` | matches |
| `Ubah PO` picker range and helper | `amend-drawer.tsx` → `hintForRule(source.po_date_rule)` | matches |
| Read detail: `read` key | existing route guard, unchanged | matches |
| Create or save a draft: `write` key; date read-only for every actor | existing guards, unchanged; no date field exists | matches |
| Change the date: `amend` key | `po-detail-actions.tsx` `showAmend` gates on `canAmend`, unchanged | matches |

### Coverage (owasp.md)
- Idempotency: not found: the create body loses one field; `idempotency_key` handling is unchanged
- Race conditions: not found: no new write path; the double submit and lost-answer paths are unchanged
- N+1: not found: no new API call
- A01 Access control / API1 / API5 / API7: not found: no route, guard, `<Can>`, or sidebar change; no redirect target
- A02 Misconfiguration / API8: n/a: no configuration or `VITE_` change
- A03 Supply chain: n/a: no dependency change
- A04 Cryptography: n/a: no secret or token
- A05 Injection: not found: the dates render as React text; the print preview escapes every value with `escapeHtml`
- A06 Insecure design / API6: not found: the browser no longer sends the PO date, so it holds no authority over it (FF05, FS09)
- A07 Authentication / API2: n/a: unchanged
- A08 Data integrity: not found: the shown date of a new draft uses the browser clock for display and print only; the server sets the stored value
- A09 Logging and alerting: n/a: no `console` call added
- A10 Exceptional conditions: not found: an unreadable date shows "—" and does not break the page
- API3 Object properties: not found: the request loses one field; no response schema change
- API4 Resource consumption: n/a: no new request
- API9 Inventory: n/a: no new route
- API10 Third-party APIs: n/a: none

## Checked, no issue

- Tokens: no Web Storage, no server-side store write.
- Integrity: no authority field added to a request; no personal data in a URL.
- Rendering: no `dangerouslySetInnerHTML`, `eval`, or new `fetch`.
