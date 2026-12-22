# Item S12d follow-ups — DESIGN+PLAN review r1

- Reviewed SHA: `504e0ec51a` (branch `feature/item-s12d-followups`), plans a, S12d, b, c, d and the module docs of
  `item/release` (S12d), `qc/special-test-required`, `qc/category-scope`.
- Reviewer: `codex:gpt-6-luna`, effort medium, Orca workers (run `run_f03414049dda`) in the detached review worktree
  `item-s12d-review`; `git status --short` empty before and after.
- Slices: S1 (release docs + plans a and S12d), S2 (plan b), S3 (special-test-required docs), S4 (category-scope docs),
  S5 (plans c and d). S1 and S2 answered BLOCKED (context cut); they ran again on the same SHA as S1a (release docs),
  S1b (plans a and S12d), and S2 with line-range budgets.
- Result: **REVISE** (S1a APPROVED; S1b, S2, S3, S4, S5 REVISE).

## Dispositions

| Slice | Finding | Disposition |
|---|---|---|
| S1a | none | APPROVED |
| S1b-F1 | medium: AC70 tests only a LEGACY `stock_opname_items` row; AC68 needs both stock line tables free of LEGACY | Accepted. AC70 now has one case per table (`stock_opname_items`, `stock_transfer_items`); S12d plan T5 runs both. Found with it: the S12d contract task listed `apps/api/src/test/migration/` (a BE path, `docs/team.md` path ownership, L338). The migration tests moved to a new BE task T5 (old T5–T13 → T6–T14), and note N1 lists the 32 existing migration test files that name a dropped object (L148) |
| S2-F1 (1st run) | medium: Disposal list `take` max 100 (`disposal.schema.ts:84`) | Rejected. The Disposal list uses `zListTake` (`disposal.schema.ts:76`); line 84 is the item picker of the disposal form, a non-goal ("lookups", plan b Non-goals) |
| S2-F1 (rerun) | high: T4 depends on T5 (its own self-review) | Rejected. T5 is the ARC plan self-review that `feature-plan` step 8 places before the start bundle, so it precedes the contract task by design (T3 → T5 → T4 → T6). The T5 Verification in plans b, c, d now says so |
| S2-F2 | medium: AC1/AC2 exercise one success and one failure; T7 must cover every route | Accepted. T7 Verification names every route (11) with one 200/422 pair each, as the white box of BR1, BR2, BR5 |
| S3-F1 | high: bulk `PATCH /item/fg/plan-purchase` writes only `plan_purchase` today (`fg-plan-purchase.service.ts:61-64`) | Partly accepted. The design already requires the change and plan c T7 owns the file and the bulk test. Wording fixed: data.md §3 marks the row "Change … Today it writes only `plan_purchase`"; README AC3 now names the bulk action too |
| S4-F1 | medium: the receive dependency keeps Purchase Order read | Rejected. Stated as BR3 and accepted risk R1 (`category-scope/README.md:28`, `:167-168`, user 2026-12-22) |
| S5-F1 | medium: AC9 "key removal" scenario untested | Rejected. AC9 (`category-scope/README.md:123`) has no removal scenario; its roles A, B, C and the rerun map one to one to plan d T9 |

## Candidate lessons

- A medium-effort Codex reviewer on a 750-line README stopped with BLOCKED (context cut). Give each slice line ranges,
  not whole large files. Existing guidance: L557 (medium slices stopped unread).
- A contract task listed a test path under `apps/api/src/`; existing lesson L338 covers it. No new lesson.

## Reviewer replies

### S1a (ctx_f7e4c93d1b3f)

Verdict: APPROVED
Summary: The reviewed BR17, AC68–AC70, and section 7 agree on dropping legacy keys while retaining legacy tables, backups,
and stock_domain. Required definitions are present in Prisma history/current schema, and ADR 0029 is referenced in
docs/architecture/0031-item-release-migration.md.
Findings: none.

### S1b (ctx_a5ee78bdb594)

Verdict: REVISE
- S1b-F1 medium, `docs/plans/2026-12-22-item-s12d-contract-migration.md:41`: AC70 covers only LEGACY on
  stock_opname_items; AC68 requires both tables. Fix: add a LEGACY stock_transfer_items abort case.

### S2 first run (ctx_6eab19b37cbd)

Verdict: BLOCKED (context cut)
- S2-F1 medium, `packages/shared/src/warehouse/stock/disposal/disposal.schema.ts:84`: disposal take max 100.

### S2 rerun (ctx_6c9ce7978e30)

Verdict: REVISE
- S2-F1 high, plan b T4–T7: T4 depends on T5, T5 on T3, T6 on T4. Fix: T5 after T4.
- S2-F2 medium, plan b AC1–AC4, T7: ACs exercise FG success and RM failure only; assign verification for every route.

### S3 (ctx_92bb7dbc1c65)

Verdict: REVISE
- S3-F1 high, `docs/modules/qc/special-test-required/data.md:23`: the bulk writer only updates `plan_purchase`
  (`fg-plan-purchase.service.ts:61-64`); the CHECK forbids the flag without `plan_purchase`. Fix: clear the flag in the
  bulk update; AC3 covers bulk.

### S4 (ctx_09f6ba5f2901)

Verdict: REVISE
- S4-F1 medium, `docs/modules/qc/category-scope/api.md:26`: receive keeps Purchase read via
  `permission-dependencies.ts:130`. Fix: state the PO access change in BR and AC.

### S5 (ctx_3a8b385a20a0)

Verdict: REVISE
- S5-F1 medium, `docs/plans/2026-12-22-qc-category-scope.md:40`: AC9 includes a key removal scenario without a named test.

### S1 first run (ctx_955dceb9f343)

Verdict: BLOCKED (review incomplete; no findings).
