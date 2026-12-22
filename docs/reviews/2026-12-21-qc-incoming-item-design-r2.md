# QC Incoming item names — design-r2

Reviewed SHA: fb4b30522

Reviewer: claude:opus, high, Orca dispatch ctx_628f64348ca2

Verdict: APPROVED
Summary: DESIGN round 2, delta 535960eac..fb4b30522 on docs/modules/qc/incoming-item/ (author Codex, tier Full). The fixes for all eight r1 findings are present, and the two r1 medium findings (F1 stable keys, F2 query cost at take 500) are closed. The delta adds no high or medium defect. Five low findings follow. The user-approved scope still holds: up to three names after Supplier, a +N lainnya popover with all names, and no item search.

r1 fix check:
- F1 fixed: api.md:20-24 item_previews with Incoming item slug and display name pairs; SOP FT08 row (README.md:50); ui.md:51 keys entries by item slug. The item slug already reaches detail (incoming-read.shared.ts:265), so API3 is unchanged.
- F2 fixed: data.md:31-39 adds one tagged query with one text array parameter, which matches loadSupplierCoverageForItems (purchase.coverage.shared.ts:268-270, poi.id = ANY(...::text[])). PurchaseOrderItem.id is a single-column text primary key (schema.prisma:1977), so the cast is correct. EXPLAIN plus timing at take 500 is required. The SOP D04/D09 and D10 rows cite ADR 0026 and L132. flow.md:18-21 shows the opt step.
- F3 fixed: BR2, AC3 and Clarifications say "by default". ui.md:50 cites data.tsx:346-353, and the code confirms that columns without a saved position are appended. See L4.
- F4 fixed: README.md:132.
- F5 fixed: ui.md:41,43 no longer cite AC10-AC12. README keeps "-" for them.
- F6 fixed: Status planned, Purpose, Open questions, the AB3/AB4 note (matches templates/README.md:65-72), and the ARC part B self-review line. See L5.
- F7 fixed: ui.md:51 sets a 44 px touch target.
- F8 fixed: README.md:36 lists the three typed callers (the line refs match: API incoming.service.ts:159, web incoming.service.ts:27-30, incoming-list-table.tsx:10). api.md:22-24 names ResponseQCIncomingListRowSchema and ResponseQCIncomingListRowDTO.

Findings:
- id: F1
  severity: low
  rule: BR1, A10
  path: docs/modules/qc/incoming-item/data.md:26, data.md:36-37
  evidence: The detail name is "item.po_item.rm_name_snapshot || item.po_item.rm.name" (incoming-read.shared.ts:269), and rm_name_snapshot is non-null (schema.prisma:1982). The JS || falls back on an empty string. A natural raw SQL COALESCE(poi.rm_name_snapshot, rm.name) does not, so an empty snapshot gives "" in the list and the RM name in detail, which breaks BR1 and AC2. data.md:37 also says "Never skip a missing mapping silently" but does not say what happens: an internal error (500) or a dash with a logged warning. The FK is onDelete Restrict (schema.prisma:3377), so a miss is a broken invariant. Either reading changes the test.
  fix: State the SQL fallback as COALESCE(NULLIF(poi.rm_name_snapshot, ''), rm.name). Use a plain join to the RM, with no deleted_at filter, the same as detail. Name the result of a missing mapping (for example, throw an internal error), and add one service case for it.

- id: F2
  severity: low
  rule: H06, contract lock (flow 6.2)
  path: docs/modules/qc/incoming-item/api.md:23
  evidence: "an ordered array of Incoming item slug and display name pairs" does not name the element keys. A reader can read it as { slug, name }, { item_slug, rm_name }, or a tuple. The contract lock freezes this shape.
  fix: Write the element shape, for example item_previews?: Array<{ slug: string; name: string }>.

