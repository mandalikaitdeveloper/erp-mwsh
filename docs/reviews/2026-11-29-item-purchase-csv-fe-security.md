# Frontend security evidence — item purchase csv (S2B)

Skill: frontend-security-review
Scope: apps/web/src/features/item, apps/web/src/lib/utils/print-report.ts (print sink, read only)
Outcome: checkpoint
Findings: none. No open high, medium, or low finding in `git diff 86f84dcd6..015b80ee7 -- apps/web/`.
Remediation: not needed for this track. Three checks belong to the backend merge (see "Verify after merge").
Re-review: head 015b80ee7 read again in this launch. No fix applied. Grep of the added lines of `git diff 86f84dcd6..015b80ee7 -- apps/web/` for `import.meta.env`, `localStorage`, `sessionStorage`, `document.cookie`, `dangerouslySetInnerHTML`, `innerHTML`, `document.write`, `window.open`, `href=`, `src=`, `fetch(`, `console.`, `eval(`, `new Function`, `window.location`, `navigate(`, `idempotency`, `VITE_`, and `?key=`: no hit. `bun run check:security` is not run here; the orchestrator runs it.

## Skill and sources read

- `.agents/skills/frontend-security-review/SKILL.md`, in full. The skill has no `references/` folder.
- `.agents/skills/frontend-dev-flow/references/rules.md`: rows FS01–FS12, FA02, FA03, FA07, FD03, FD09, FF05, FF07, FF08.
- `.agents/skills/backend-dev-flow/references/rules/owasp.md`: the report block.
- `docs/modules/item/purchase-csv/README.md` (AB1–AB7), `ui.md`, `api.md`.
- `docs/reviews/2026-11-29-warehouse-ux-flow-slice-2-fe-security.md` (format, read only).

## Checklist results

1. Authorization (FS01): Section result: pass. The diff adds no route, screen, sidebar entry, or permission key. The three UI layers are unchanged.
2. Tokens and session (FS02, FA07): Section result: pass. No token, cookie, or Web Storage use is added. No server-side store write is added.
3. Transport and auth errors (FS07, FS08, FD03): Section result: pass. No service or transport code changes.
4. Env and bundle (FS05): Section result: pass. No `import.meta.env` and no new `VITE_*` value. `apps/web/.env.example` is not in the diff.
5. Rendering untrusted content (FS03): Section result: pass. See "Print and preview".
6. Redirects (FS04): Section result: pass. No navigation or redirect code changes.
7. Errors (FS06): Section result: pass. The server text in the import error column is shown as React text.
8. Client trust and integrity (FF05, FS09, FS10, FS11, FS12): Section result: pass. See "Client trust". The import URLs carry no personal data.
9. Uploads and downloads: Section result: pass. `import-upload-section.tsx` adds a helper paragraph only. The upload path is unchanged.
10. Dependencies: Section result: pass. No `package.json` or lockfile change.

## Print and preview (FS03)

- [Certain] Print cells are escaped. `apps/web/src/features/item/item-print.ts:6-8` maps boolean cells to the strings "Ya" and "Tidak". It then passes the rows to `renderCanonicalPrintHtml`.
- [Certain] `apps/web/src/lib/utils/print-report.ts:58` passes every cell value through `escapeHtml`. The title and subtitle are escaped at lines 69 and 231–232.
- [Certain] The boolean mapping cannot bypass `escapeHtml`. The mapped string still goes through the same sink. The mapping is applied before the sink, not in place of it.
- [Certain] The print sink for FG and RM is `apps/web/src/features/item/fg/use.fg.ts:194` and `apps/web/src/features/item/rm/use.rm.ts:170`. The window receives the output through `popup.document.write` in `apps/web/src/lib/utils/table-report.ts:31`. No other HTML path is added.
- [Certain] `apps/web/src/test/item/report/item-print.test.ts:16` asserts the escaped form of `<b>x</b> & "y"`.
- [Certain] The import preview column "Kode Supplier" is `apps/web/src/features/item/import/components/import-preview-section.tsx:29`. It renders `row.original.supplier_code` as React text. Row errors at line 41 are rendered as text too.
- [Certain] No `dangerouslySetInnerHTML`, `innerHTML`, `eval`, or `new Function` appears in the added lines.

