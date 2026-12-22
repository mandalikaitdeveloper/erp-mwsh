# QC: no destructive special test

Status: draft. Discovery is written; the Ready stop is open. The tasks and the ownership table follow after `feature-design`
(`feature-plan`). No code before the start bundle.

Requirements: [`docs/modules/qc/special-test/README.md`](../modules/qc/special-test/README.md): BR25–BR30, AC46–AC54, AB13–AB15,
assumptions A7 and A8.

## Next steps

1. The user runs the count below on production and on staging. The design of BR29 waits for the result.
2. The user answers the Ready stop: the rules and the assumptions A7 and A8.
3. Record both answers in the module README.
4. `feature-design` (`ui.md` first), the DESIGN review, `feature-plan`, the PLAN review, then the start bundle.

Read-only count. Every value 0, or a missing column or relation, means that no destructive data exists:

```sql
SELECT
  (SELECT count(*) FROM qc_decision_special_tests WHERE destructive)  AS uji_merusak,
  (SELECT count(*) FROM qc_issues WHERE special_test_id IS NOT NULL)  AS goods_issue_uji,
  (SELECT count(*) FROM qc_lots WHERE special_sample_qty <> 0)        AS lot_terkait;
```

With all 0, the tick, its columns, and its triggers go away. With data, the old data stays visible and only new destructive tests stop.

## Notes for the design

- `feature/qc-full-inspection` is in build and reads the destructive flag. Its session reports these dependencies:
  `destructiveTestAtRe`, `needsDeviationReason`, `takenByRecheck`, and `recheckIssues` in `decision-calculation.ts`; the reason of a
  move (its BR14); its AC17, AC23, and AC24. The merge order is open. The later branch removes or adapts these parts.
- The reversal block `LOT_SORTED` of that branch also covers other Goods Issues. It stays.
- `hotfix/qc-auto-sj-number` uses the migration `20261222230000_qc_internal_sj`. The migration of this change needs a later timestamp.
- `staging` holds the special test with a renumbered migration. The port to `staging` needs its own migration.

## Execution Context

- Execution mode: `PENDING`
- Roster: `PENDING`
- Team mode: `team`
- Positions: `SA=Kujangga; ARC=Kujangga; BE=Kujangga; FE=Kujangga; QA=Kujangga`
- Base commit: `0369fc96a` (`origin/main`)

## Ledger

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| discovery | – | claude:claude-opus-5-6 | `63743280d` → `d4a913fa8` | `bun run check:workflow` | 0 | the module README and the PRD row; the Ready stop is open |