- id: F3
  severity: low
  rule: - (consistency between module doc files)
  path: docs/modules/qc/incoming-item/flow.md:16, api.md:30, README.md:37
  evidence: flow.md:16 still says the page read reads "with item name sources", and api.md:30 still says "Use the existing relations". Under the new design the page read selects only the item slug and the PO item ID (data.md:25), and a separate query resolves the names (data.md:31-36). README.md:37 says that ADR 0026 section 3 "limits page queries at 500 rows". For QC incoming, ADR 0026 section 3 (0026-paged-list-take-500.md:58) says that the list loads only list fields and that page po_item_id values go through one array parameter. L132 is cited in the SOP row but not in Codebase findings, which the r1 fix asked for.
  fix: Change flow.md:16 to "Read scoped page with item slugs and PO item IDs". Point api.md:30 to "data.md → Page cost". Paraphrase ADR 0026 section 3 correctly and add L132 to Codebase findings.

- id: F4
  severity: low
  rule: - (testable criteria; user-set requirement)
  path: docs/modules/qc/incoming-item/README.md:69, README.md:83, README.md:133
  evidence: The r1 disposition says "cover existing custom orders without resetting preferences". No AC or QA case covers a reader with a saved column order, which gets Item last (data.tsx:346-353). The Clarification source is "shared table behavior", not the user, but the user set the position "after Supplier".
  fix: Add an AC: given a saved custom column order, Item is appended and the saved order is kept. Mark the "by default" narrowing as confirmed by the user, or record it for the user at the start bundle.

- id: F5
  severity: low
  rule: module-documentation templates/README.md:3,6
  path: docs/modules/qc/incoming-item/README.md:4
  evidence: The Plans line points to docs/plans/2026-12-21-qc-incoming-item.md. That file does not exist at fb4b30522 (ls docs/plans). Also, README.md:129-133 has a blank line that splits the Clarifications list in two.
  fix: Keep the line only when feature-plan creates the plan, or keep "(pending approval)" and check it at the plan stage. Remove the blank line.

Coverage: .agents/prompt-review.md; r1 review and dispositions; the full delta (/tmp/qc-incoming-item/review-fb4b30522.diff, which is the same as git diff 535960eac..HEAD for the module folder); README.md sections Abuse cases through Open questions; grep of item_names, item_previews and names in all five module files (no stale item_names is left). Delta claims checked against the code: incoming-read.shared.ts:42-58 (list select: items have no slug or orderBy today, as data.md:25-26 plans), 247-270 (detail name fallback and item slug), 305-307 (coverageFor); incoming.service.ts:159-190; purchase.coverage.shared.ts:262-271; schema.prisma:1976-1984, 3358-3386; data.tsx:340-353; web incoming.service.ts:20-30; incoming-list-table.tsx:8-12; ADR 0026 section 3; backend rules D04, D09, D10; frontend rule FT08; and the module-documentation README template (header, Abuse cases).
OWASP (delta only; r1 coverage stays otherwise): Idempotency n/a (read only). Race conditions n/a (no write). N+1 not found (one fixed extra query per non-empty page, data.md:34). A01/API1/API5: not found. IDs come only from the authorized page (data.md:36). A05 Injection: not found. A tagged template with one bound array is required (D04). API3: not found. Only the item slug, which detail already shows, plus the name. API4: addressed. There is one bound array and an EXPLAIN and timing at take 500. A10: see F1. Other rows: unchanged from r1.

Limitations: A read-only, delta-only review. No tests, gates, EXPLAIN or database queries were run. Unchanged content was not re-reviewed. No plan exists at the DESIGN stage. Whether development data holds empty rm_name_snapshot values (F1) was not checked.


## Dispositions

- F1 accepted. T7 and N1 define the empty snapshot fallback, soft-deleted reference and missing mapping cases.
- F2 accepted. T5 names both preview properties.
- F3 accepted as a wording risk. N4 specifies the batched name query after the scoped page. Align descriptions at T14.
- F4 accepted. T16 checks saved column order under N3. Disclose it at the start bundle.
- F5 accepted. The plan now exists. Normalize spacing with the T14 status update.