## Client trust (FF05, FS09, FS10)

- [Certain] The Utama rule in the form is UX only. `apps/web/src/features/item/item-supplier-form.ts:93-96` and the disabled switch in `item-supplier-card.tsx` do not protect data.
- [Certain] The server refuses the same list. `packages/shared/src/item/item-supplier.schema.ts:39` refines `RequestItemSuppliersSchema` with `ITEM_PREFERRED_REQUIRED_MESSAGE`. `packages/shared/src/item/item.schema.ts` uses this schema. This matches AC16.
- [Certain] `is_preferred` is form data, not an authority. The server computes nothing from it that grants access.
- [Certain] No schema in `packages/shared/src/item/` or `apps/web/src/features/item/` has an `idempotency_key`. FS10 does not apply to this diff.
- [Likely] The import execute button is disabled while the mutation is pending (`import-execute-section.tsx:49`). This code is unchanged by the diff. Its server-side guard is not in this branch. See V3.

## Verify after merge

These checks need the backend track. The backend commits are not in this branch: `git log 86f84dcd6..HEAD` shows only fe commits, and `apps/api/src/modules/application/item/import/` has no `supplier_code`.

- V1: The preview field `supplier_code` must hold the file cell value only. It must not hold a stored supplier code of a supplier the actor cannot read. This is AB2 and AB7 of `docs/modules/item/purchase-csv/README.md`. [Guessing] until the backend merge.
- V2: The item save route and the import routes call `requirePerm` with the keys in `api.md`, and the save route validates with `RequestItemSuppliersSchema`. [Likely] from the shared schema; the route is not in this branch.
- V3: The import execute job does not create a second job for the same `import_id` after a lost answer. The server import state must guard this, because the request has no `idempotency_key`. This is not a finding of the diff. [Guessing].

## Coverage (owasp.md)

- Idempotency: n/a in this diff. No item request schema carries `idempotency_key`. Import execute is unchanged; the server guard is verify item V3.
- Race conditions: n/a in this diff. AB3 is a server race (BR15). It is verify after merge.
- N+1: no new API call and no loop over rows that calls the API. No service test changes its call list.
- A01 Access control / API1 / API5 / API7: no new route, screen, permission key, or URL. The `next` redirect path is unchanged.
- A02 Misconfiguration / API8: no header, CSP, or config change. The known gap (no CSP in `apps/web`, FS08) is unchanged.
- A03 Supply chain: no dependency change.
- A04 Cryptography: no token or key change.
- A05 Injection: print cells escaped by `escapeHtml`; preview cells rendered as text. CSV formula escaping (S06) is server side and is verify item V1 for the export.
- A06 Insecure design / API6: AB1–AB7 are server controls. The client adds no authority.
- A07 Authentication / API2: no change.
- A08 Data integrity: no client write path is added. The server refine is in the shared contract.
- A09 Logging and alerting: no logging change.
- A10 Exceptional conditions: server error text is shown as text. No stack trace is rendered.
- API3 Object properties: `is_preferred` is data. The server checks the one-preferred rule (`item-supplier.schema.ts:39`).
- API4 Resource consumption: no new call, no new list.
- API9 Inventory: no new route.
- API10 Third-party APIs: none in this diff.

## Checked, no issue

- Print path: boolean mapping, escaping at the single sink, escape test present.
- Import preview: supplier code and row errors are plain text.
- Form: UX-only Utama rule; the server contract refines the same rule.
- URLs: no new search param, path segment, or query key.
- Environment: no new `VITE_*` value; no `import.meta.env` added.
- Storage: no `localStorage`, `sessionStorage`, or cookie use added.
- Dependencies: none changed.

Status: PASS
