# CODE review r1 — qc-count-decision-ux, be track

- Stage: CODE (track) · Reviewed commit: `b8f8a8ccee9717bc7511c8a64e082f38310d382c` (`5fe11f502..b8f8a8cce`, worktree `qccdux-be`) · Round 1
- Reviewer: AGY 1.5.14, `gemini-4-neon-high`, effort `high`, `--mode plan --sandbox`; two parallel slices (source, test)
- Builder: Claude Sonnet (Orca)
- Verdict: source slice APPROVED (2 low); test slice REVISE (1 medium, 4 low)
- Fix dispatch: `ctx_60f0d38bd3c8`

| ID | Severity | Disposition | Author check |
|---|---|---|---|
| S-F1 | low | accepted: one 422 lists every missing reason | `incoming.service.ts` throws on the first row |
| S-F2 | low | accepted: evidence file wording and SHA | evidence file lines 3, 54, 61 |
| T-F1 | medium | accepted: 401 test for `POST …/counts` | `incoming.routes.test.ts` has 401 at :50, :116 only |
| T-F2 | low | accepted: assert the 422 code and details; route test for AC11 201 | – |
| T-F3 | low | accepted: downstream guard test built with direct Prisma writes (the issue service refuses an uncounted lot) | `incoming.count.test.ts:351` asserts the guard only on a counted lot now |
| T-F4 | low | accepted: assert the constraint name | – |
| T-F5 | low | accepted: uncounted lot first in the mixed request | – |

Candidate lessons: none new (T02 401 per endpoint already in the catalog).
