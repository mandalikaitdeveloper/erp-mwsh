# CODE review be r1 — rm-model-safety

- Reviewed commit: `bf5ca763d` (track `bugfix/rm-model-safety-line-be`); diff `cc963c0da..bf5ca763d`, 22 files
- Reviewer: Codex CLI 0.172.0 through Orca 1.4.283 `worker-start`, model `gpt-6.2-sol`, effort `high`, three
  slices of at most 10 files (`.agents/prompt-review.md` rule 8): A `ctx_aac843324b9b` (product, golden,
  projection tests, security record), B1 `ctx_c520a5f347ec` (RM tests), B2 `ctx_b893fca95cb9` (Recipe,
  materials, Forecast FG tests)
- Review worktree: `mackerel-review`, detached at `bf5ca763d`; `git status --short` empty before and after
- Verdict: REVISE on all three slices (8 medium, 8 low; BA1 = BB1, BA6 = BC3)

The full replies, with the OWASP coverage blocks, are in the Orca transcripts of the three dispatches.

## Dispositions

| ID | Sev | Finding (short) | Disposition and fix |
|---|---|---|---|
| BA1 / BB1 | medium | Prisma Decimal keeps 20 significant digits: S 9,007,199,254,740,991.499954 becomes …991.5, the safety line …992, and a valid value answers 400 | Accepted. Fix-1: S with a module-local Decimal clone of precision 40 (README SOP D07, data.md); regression accepts a safety line of MAX_SAFE_INTEGER from the reviewer inputs |
| BA2 | medium | The BOM product rounds 7,999,992,000,000,000.999999 to …001 before the floor (`recipe-bom.utils.ts:20`, `:37`, `:60`) | Accepted. Fix-1: the product keeps every digit until the floor, with the same precision clone in `lib/planning/recipe-bom.utils.ts` (plan amendment: lib file); regression with a fractional recipe near the bound |
| BB2 | medium | The guard compares after `toNumber`, so 9,007,199,254,740,991.01 passes | Accepted. Fix-1: `toWireNumber` compares the Decimal magnitude before the conversion; anchor list and detail case expects 400 with the group prefix |
| BA3 | medium | The Others control is not actionable, so dropping `!fg.is_others` stays green | Accepted. Fix-2: actionable Others fixture (Base 200, Final 300, 35 %, 5 %) asserts M1 300 and safety 0; L009 by dropping only `!fg.is_others` |
| BB3 | medium | AC19 a planning report numbers are checked on the service, not through `GET /forecast/rm/planning/report` | Accepted. Fix-2: `app.request` with the AC1 fixture, read permission, horizon 4; status, DTO, AC1–AC2 numbers |
| BC1 | medium | AC11 has no L009 proof on the Forecast FG path; the BOM check only tests presence | Accepted. Fix-2: mutate the FG Total Demand (add FC 70: 580 → 650), record the failure; assert the same FG's projection M1 220 and safety 80 |
| BC2 | medium | The materials total guard can fail alone: M1 and safety 4,999,999,999,995,000 each, sum 9,999,999,999,990,000 | Accepted. This corrects plan note N6 (only the allocation guard cannot fail alone through the API). Fix-2: that case with the `:110` mutation alone; a direct `bomTotalsToWire` overflow unit test with the `:138` mutation alone |
| BA4 | low | The golden runner rounds the actual before the compare | Accepted. Fix-2: exact compare for whole-unit fields, tolerance only for `m1_read` |
| BA5 | low | The shared comment omits the max(0, …) and the missing-row case | Accepted. Fix-1 rewords it to name BR1–BR4 |
| BA6 / BC3 | low | SEC-1 says the AC18 b input answered 400 before T6; at the fork the Model safety was 0 | Accepted. Fix-2 corrects the security record: the guards existed; T6 makes AC18 b reach them, T7 adds the regular RM read guard |
| BB4 | low | The anchor AC18 cases do not assert `code` BAD_REQUEST | Accepted. Fix-2 |
| BB5 | low | The AC1 and RM S seeding is copied in two test files | Accepted. Fix-2: one shared test fixture `apps/api/src/test/forecast/rm/rm-model-safety.fixture.ts` (plan amendment) |
| BC4 | low | A test title claims safety 0 whatever is stored | Accepted. Fix-2 renames it |
| BC5 | low | AC5 checks map monthly values to numbers only | Accepted. Fix-2 compares the full monthly objects (month, year, available, value) |

## Candidate lessons

- A Decimal formula near `Number.MAX_SAFE_INTEGER` needs a precision that covers the column ranges;
  Prisma's default 20 significant digits rounds the 21st digit (BA1, BA2).
- A guard must compare the Decimal before `toNumber`, or a fraction above the bound rounds into range (BB2).
- Before a plan claims two guards cannot fail apart, build the input where one sum crosses the bound
  while each part stays below it (BC2).
