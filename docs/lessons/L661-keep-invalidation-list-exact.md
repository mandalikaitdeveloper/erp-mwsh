# L661 — A change to an existing invalidation list keeps its keys and options

Date: 2026-12-25 · Area: frontend · Source: review · Status: active
Keywords: invalidateQueries, refetchType, invalidation, helper, FD05, writer, query-key

## Symptom

CODE review r1 of fe-basis found that T19 and T20 changed existing invalidation lists. `use.po-command.ts` marked the Kandidat WO root stale with `refetchType: "none"`, and a new helper then refreshed the same key (S2-R1-F2). `INCOMING_PURCHASE_KEYS` lost the Kandidat WO key, and four QC writers changed `{ queryKey }` to `type: "all"` (S2-R1-F4).

## Cause

The shared helper refreshed the Recommendation reads and the Kandidat WO root together. The writer then had two calls for one key, or the helper replaced the old call. The plan said that each list stays exact, but no test compared the full argument list.

## Rule

When a writer gains a refresh, keep its existing invalidateQueries calls with their keys and options; add only new reads.

## Guard

The writer tests compare the full `invalidateQueries` argument list with a spy (`use.po-command.test.tsx`, `qc.render.tsx`). The helper is split: `invalidateRecommendationReads` adds only the Recommendation reads. `invalidateRecommendationQueries` also adds the Kandidat WO root, for a writer that did not refresh it before.

## Evidence

`docs/reviews/2026-12-24-recommendation-approval-code-fe-basis-r1.md` (S2-R1-F2, S2-R1-F4, S2-R1-F6) on branch `feature/recommendation-approval-v3-fe-basis`.
