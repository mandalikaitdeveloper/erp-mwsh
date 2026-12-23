# Review — qc no destructive test, PLAN r2

- Reviewed SHA: 18291698d (delta from 8b5bc8354)
- Reviewer: Claude Code 2.1.355, model claude-sonnet-5-6, effort high, read-only tools, detached worktree `loach-review`. Same model
  family as the author: exception by the user (2026-12-23)
- Author: claude-opus-5-6 (this session)
- Verdict: APPROVED (3 low)

## Dispositions (claude-opus-5-6)

- F1: accepted. The search names the removed identifiers only.
- F2: accepted. N9 sets the tick in the shared case and adds the boundary case.
- F3: accepted. New note N11.

## Reply (verbatim)

Verdict: APPROVED

Summary: F1–F9 are fixed in substance, and I found no high or medium defect in the delta. Three low findings remain: the wider final `rg` check flags kept BR21 code, the new "Cek ulang" case does not fully prove what T4 claims, and no sentence tells the tracks to remove their own reads before T16.

Findings:

- id: F1
  severity: low
  rule: BR21
  path: docs/plans/2026-12-22-qc-no-destructive-test.md:82-84 (N5 last check)
  evidence: **[Certain]** With `-i`, `-e special_sample` also matches `QC_SPECIAL_SAMPLE_ABOVE_LOT_MESSAGE` and `QC_SPECIAL_SAMPLE_ABOVE_LOT`. See `decision-calculation.ts:77`, `incoming-decision-form.schema.ts:2,123`, and `incoming-decision-rules.shared.ts:7,251`. N7 and `api.md` keep BR21, so the stated expected output cannot occur. The pattern also misses the camel-case `specialSampleQty` and `withoutSpecialSamples` (`decision-calculation.ts:179-186,220-223`).
  fix: Replace `-e special_sample` with `-e special_sample_qty -e special_samples -e specialSample`. Alternatively, keep it and name `QC_SPECIAL_SAMPLE_ABOVE_LOT*` in the expected output.

- id: F2
  severity: low
  rule: T03, L009
  path: docs/plans/2026-12-22-qc-no-destructive-test.md:95-96 (N9), :42 (T4)
  evidence: T4 says the "Cek ulang" case fails first, but N9 does not say that the special test carries the tick. **[Certain]** Without `destructive: true`, the base code already leaves out 3 + 1 = 4, so the case is green. **[Likely]** N9 also does not exercise `takenByRecheck`. With its numbers, the "nothing left to check" refusal (branch `decision-calculation.ts:261`) stays silent with 4 or with 3 + n, unless the lot is very small. N1 says that T4 changes this function.
  fix: Set `destructive: true` in the shared case. Add one boundary case where 3 + 1 is below the quantity to check and 3 + n is not, and expect "Cek ulang" to be accepted.

- id: F3
  severity: low
  rule: L246
  path: docs/plans/2026-12-22-qc-no-destructive-test.md:47 (T9), :68-74 (N1–N3)
  evidence: T16 drops the columns and shared names, and N5 limits which app lines ARC may edit. No sentence says that T7, T9, and T12 remove their other reads. Examples are `reject-followup.shared.ts:66,75` (T9), `incoming-decision-posting.shared.ts:51-65` (T7), and `incoming-decision-forms.ts:130,187` (T12). N3's "`special_sample_qty` keeps its default 0 until T16" can be read as "the reads stay". T9 names no code change at all, because AC52 is already green after T4. Each track's type check passes with the reads in place, so the error would appear only in T16, in files ARC may not write.
  fix: Add one note: "T7–T9 and T12–T13 remove every read of the removed names in their files. Only the lines that N5 names stay for T16."

Coverage:

- **Delta:**
  - F1: the request stays unchanged until T16, and only response fields and `DecisionSpecialTest` loosen. I found no app reader that an optional field would break; the compile result rests on the author's trial.
  - F2: fixed by N2, N4, and N5.
  - F3: T16 now runs the full API suite and both web suites.
  - F4: N9 adds the case to T4 and T7 (remaining gap: F2 above).
  - F5: N10 covers regression cases.
  - F6: the search is wider and the raw `SELECT` at `issue.service.ts:296` is correct (remaining defect: F1 above).
  - F7: the test file stays, and T13 owns its folder.
  - F8: T12 has the AC58 dialog case.
  - F9: T8 lists the final-decision test, and N10 assigns the import and the fixture.
- **Order and owners:** T5 before T4, and T16 after T11 and T15, are unchanged and correct. No file belongs to two tracks at the same time. T7 and T8 share one test file, with the same owner and in sequence.
- **Read:**
  - The plan, the delta, and the round 1 record.
  - `api.md` and `data.md` → Change 2026-12-22, and README → BR25–BR31.
  - `decision-calculation.ts`, the web form schema, and `incoming-decision-forms.ts`.
  - The response schema of a stored special test.
  - The branch copies of the calculation and the full-inspection service.
  - Searches for the readers of the removed names in `apps/` and `packages/shared`.

### Coverage (owasp.md, delta only)
- Idempotency: not found: the request shape stays until T16, and AB14 stays in T7.
- Race conditions: not found: the delta changes no lock order or guard.
- N+1: not found: the delta adds no query.
- A01 / API1 / API5 / API7: not found: no route or permission change.
- A02 / API8: n/a: no configuration change.
- A03: n/a: no dependency change.
- A04: n/a: no secret or token change.
- A05: not found: N3 now names both raw SQL places.
- A06 / API6: not found: AB13–AB15 keep their tasks.
- A07 / API2: n/a: no authentication change.
- A08: not found: the migration rules are unchanged.
- A09: not found: no logging change.
- A10: not found: the removed error codes keep their web owners.
- API3: not found: between T4 and T16 the old field is still accepted, and T7 and N2 write `false`. That state does not reach `main`.
- API4: n/a: no limit change.
- API9: not found: no endpoint is added or removed.
- API10: n/a: no outbound call.

Limitations:

- I ran no tests, type checks, or gates, so I did not reproduce the trial that N1 records on `8b5bc8354`.
- "Sortir 100%" is not in this checkout. I had only the copied files, without its tests or shared request schemas. N1 and N8 require T4 to repeat the trial and the search after the merge.
- I did not re-read the parts of the target outside the delta.
