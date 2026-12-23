# Review — qc no destructive test, PLAN r1

- Reviewed SHA: 8b5bc8354
- Reviewer: Claude Code 2.1.355, model claude-sonnet-5-6, effort high, read-only tools (Read, Grep, Glob), detached worktree `loach-review`
- Author: claude-opus-5-6 (this session). The reviewer has the same model family: exception by the user (2026-12-23), because the AGY
  quota was used up
- Verdict: REVISE (1 high, 3 medium, 5 low)

## Dispositions (claude-opus-5-6, checked against the code)

- F1: accepted, with another fix. A trial in the scratch worktree showed that `z.boolean().default(false)` breaks the web type check
  (`use.incoming-decision-form.ts:99`, input and output types of the resolver). The request now stays unchanged until T16. With optional
  response fields, both type checks pass.
- F2: accepted. T7 stops reading `data.reason`. ARC edits the `omit` key and the two constants in T16.
- F3: accepted. T16 runs the full API suite and both web suites.
- F4: accepted. N9 defines the case for T4 and T7.
- F5: accepted. N10 separates regression cases from cases that fail first.
- F6: accepted. The search pattern is wider, and N3 names the raw `SELECT`.
- F7: accepted. The test file stays and moves to `LOT_SORTED`.
- F8: accepted. T12 has a dialog case for AC58.
- F9: accepted. T8 lists the final-decision test, and N10 names the task that removes the import.

## Reply (verbatim)

Verdict: REVISE

Summary: T4 cannot pass its own Verification, because making `destructive` optional breaks the type check of both apps. T16 also leaves app lines without an owner and skips the web and purchase tests, and the "Cek ulang" part of BR31 has no verification. I found no red app test without an owner and no file shared by two tracks, and the dependency order (T5 → T4, T16 after T11 and T15) is right.

Findings:

- id: F1
  severity: high
  rule: H07, L115 (`plan-checks.md:20`)
  path: docs/plans/2026-12-22-qc-no-destructive-test.md:42 (T4), :64-66 (N1)
  evidence: N1 says "both apps still compile". **[Certain] for the API:** `DecideIncomingInput` is `z.output<...>` (`incoming.decision.service.ts:81`). With `.optional()`, `destructive: test.destructive` (`:358`) passes `boolean | undefined` to a required Prisma column. N2 gives the constant `false` to T7, which runs after the lock. **[Likely] for the web:** `SpecialTestFormSchema` (`incoming-decision-form.schema.ts:33`) inherits the optional field. `parseDecisionDraft` (`:61`) then no longer returns `DecisionFormValues`, whose card needs `destructive: boolean` (`incoming-decision-forms.ts:67`). ARC must not write either app before T16 (plan line 93), so T4's turbo typecheck fails.
  fix: In the request schema, use `z.boolean().default(false)`, so the input is optional and the output stays `boolean`. Keep `.optional()` for the response `destructive` and `issue`, and make `DecisionSpecialTest.destructive` optional in shared. Otherwise follow the team-mode rule of `plan-checks.md:20`: list each expected type error, and make its fix the first task of the owning track.

- id: F2
  severity: medium
  rule: L246
  path: docs/plans/2026-12-22-qc-no-destructive-test.md:73-78 (N5), :71-72 (N4), :67-68 (N2)
  evidence: N5 lets ARC edit only the N2 constant, test fixtures, and the AC58/AB13 route tests outside its paths. Two app lines can still break when T16 removes shared names:
  (a) N4 says "The card schema omits the field". The natural code is `.omit({ sampling_plan_key: true, destructive: true })`. After T16 that mask names a key that no longer exists **[Likely: type error]**.
  (b) `incoming.full-inspection.service.ts:66,70` (branch copy) reads `data.reason`. N2 says only "The move of a Hold needs no reason". `api.md` keeps the stored reason of older orders in the response, so T7 can easily leave `reason: data.reason ?? null`. T16 removes the request `reason`, and that line stops compiling.
  fix: In N2, state that T7 stops reading `data.reason`. In N5, add the web card-schema line to the lines that ARC edits in T16.

