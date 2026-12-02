# PLAN review r4 — rm-model-safety

- Reviewed commit: `a589c4423`; delta `302c9dcbc..a589c4423 -- docs/modules docs/plans`
- Reviewer: Codex CLI 0.172.0 through Orca 1.4.283 `worker-start` (dispatch `ctx_5342cd13c5eb`), model `gpt-6.2-sol`, effort `high`
- Review worktree: `mackerel-review`, detached at `a589c4423`; `git status --short` empty before and after in both worktrees
- Author: Claude Code, `claude-opus-5-5`
- Verdict: REVISE (2 medium)

Summary (verbatim): [Certain] P22 sudah diperbaiki. Delta masih menyisakan dua celah verifikasi pada pembulatan Safety FC dan guard alokasi materials.

## Dispositions

| ID | Sev | Finding (short) | Evidence checked | Disposition and fix |
|---|---|---|---|---|
| P25 | medium | AC18 e uses a value a Number holds exactly, so it does not prove the Decimal rounding of a later-month Safety FC | 4,503,599,627,370,495.49 is below 2^52; a Number rounds it to …495.5, then `Math.round` gives …496 | Accepted. AC17 c adds that value: safety line 4,503,599,627,370,495. T6 tests it; the golden set tags it `rounding` |
| P26 | medium | Bypassing only the materials allocation guard (`materials.service.ts:105`) leaves AC18 b at 400, because the total guard (`:109-110`) fires | `materials.service.ts:93-110`: the total adds every allocation; every value is at least 0 | Accepted in part. Rejected: a separate API-level failure for the `:105` guard. For any input that overflows an allocation, the total overflows too, with the same message, so no API test can tell them apart. Done instead: the materials mutation bypasses both guards together (N6), and T9 adds a unit test that `bomValueToAmount` rejects a value above the safe integer (`recipe-bom.utils.test.ts`) |

Fixed from round 3 (reviewer): P22 fixed; P23, P24 partly fixed (closed in this batch).
