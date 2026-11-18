# Purchase Order Tracking — design review 1

Reviewed commit: `b04ba1d11b088f25a3921313797a07cedccdb861`
Reviewer: Claude Code `opus`, effort `high`
Scope: full tracking design

Verdict: REVISE

The design keeps the Ready decisions. It covers BR1–BR30 and AC1–AC42 and uses the two-grant authorization model from Q4 and Q6. Five medium findings block approval. Each one is an undefined rule where a reasonable implementation would break an AC or behave wrongly.

## Medium

**M1. The order of the replay check and the revision check is unclear.** `flow.md:36`
- **Observed:** The sentence lists the checks in this order: category, PO status, child ownership, revision, quantity, commit. Only after that does it say "Resolve a matching replay before applying the command again." `api.md:27` requires a replay to return the first committed result.
- **Impact:** **[Likely]** An implementer may follow the sentence order. Then a retried PATCH or PUT fails with 409 `STALE_VERSION`, because the first commit already raised the revision. A retry after cancellation fails with the lifecycle 409. Either way S11 and AB1 fail.
- **Fix:** State the order explicitly:
  1. Lock the PO.
  2. Check category scope (404 if out of scope).
  3. Look up the command key.
  4. On a match, compare the request hash and return the stored result.
  5. Only otherwise, check status, revision and quantity.

**M2. There is no rule for when shipment data counts as unavailable.** `data.md:32-33`, `ui.md:42`
- **Observed:** Remaining to ship is calculated only "once shipment data is recorded". Rows with "no shipment facts" are unavailable. `ui.md:42` refers to "old POs", but no rollout cutoff or marker exists.
- **Impact:** A new ORDERED PO with no shipment yet would show Dikirim and Sisa Kirim as unavailable. It should show 0 and the net ordered quantity. That conflicts with AC40 and BR28 on fresh POs. Q14 and BR26 label unavailable data only for old history.
- **Fix:** Define one rule. Example: an active PO with no shipments shows shipped 0 and remaining equal to net ordered. Only a RECEIVED or CANCELLED PO with no tracking rows shows unavailable. An alternative is to store a rollout date and compare it with `ordered_at`.

**M3. The "ERP business calendar" does not exist and conflicts with AC31.** `data.md:35`
- **Observed:** No business-calendar or holiday concept exists. The only matches in `apps/api/src` are in the exchange-rate worker. `product-context.md` has none either. AC31 expects 10 January → 12 January to give two days overdue. 10 January 2026 is a Saturday.
- **Impact:** **[Certain]** If "business calendar" is read as working days, AC31 gives 0 or 1 day. The term cannot be implemented as written.
- **Fix:** Use calendar days on the Asia/Jakarta date. The existing `jakartaDay` in `purchase-order.shared.ts:749` provides it.

**M4. The follow-up and overdue flags apply to history, including read-only cancelled POs.** `data.md:36`, `ui.md:29`
- **Observed:** The follow-up flag is raised for any overdue shipment, current blocker or over-shipment. The status of the PO is not considered. A CANCELLED PO is read-only (BR23), and the History tab shows the same column.
- **Impact:** A cancelled PO can have a shipment that has passed its ETA without an arrival date. It then shows "Perlu Tindak Lanjut" permanently, and nobody can clear it. A RECEIVED PO without an arrival date also stays flagged after QC has received the goods. The flag stops showing what actually needs work.
- **Fix:** Calculate follow-up and overdue only for ORDERED and PARTIALLY_RECEIVED POs. In history, show the recorded facts without the follow-up flag.

**M5. The list query contract and the per-endpoint errors are missing.** `api.md:9`, `api.md:7-16`, `ui.md:22`
- **Observed:** The module template (`.agents/skills/module-documentation/templates/api.md:8-20`) requires an Errors column and a List query table. `api.md` has neither. Several things are undefined:
  - the params for tab, category, status, search, page and take;
  - the sort order and stable tie-break (D05, D10);
  - the paging params for `/shipments` and `/changes`;
  - which status values each tab accepts. `ui.md:22` says "apply the status filter to the current tab", so it is unclear whether `status=CANCELLED` on the Active tab returns 400 or an empty page.
- **Impact:** The URL state of the frontend and the shared Zod query cannot be locked consistently. The contract task comes first and has no specification to follow.
- **Fix:** Add a List query table. Example: `tab` = active|history; `status` limited to the statuses of that tab, otherwise 400; `category`; `search` (PO number, bounded); `page` and `take` with a max; a fixed sort such as `po_date desc, id`. Add the same table for the two child lists. Add the Errors column per the template.

## Low