- id: F3
  severity: medium
  rule: testing-policy → Bounded execution
  path: docs/plans/2026-12-22-qc-no-destructive-test.md:54 (T16 Verification)
  evidence: T16 changes runtime behavior of the shared contract: the strict request refuses `destructive` and `reason`, and enum values and fields go away. Its Verification runs only `test:migration`, the shared gate, typecheck, `src/test/qc/`, and parity. It skips `apps/api/src/test/purchase/po/`, whose fixtures build special tests (`reject-followup.fixture.ts:109-111`), and all web tests. No task between T16 and QA (T19) runs them.
  fix: Add `bun run --cwd apps/api test`, `bun run --cwd apps/web test:logic`, and `bun run --cwd apps/web test:ui` to T16.

- id: F4
  severity: medium
  rule: L471
  path: docs/plans/2026-12-22-qc-no-destructive-test.md:42 (T4), :45 (T7); docs/modules/qc/special-test/README.md:268 (BR31)
  evidence: BR31 and `api.md` say "Cek ulang" takes only the issue lines of every test out of the next check. T4 changes `takenByRecheck`, and through `rejectDefects` the carried issue of `recheckIssues`. No AC and no task names a case for this: AC55 is "Sortir 100%", AC56 is the move, and AC48 only checks that no Goods Issue exists. A wrong carried quantity would change the next check, the Keputusan Akhir REJECT, and the Goods Issue guard.
  fix: Add a named shared case in T4 and an API case in T7. Use a special test with Ac ≥ 1 and 1 issue (below Re), plus 3 visual issues, saved as "Cek ulang" with a reason. The next check leaves out 4, not the test's n units, and Keputusan Akhir proposes REJECT 4.

- id: F5
  severity: low
  rule: T03, L009
  path: docs/plans/2026-12-22-qc-no-destructive-test.md:47 (T9), :45 (T7)
  evidence: T9 says "Fails first: AC52". T4 already makes `rejectDefects` count every special test, and the follow-up calls it (`reject-followup.shared.ts:88`), so AC52 is green when T9 starts. AC48, AC50, and AC56 sent without the tick also look green on the base code.
  fix: Mark these as regression cases with a mutation check. Keep "Fails first" for cases that can fail.

- id: F6
  severity: low
  rule: -
  path: docs/plans/2026-12-22-qc-no-destructive-test.md:77-78 (N5 last check), :69-70 (N3)
  evidence: The `rg` pattern `destructive: (true|false)` also matches a dialog prop (`apps/web/src/test/qc/components/qc-reason-dialog.test.tsx:46`), so the stated expected output is wrong. It misses `.destructive`, `destructiveTestAtRe`, `LOT_DECIDED`, and `special_test`. N3 names only `applyLotChanges` as raw SQL, but `issue.service.ts:319` (branch copy) also selects `special_test_id` in raw SQL.
  fix: Widen the pattern, exclude the dialog prop, and name the raw `SELECT` in N3.

- id: F7
  severity: low
  rule: testing-policy → Existing tests and gates
  path: docs/plans/2026-12-22-qc-no-destructive-test.md:84 (N7)
  evidence: N7 deletes `use.issue-lot-decided.test.tsx`. That file also proves that stock writes refresh every Goods Issue detail (`use.issue.ts:18-27`). `LOT_SORTED` still depends on this refresh. I could not check whether the branch has another test for it.
  fix: Convert the cases to `LOT_SORTED`, or name the existing test that covers the refresh.

- id: F8
  severity: low
  rule: L471
  path: docs/plans/2026-12-22-qc-no-destructive-test.md:50 (T12)
  evidence: AC58 is a screen AC: open "Cek Kualitas", every entry is back, and it saves. T12 proves only the draft parse, in `incoming-decision-form.schema.test.ts`. That does not show that the dialog restores the entries and saves them.
  fix: Add one `.test.tsx` case that opens the dialog with a stored old draft and saves.

