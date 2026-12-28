# DESIGN review r1 — purchase-payment

- Reviewed commit: 6366278144
- Reviewer: Codex CLI 0.179.0, model gpt-6-luna, effort high (user 2026-12-27 changed from medium; the medium run stopped unread, L557)
- Transport: cli, `codex exec -s read-only` in a detached checkout, CODEX_HOME=~/.codex
- Date: 2026-12-27/28

## Slice pu5-d1-s1

```text
Verdict: REVISE  
Summary: The slice is clear overall, but its infinite-list design conflicts with a mandatory frontend rule. Add the required visible load-more control to each infinite list.

Findings:
- id: S1-F1
  severity: medium
  rule: FU04
  path: docs/modules/purchase/payment/ui.md:117
  evidence: The term-list wireframe specifies only `Memuat... (sentinel)` and says the lists load on scroll (lines 109–117, 252–255). FU04 requires infinite lists to keep a visible “Muat lagi” button.
  fix: Specify a visible `Muat lagi` button for each infinite list, including its loading and exhausted states.

Coverage: Read AGENTS.md, the product-context domain vocabulary, the slice README’s Business rules, Acceptance criteria, Clarifications, and SOP decisions, and all of ui.md. Checked the applicable backend and frontend rule catalogs and the UI rule references cited by this design.
Limitations: I did not run tests or gates, as instructed. I did not review sibling `api.md`, `data.md`, or `flow.md`; they are outside this slice.
```

Disposition S1-F1: Accepted. FU04 requires a visible Muat lagi button on infinite lists.

## Slice pu5-d1-s2

```text
Verdict: REVISE
Summary: The reminder candidate filter excludes terms after seven overdue days. That prevents the documented H+8, H+15, and later reminders.

Findings:
- id: S2-F1
  severity: medium
  rule: BR12, BR14
  path: docs/modules/purchase/payment/flow.md:139-140
  evidence: The candidate filter requires `today - due_date >= -7`, which excludes a term when it is eight days overdue. The stage table at lines 151–154 and BR12 require reminders at H+8, H+15, and every seven days after that. For a term due January 15, the January 23 run therefore cannot create the specified H+8 reminder.
  fix: Change the candidate predicate so it includes all overdue unpaid terms while retaining future terms. Keep paging and stage deduplication intact.

Coverage: Read the full `api.md`, `data.md`, and `flow.md`; checked the README Business rules, Acceptance criteria, SOP decisions, and Clarifications; read AGENTS.md and the product vocabulary; reviewed backend/frontend rule catalogs and DESIGN.md; checked the cited PO status constant, notification helper, and queue configuration.
Limitations: Did not run tests or gates, as requested.
```

Disposition S2-F1: Accepted. flow.md:139-140 predicate excludes terms more than 7 days overdue; BR12 needs H+8, H+15, ...

## Slice pu5-d1-s3

```text
Verdict: APPROVED  
Summary: [Certain] The PU5 notification delta is consistent with the payment rules and the existing notification design. I found no open high or medium design findings.

Findings:
- None.

Coverage: Read all five notification slice files in full; checked the payment README’s Business rules, Acceptance criteria, Clarifications, and SOP decisions; reviewed the relevant backend/frontend rule catalogs and `docs/DESIGN.md`; checked the payment reminder flow, notification helper and read service, and relevant payment schema and migration references.  
Limitations: The PU5 plan is not part of this DESIGN review. I did not run tests or gates, as requested.
```

## Slice pu5-d1-s4

```text
Verdict: REVISE  
Summary: One medium finding remains. The database checks contradict the API contract for idempotent uploads of non-invoice documents.

Findings:
- id: S4-F1
  severity: medium
  rule: D13
  path: docs/modules/purchase/termin-tracking/data.md:190
  evidence: The API requires `idempotency_key` for every upload and says invoice fields are absent for non-`SUPPLIER_INVOICE` types (api.md:224). The proposed CHECK “invoice required when a key is set” rejects those uploads because every new upload has a key.
  fix: Make the invoice-field requirement conditional on `document_type = 'SUPPLIER_INVOICE'`; keep the key/hash pair constraint independent.

Coverage: Read AGENTS.md; product vocabulary; the full PU5 amendment in all four slice files; README Business rules, Acceptance criteria, Clarifications, and SOP decisions; backend and frontend rule catalogs; DESIGN.md; and the referenced Purchase Payment UI/API sections. Checked the stated API/UI behavior and the proposed data constraints for consistency.

Limitations: No tests or gates were run, as requested.
```

Disposition S4-F1: Accepted. CHECK must key on document_type = SUPPLIER_INVOICE, not on idempotency_key presence.



## Result

Verdict r1: REVISE (medium findings only; no high). Every accepted finding goes to the doc author in one fix batch; r2 is a delta round.
