# QC Incoming item names — design-r1

Reviewed SHA: 535960eac

Reviewer: claude:opus, high, Orca dispatch ctx_209e4c4238b8

Verdict: REVISE
Summary: DESIGN review, round 1, of docs/modules/qc/incoming-item/ at 535960eac (author Codex, tier Full). The design matches the approved user scope: up to three names after Supplier, a +N lainnya popover with all names, and no item search. Most codebase claims check out against the code. Two medium findings stay open. First, the names-only contract has no stable per-name key, so the UI must use index keys, which FT08 forbids. Second, the query cost at take 500 (ADR 0026 section 3, L132) is not addressed. There are six low findings.

Findings:
- id: F1
  severity: medium
  rule: FT08 (frontend rules.md:67), H06
  path: docs/modules/qc/incoming-item/api.md:23, api.md:29, data.md:27
  evidence: The contract returns item_names as an array of plain strings, with "Return no new identifiers" (api.md:29). data.md:27 keeps separate items with equal display names, so duplicate strings are valid data. The preview and the popover ordered list then have no stable data id for React keys. A name key collides on duplicates, and FT08 says "Never the array index for data rows". This is a contract decision that the contract lock will freeze, so settle it now.
  fix: Choose one and record it in SOP decisions with its rule ID. (a) Return items as { slug, name } per Incoming item. The item slug already reaches the same reader in the detail response (incoming-read.shared.ts:260), so it exposes nothing new under API3. Update the "no new identifiers" sentence. (b) Keep strings and record an explicit FT08 exception: a static, read-only list that never reorders, keyed by position. Option (a) is the safer default.

- id: F2
  severity: medium
  rule: D10, ADR 0026 section 3, L132, OWASP API4
  path: docs/modules/qc/incoming-item/data.md:25-29, README.md:42 (SOP D09 row)
  evidence: ADR 0026 section 3 (docs/architecture/0026-paged-list-take-500.md:58) limits the QC incoming list read at take 500 to the list fields. It also requires the page po_item_id values to pass as one array parameter (L132). The design adds a nested select QCIncoming -> items -> po_item -> rm to incomingListSelect. The po_item relation is a three-column composite key [po_item_id, po_id, rm_id] (schema.prisma:3376). One Incoming can hold up to 100 items (incoming.schema.ts:260, max 100), so one page can carry up to 50,000 PO item tuples. [Likely] With no relationJoins preview feature (schema.prisma:4), Prisma loads the nested relation as separate queries whose filters grow with the parent count. That is the L132 class that ADR 0026 warns about. The docs do not cite ADR 0026 and plan no cost check. The D09 row covers N+1 only, not the size of each batched query.
  fix: Add ADR 0026 section 3 and L132 to Codebase findings and SOP decisions (D10). Decide one approach. (a) Keep the nested select and require EXPLAIN plus a timing at take 500 with many items as a plan Verification. (b) Read the names in one batched query keyed by the unique PurchaseOrderItem id with id = ANY(ids::text[]). Reuse the po_item_id set that coverageFor already collects (incoming-read.shared.ts:305-307). Keep the query count per request fixed.

- id: F3
  severity: low
  rule: -
  path: docs/modules/qc/incoming-item/README.md:61 (BR2), README.md:75 (AC3), ui.md:48-49
  evidence: BR2 and AC3 say the names appear "after Supplier". ui.md:49 and data.tsx:346-353 append a new column after the saved order, and DataTable has enableReorder = true by default (data.tsx:122). A reader who once reordered the columns sees Item at the end, after Sisa Supplier. That breaks BR2 for that reader. The requirement can be read two ways.
  fix: Either state in BR2 and AC3 that a saved custom order places Item last, with a QA case for it, or decide to insert the new column after supplier in a saved order. Confirm the choice with the user, because the user asked for the position.

- id: F4
  severity: low
  rule: -
  path: docs/modules/qc/incoming-item/README.md:60 (BR1), data.md:26
  evidence: "First three" uses the detail order created_at then id (incoming-read.shared.ts:64). One arrival writes all its items with one createMany (incoming-arrival.shared.ts:326). [Likely] The rows then share one created_at, so the UUID id decides the order. The preview then shows three arbitrary items, not the PO line order. It matches detail, but nobody told the user what "first" means.
  fix: Add a Clarifications entry: "first" means the detail order, which is the same on both screens. Or ask the user whether the PO line order is wanted. That would change the detail order too and needs its own decision.

