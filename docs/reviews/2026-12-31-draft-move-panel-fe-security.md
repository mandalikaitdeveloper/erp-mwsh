# Frontend security review of the draft PO move panel (draft-move-panel, fe)

Scope: apps/web/src/features/purchase/po (supplier-change, merge, split, draft-action, list, detail), apps/web/src/app/(application)/purchase/po
Skill: frontend-security-review
Findings: 0.
Remediation: none needed.
Re-review: web tests of `purchase` 4310 pass, 6 skipped after the merge of staging. Web typecheck 0. `check:conventions` 0 error, 3 warnings in files that this branch does not touch. `check:arch` 13 pass.
Status: PASS

## Entry points reviewed

| Entry | Hook → service | Backend route and key |
|---|---|---|
| Panel "Ubah Supplier" (`move-panel.tsx`), from the row menu, the detail menu, the item row, and the blocker strip | `useSupplierOptions`, `useSupplierChangePreview`, `useActionSupplierChange` → `supplier-change.service.ts` | `GET /:slug/supplier-options`, `POST /:slug/supplier-change/preview`, `POST /:slug/supplier-change` → `requireAnyPerm(purchase:po:{fragrance,import,local}:write)`; the service checks the two categories |
| Panel "Gabung Draft" (`merge-panel.tsx`), from the row menu, the toolbar, and the detail menu | `useMergeDrafts`, `useMergePreview`, `useActionMergeDrafts` → `merge.service.ts` | `POST /merge/preview`, `POST /merge` → the same keys (no change) |
| Page "Pisah Priority" (`split.tsx`) | `use.split.ts` (no change of the request) | `POST /:slug/split` → the same keys (no change) |
| Old addresses `$slug/supplier`, `$slug/split` without `kind=priority`, `merge` | redirect in `beforeLoad` | none |

## Findings by rule

- FS01. The row menu, the detail menu, the item row button, and each panel check `poPermission(category, "write")`. The panel also refuses a PO that is
  not a `DRAFT`. These checks are UX only. The backend was called directly in the QA run: a read-only user gets 403, a LOCAL buyer gets 403 for an
  IMPORT supplier, and a hidden destination answers 404.
- FS02, FA07. The panels keep their state in React. Nothing new goes to Web Storage.
- FS04. The redirects go to fixed routes with the slug as a route param. They read no `next` value and drop the old search.
- FS03. No `dangerouslySetInnerHTML`. Item names, supplier names, notes, and draft labels render as text.
- FS06. An unknown error shows a fixed Indonesian text. No `console.*` call is new.
- FS09. The write sends slugs, quantities, versions, the destination, and the note. It sends no price, no total, and no Priority. The strict schema
  refuses them (AB2).
- FS10, FS12. One key per panel open. While an answer is lost, the form is read-only and the resend sends the first key and body. A close asks first.
- FS11. The selection of both panels left the URL. The URL holds the tab, filters, and slugs only.
- FF08. The merge keeps its confirm dialog. A close with changes asks "Buang perubahan?".

## Coverage (owasp.md)

- Idempotency: not found. Checked: `use.supplier-change.test.tsx`, `use.merge.test.tsx`, `move-panel.test.tsx` (same key and body on "Kirim Ulang"); the QA run lost an answer after the commit, and the resend made one move.
- Race conditions: not found. Checked: the body holds the version of the draft and of the destination; a stale version shows "Muat Ulang" (409).
- N+1: not found. The merge panel reads 2 to 10 chosen drafts, one read per draft, as before. No call runs per row of a list.
- A01 Access control / API1 / API5 / API7: not found. See FS01. No URL comes from a user.
- A02 Misconfiguration / API8: n/a. No environment or header change.
- A03 Supply chain: n/a. No dependency change.
- A04 Cryptography: n/a. No token or secret code.
- A05 Injection: not found. React escapes each value. No HTML builder changes.
- A06 Insecure design / API6: not found. AB1–AB7 were run against the API.
- A07 Authentication / API2: n/a. No session code changes.
- A08 Data integrity: not found. Totals in the panel come from the preview and are display only.
- A09 Logging and alerting: n/a. The backend owns the activity log.
- A10 Exceptional conditions: not found. The QA run covered a failed draft read, a failed preview, a lost answer, and a stale version.
- API3 Object properties: not found. The service parses the write answer with the shared schema.
- API4 Resource consumption: not found. The preview waits 300 ms and keeps the last answer only.
- API9 Inventory: not found. Three page addresses became redirects. No route is new.
- API10 Third-party APIs: n/a.
