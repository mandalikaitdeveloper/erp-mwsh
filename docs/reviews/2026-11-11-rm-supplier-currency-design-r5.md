# DESIGN review r5 — rm-supplier-currency

- Reviewed commit: a05abe902e14304359a07baeacd8ef842c2e1845
- Reviewer: codex-cli 0.167.0, gpt-6-luna, effort medium, read-only
- Author: claude-opus-5-5 (orchestrator)

Verdict: REVISE  
Summary: [Certain] Review r1–r4’s accepted fixes are reflected in the docs. Two integrity gaps remain in the migration and lock protocol; the Codebase findings also omit current frontend callers.

Findings:
- id: F1
  severity: medium
  rule: D01, D14
  path: docs/modules/inventory/rm-supplier-currency/data.md:11
  evidence: The compatibility trigger runs only `BEFORE INSERT` (also lines 45–50). The existing RM writer upserts links and updates `unit_price` on conflict (`apps/api/src/modules/application/inventory/shared/rm-write.shared.ts:67-80`); the import also updates `unit_price` on conflict (`apps/api/src/modules/application/inventory/rm/import/bulk/bulk.upsert.ts:299-311`). An old API instance writing during deployment can therefore overwrite a price on a link whose currency a PO sync already changed. The insert-only AC13 does not cover this update.
  fix: Define deployment sequencing that prevents old API writers from updating links after migration, or specify a compatibility mechanism for legacy updates. Add an acceptance criterion for an old-version conflict update during deployment.
- id: F2
  severity: medium
  rule: D14
  path: docs/modules/inventory/rm-supplier-currency/flow.md:80-82
  evidence: The docs say the RM row lock serializes a new link and that every link writer takes it first. PO amend also writes `supplier_materials`, but locks PO/items and then links without locking the RM row (`apps/api/src/modules/application/purchase/po/amend/amend.service.ts:34-36,136-139`). The writer table at flow.md:77 confirms this path.
  fix: Distinguish link creators from link updaters. State which writers lock the RM row, and define the expected result when an amend races with creation of a missing link.
- id: F3
  severity: low
  rule: -
  path: docs/modules/inventory/rm-supplier-currency/README.md:40-45
  evidence: The affected-caller list omits the RM edit form’s current currency defaults (`apps/web/src/features/inventory/rm/components/form/edit.tsx:36-41,68-74`) and the amend drawer’s supplier-currency sync guard (`apps/web/src/features/purchase/po/components/actions/use-amend-drawer-state.ts:99-114`). BR11 and the UI screen table state the intended behavior, but these existing callers are absent from the inventory.
  fix: Add both callers to Codebase findings and name their required updates: load the link currency into existing RM rows and remove the supplier-currency guard from amend sync.

Coverage: Read AGENTS.md, CLAUDE.md, docs/product-context.md; all five module docs; review rounds r1–r4 and their dispositions; backend and frontend rule catalogs and relevant detail files; searched production code for `supplier_materials`, `supplier.currency`, and `supplier_currency`. Checked the listed Prisma models, RM form/builder/import writers, PO draft/amend/candidate/compare paths, RM readers, forecast readers, shared schemas, and cited PO/RM frontend components. Checked SOP decisions, user decisions, acceptance criteria, abuse cases, D09, D14, and S11.

### Coverage (owasp.md)
- Idempotency: n/a — the design changes master-price writes; it adds no stock, money-posting, or posted-document request.
- Race conditions: found — F1, F2; legacy conflict updates are uncovered, and the documented RM-lock claim does not match the amend writer.
- N+1: not found — D09 specifies batching for `syncSuppliers`; the reviewed readers use relation includes or batched access.
- A01 Access control / API1 / API5 / API7: n/a — no new route, scope, or user-supplied URL.
- A02 Misconfiguration / API8: n/a — no transport or configuration change.
- A03 Supply chain: n/a — no dependency change.
- A04 Cryptography: n/a — no credential or token change.
- A05 Injection: not found — inspected raw SQL uses tagged templates.
- A06 Insecure design / API6: found — F1 leaves legacy update behavior unspecified; F2 overstates the lock protocol.
- A07 Authentication / API2: n/a — no authentication change.
- A08 Data integrity: found — F1 risks pairing a legacy price update with the wrong currency; F2 leaves the missing-link amend race unspecified.
- A09 Logging and alerting: not found — PO mutation activity logging remains required; no alerting behavior changes.
- A10 Exceptional conditions: not found — the existing missing-link error remains specified.
- API3 Object properties: not found — the design uses the shared currency enum and identifies the required request field.
- API4 Resource consumption: n/a — no new endpoint, array, or upload path.
- API9 Inventory: n/a — no public route or integration change.
- API10 Third-party APIs: n/a — no third-party API consumption change.

Limitations: Tidak menjalankan tes atau gate, sesuai instruksi. Implementasi perubahan belum tersedia untuk diperiksa. git mengeluarkan peringatan akses cache macOS saat membaca status repo; commit yang ditinjau cocok dengan `HEAD`.
## Dispositions

- F1: accepted. Only the new version changes a link currency (BR7), so the risk needs an overlap of the old and the new version. New README Rollout step 1: stop the old instances, run `migrate deploy`, then start the new version; no overlap. D01 reason updated. No business rule changed. Not testable by a unit test; the Rollout step is the control.
- F2: accepted. Confirmed: amend locks PO, items, links (`amend.service.ts:34-36`, `:136-139`), never the RM row, and never inserts a link. flow.md now separates creators from updaters and lists the race results, including amend vs a link being created or deleted.
- F3: accepted (low). Added `edit.tsx:36-41` and `use-amend-drawer-state.ts:112-113` to Codebase findings.

Cap reached (5). Next: one fix-only round r6 on `git diff a05abe90..<fix SHA>` (review-loop step 7).
