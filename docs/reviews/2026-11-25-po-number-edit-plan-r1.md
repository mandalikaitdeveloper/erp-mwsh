# PLAN review r1 — po-number-edit

- Reviewed SHA: 198aaf0a8 (plan + module docs delta cc099682b..198aaf0a8)
- Reviewer: codex:gpt-6-luna, effort high, Orca worker (dispatch ctx_4a4939b0309b)
- Author: claude:claude-opus-5-5
- Verdict: REVISE (0 high, 1 medium)
- Fix commit: d11e28432

## Reply

```text
Verdict: REVISE
Summary: [Certain] The registry trigger closes the retired-number reuse path and its described retire-then-insert ordering is statement-atomic under PostgreSQL constraints. The plan does not define required assignment metadata for the trigger's new registry row.

Findings:
- id: F1
  severity: medium
  rule: D13
  path: docs/modules/purchase/po-number-edit/data.md:30
  evidence: The trigger description inserts a current row with only `current_po_id = NEW.id`, while the registry model lists `assigned_at` and `assigned_by` at line 18 and the migration backfill explicitly supplies both at lines 70–71; no defaults or trigger values are specified, so a required-column implementation will reject every new assignment
  fix: Specify and insert assignment metadata for trigger-created rows, including the source fields for approval, amendment, and direct numbered PO inserts; define defaults only if they preserve the actor and timestamp invariant

Coverage: Reviewed the plan and its task/ownership tables, module-doc delta, design review dispositions, D11/D13/D14 and frontend rules, migration precedent, API/web test scripts and Vitest configs, plus existence of named source and test paths; reasoned through trigger insert, approval, number change, collisions, and reset ordering
Limitations: Trigger SQL and new Prisma model are not implemented at this commit; tests and gates were excluded
```

## Dispositions

- F1 accepted. `data.md` → Trigger: `assigned_at`/`retired_at` = `NOW() AT TIME ZONE 'UTC'`,
  `assigned_by`/`retired_by` = `NEW.updated_by` (NOT NULL, set by approve, amend, and direct
  inserts; `schema.prisma` PurchaseOrder `updated_by`). No database default on the actor columns.