- **L1** `api.md:20-21`: "Use the existing PO category resolver" points to `assertPurchaseOrderPermission`, which throws 403 (`purchase-order.shared.ts:87-95`). The doc requires 404 for an inaccessible PO (S05). **Fix:** name `derivePurchaseOrderCategory` and `supplierCategoryWhere`, and map a category miss to 404.
- **L2** `data.md:21`: "Include cancelled quantity in the net ordered quantity" can be read as adding it. **Fix:** "Net ordered = ordered_qty − cancelled_qty", which matches `purchase.coverage.shared.ts:45`.
- **L3** `ui.md:63` and `flow.md:20` disagree on when the over-shipment reason is required. The UI requires it whenever the resulting quantity exceeds net ordered. The flow requires it only when the confirmed quantity changes. After an amendment lowers the quantity (AB3), the UI rule would force an over-shipment reason for an edit that only changes the arrival date. **Fix:** use the `flow.md` rule in `ui.md`.
- **L4** `flow.md:9-13`: The state diagram shows only "reversal reopens". **[Likely]** An amendment that raises the quantity on a RECEIVED PO also reopens it, because `MUTABLE_ORDERED_PO_STATUSES` includes RECEIVED (`purchase-order.shared.ts:21-25`). Cancelling the remainder after a partial receipt also produces RECEIVED (`purchase.coverage.utils.ts:44-45`). **Fix:** label the transitions "status recomputed from coverage (receipt, reversal, amend, cancel)".
- **L5** `data.md:25`: "One command key per PO" differs from the existing pattern, which scopes keys by PO, action and actor (`schema.prisma:1518-1519`). The doc also does not say whether one command writes one journal row. If one command writes several rows (shipment plus allocations), the unique key breaks. **Fix:** state one journal row per command, and set the scope to PO + actor, or justify scoping by PO only.
- **L6** `api.md:10`, `api.md:29`: The response for `GET /:poSlug` on a DRAFT or PENDING_APPROVAL PO is not defined. **Fix:** return 404 for a PO that is not eligible, and 409 for a write against it, which AC2 already covers.
- **L7** `flow.md:36`: The doc reuses `lockPurchaseOrder`, but does not say whether tracking writes change `purchase_orders.version`. If they do, PO amend and cancel screens get false stale conflicts. **Fix:** state that tracking writes leave `purchase_orders.version` unchanged.
- **L8** `README.md:13` says "ERP supports all three categories with separate permissions". The design registers two global keys and takes category scope from PO read (BR6, BR11). The design matches the BRs, but the wording suggests a key per category. **Fix:** rephrase it as "category scope comes from the PO category read grants".
- **L9** `README.md:212`: J02 covers enqueuing a job after commit, not applying writes in the request transaction. **Fix:** cite D14 or S11, or mark J02 "N/A, no job".

## Checks that passed

- **Authorization:** `requirePerm` bypasses checks for the system position (`permission.ts:12`), which matches `ui.md:89`. The tracking read gate also covers existing PO responses and exports (`api.md:22`). AC17 and AB5 are covered.
- **Receipt quantity:** QC receive posts `purchase_receipt_items` (`incoming.service.ts:811`, `:840`). Supplier coverage is therefore the correct source for physical receipt, which fits BR4 and AC14.
- **Category:** It is derived from the supplier and can be filtered with `supplierCategoryWhere`, so scope can be applied before counting and paging.
- **Retention:** Issued PO Items are never hard-deleted; only drafts use `replaceDraft` and `deleteDraft`. FK Restrict on tracking rows therefore does not break existing flows.

## Dispositions

| Finding | Decision | Resolution |
| --- | --- | --- |
| M1 | Accept | Specify scope, actor-bound replay and hash checks before lifecycle and revision checks in `flow.md`. |
| M2 | Accept | Define a zero baseline for active POs and an unavailable state for history without shipment records in `data.md`. |
| M3 | Accept | Use Jakarta calendar days and the existing `jakartaDay` helper in `data.md`. |
| M4 | Accept | Limit actionable follow-up to active POs. Retain historical facts and quantity discrepancies. |
| M5 | Accept | Define list params, stable paging and endpoint errors in `api.md`. Match tab transitions in `ui.md`. |
| L1 | Accept | Name the category helpers and define route-grant and row-scope error boundaries. |
| L2 | Accept | State ordered quantity minus cancelled quantity. |
| L3 | Accept | Require an over-shipment reason for new or modified confirmed quantities that exceed net ordered. |
| L4 | Accept | Label the lifecycle transitions by recomputed PO status. |
| L5 | Accept | Store one journal row per command and scope the key by PO and effective actor. |
| L6 | Accept | Define 404 for ineligible reads and 409 for writes disallowed by lifecycle. |
| L7 | Accept | Use tracking revisions and leave PO revision increments to PO-owned changes. |
| L8 | Accept | Clarify that PO category read grants provide scope. |
| L9 | Accept | Cite D03 for transactional writes. |

Candidate lesson: test an idempotent replay after the first write increments the resource revision.