- id: F5
  severity: low
  rule: module-documentation (Screen per AC, feature-design step 3.4)
  path: docs/modules/qc/incoming-item/README.md:82-84 vs ui.md:41, ui.md:43
  evidence: README sets the Screen of AC10, AC11 and AC12 to "-" (non-UI). ui.md maps AC10 and AC11 to the "Item after Supplier" element and AC12 to the "Search, status, pager" element. The two files disagree on whether these criteria have a screen.
  fix: Set the Screen to /qc/incoming for the criteria that the list shows, or remove them from the ui.md AC cells. Make both files agree.

- id: F6
  severity: low
  rule: module-documentation templates/README.md
  path: docs/modules/qc/incoming-item/README.md:3-5, README.md:91-95
  evidence: The template header is "Status: planned (<plan path>) | implemented" plus a "Plans:" line (templates/README.md:3-6). This README uses "Status: ready", a PRD status, and has no Plans line. The "## Purpose" and "## Open questions" sections are missing; README.md:126 holds the "No open questions" note instead. The abuse IDs skip AB3. The design-stage ARC self-review (feature-design step 6 part B) has no record, while the SA hand-off has one.
  fix: Set "Status: planned" and add the Plans line when feature-plan creates the plan. Add Purpose and Open questions (or "none"). Renumber or note the AB gap. Record the ARC part B self-review result next to the SA hand-off.

- id: F7
  severity: low
  rule: DESIGN.md content density (DESIGN.md:835), FU05
  path: docs/modules/qc/incoming-item/ui.md:50, ui.md:71
  evidence: The +N lainnya trigger is a link-style Button inside a compact row. DESIGN.md:835 requires touch targets of 44px or more on touch devices. The cited reference popover sets max-sm:min-h-11 on its trigger (incoming-sampling-plan.tsx:46), but ui.md says only "Support click, tap" and gives no size.
  fix: State the 44px touch target on small screens for the trigger, like the reference component.

- id: F8
  severity: low
  rule: discovery.md section 5 (Affected callers), FT02, FT09
  path: docs/modules/qc/incoming-item/README.md:28-30, api.md:22-24
  evidence: The list row type changes, but Codebase findings do not list the typed callers that must change. Those are the service signature PaginatedResponse<ResponseQCIncomingDTO, ...> (incoming.service.ts:159), the web service return type (apps/web/src/features/qc/incoming/incoming.service.ts:27-29), and the table Row = ResponseQCIncomingDTO (incoming-list-table.tsx:10). api.md names only ResponseQCIncomingListDTO and no row schema or DTO. Readers must then derive ResponseQCIncomingListDTO["items"][number] ad hoc.
  fix: Name one exported row schema and DTO in api.md, for example ResponseQCIncomingListRowSchema and its DTO. List the three typed callers above under Affected.

Coverage: AGENTS.md, CLAUDE.md, docs/product-context.md (identity, vocabulary, QC Incoming at line 179). All five module files: README.md, data.md, api.md, flow.md, ui.md. docs/modules/README.md row and docs/prd/README.md:130. .agents/prompt-review.md, feature-design SKILL steps 3-7, module-documentation SKILL and the README and ui templates. Every Codebase findings claim was checked against the code:
- API: incoming.route.ts:67, incoming.service.ts:159-190, and incoming-read.shared.ts:28-109, 142-202, 247-316.
- Arrival and schema: incoming-arrival.shared.ts:320-330, and schema.prisma:3358-3386 plus rm_name_snapshot (non-null) at line 1982.
- Contract and tests: packages/shared incoming.schema.ts:260, 535-615 (not strict, so H06 holds for the additive key), and incoming.service.test.ts:210-221.
- Web: incoming.service.ts:20-30, qc-response.ts, incoming.queries.ts, lib/query.ts:15 (15-minute staleTime), incoming-list-table.tsx, components/index.tsx:19-72, route index.tsx:1-22, data.tsx:122, 340-353, incoming-sampling-plan.tsx:44-69, po-qc-coverage.tsx:17, issue-dialog.tsx:112, and use.incoming.ts:31.
- References: permissions.ts:189, ADR 0026 section 3, L132, and DESIGN.md:835.
- Rule rows: S05, D09, D10, D11, H06, S09, FT02, FT08, FT09, FD04, FU01 and FU05.
- DESIGN checks: the Consumer rule holds (the one GET is consumed by the Item element and the list). Every Elements data name has a source in api.md (item_names) or the existing schema. The permission matrix has no empty cell. Every AC has a Screen or "-". All six BRs map to ACs. The user-approved scope (three names after Supplier, the +N lainnya popover with all names, no item search) appears in BR2-BR4, Clarifications and AC12.