- id: F9
  severity: low
  rule: -
  path: docs/plans/2026-12-22-qc-no-destructive-test.md:46 (T8), :45 (T7)
  evidence: T8 proves "AC47 and AC53 at the final decision", but its Files omit `apps/api/src/test/qc/incoming/`. T7's `incoming.final-decision.test.ts:20` imports `destructiveTest` from a fixture that T9 owns, and T9 runs after T7. One BE owner holds all three, so nothing collides.
  fix: Add the final-decision test to T8, and say which task removes that import.

Coverage:

- **Read:**
  - The plan, and all five module docs (the older text of `api.md`, `data.md`, `flow.md`, and `ui.md` as context).
  - The migration `20261221152205`, its migration test, `decision-calculation.ts`, and `incoming-decision.schema.ts`.
  - Parts of `incoming.schema.ts`, `issue.schema.ts`, `incoming.decision.service.ts`, and `goods-issue.shared.ts`.
  - The web form schema, the BA and quality-report prints, and `use.issue.ts`.
  - The branch copies of the calculation, forms, hold panel, lot dialog, move card, full-inspection service, and recheck helper.
  - `rules.md`, `owasp.md`, `testing-policy.md`, `plan-checks.md`, and lines 55-89 of `product-context.md`.
  - Searched only: the other readers of the removed names in `apps/` and `packages/`.
- **Readers and owners:** every reader of a removed name that I found in this checkout has a task and an owner. No file belongs to two tracks.
- **Red tests after T4:** the affected app tests that I found sit in folders that T7, T9, T12, or T13 own. The golden test uses `needsDeviationReason` but has no special test.
- **Requirements:** each AC46–AC58, BR25–BR31, and AB13–AB15 maps to a task. The gaps are F4 and F8.
- **Codebase findings:** the claims I sampled match the code.

### Coverage (owasp.md)
- Idempotency: not found: checked AB14 (T7), the S11 decision row, and the recorded order "parse refusal before replay".
- Race conditions: not found: checked the migration lock order and guard (T16, AB15) and the kept lot locks.
- N+1: not found: the change removes a batch write and a filter, and adds no query in a loop.
- A01 Access control / API1 / API5 / API7: not found: no route or permission key changes, and removing `specialTestHold` tightens the `DIRECT` lot rule.
- A02 Misconfiguration / API8: n/a: no configuration change.
- A03 Supply chain: n/a: no dependency change.
- A04 Cryptography: n/a: no secret or token change.
- A05 Injection: not found: the raw SQL change only removes a column from a tagged template (see F6 for coverage).
- A06 Insecure design / API6: not found: AB13–AB15 have tasks.
- A07 Authentication / API2: n/a: no authentication change.
- A08 Data integrity: not found: the migration deletes no row, stops on destructive data, and keeps the frozen guard.
- A09 Logging and alerting: not found: no mutation route is added or changed in its logging.
- A10 Exceptional conditions: not found: the web post-replay codes for both removed errors have owners (T12, T13).
- API3 Object properties: not found: the strict refusal lands in T16. The branch accepts the old tick between T4 and T16, but that state does not reach `main`.
- API4 Resource consumption: n/a: no limit changes.
- API9 Inventory: not found: no endpoint is added or removed, and T17 runs `postman:validate`.
- API10 Third-party APIs: n/a: no outbound call.

Limitations:

- **Blocked read:** I tried to read the Zod source in the main checkout's `node_modules`, to confirm what `.omit` does with an unknown key. It is outside my allowed folders and was denied, so F2(a) stays **[Likely]**.
- **"Sortir 100%" is not merged here:** I had only the copied files. I could not check its tests, form schema, `sort-result-form.tsx`, `incoming-errors.ts`, or shared request schemas. N8's repeat search must cover them.
- **Not read:** `docs/DESIGN.md` and the frontend `rules.md`.
- **Not run:** no tests, type checks, or gates, so the compile findings come from reading the types.