### Coverage (owasp.md)
- Idempotency: n/a. A read-only GET; no stock, money or document write (flow.md:37).
- Race conditions: n/a. No write and no check-then-act. The list and the count run in a Promise.all without a shared snapshot, as today (incoming.service.ts:183-188), and the design does not change that.
- N+1: not found as N+1. The design forbids per-row and per-popover requests (api.md:30, data.md:29). The size of each batched query at take 500 is F2.
- A01 Access control / API1 / API5 / API7: not found. requirePerm(qc.incomingRead) at incoming.route.ts:67. The category predicate covers the page and the total (incoming.service.ts:161-164, 182). AC10 and AB4 cover the cross-scope read. AB1 and AB2 cover 401 and 403. No SSRF surface (API7 n/a).
- A02 Misconfiguration / API8: n/a. No config, CORS or header change.
- A03 Supply chain: n/a. No new dependency (Radix Popover already in use).
- A04 Cryptography: n/a. No secrets or tokens are touched.
- A05 Injection: not found. No raw SQL is planned; names are excluded from search, sort and filters (api.md:14). If F2 option (b) uses raw SQL, it must use a tagged template with an array parameter. React escapes the names it renders.
- A06 Insecure design / API6: not found. A read only; no business flow can be abused.
- A07 Authentication / API2: not found. The existing authenticate path and the 401 case AB1.
- A08 Data integrity: n/a. No write. The names come from the PO snapshot, not from client input.
- A09 Logging and alerting: n/a. A GET writes no activity log under the rule (mutations only).
- A10 Exceptional conditions: not found. A contract fault becomes a 502 through parseQCResponse. An empty or absent list renders as a dash (ui.md:90).
- API3 Object properties: not found. Names only; full items, lots, timeline and attachments stay absent (api.md:29, AC11). The names are already visible to the same reader in detail. If F1 option (a) is chosen, the item slug is also already in detail.
- API4 Resource consumption: found as F2 (take 500 times up to 100 items per Incoming). The take cap and the list window are unchanged (api.md:13).
- API9 Inventory: not found. No new endpoint. One additive field is recorded in the api.md Contract changes table. The Postman update belongs to branch-finish.
- API10 Third-party APIs: n/a. No external call.

Limitations: Read-only review; no tests, gates, EXPLAIN or database queries were run. Two claims are labeled [Likely] and are not verified at runtime. One is the Prisma nested-relation query shape without relationJoins (F2). The other is that createMany rows share one created_at (F4). The development data was not read. No plan exists at the DESIGN stage, so task-level verification was not checked. The design-board render was not opened.


## Dispositions

- F1 accepted (BR1, BR4). Use the existing Incoming item slug as a stable key for each name.
- F2 accepted (BR1, BR5). Use one typed array parameter for the page lookup. Verify the query plan at take 500.
- F3 accepted (BR2). Clarify the default order and cover existing custom orders without resetting preferences.
- F4 accepted (BR1). Clarify that the existing detail order defines the preview.
- F5 accepted. Keep AC10–AC12 as API cases. Remove those references from UI elements.
- F6 accepted. Add purpose, status, review note and open questions. Reserve AB4 for scope.
- F7 accepted. Specify the touch target.
- F8 accepted. Record typed callers and the exported shared row schema and DTO.
