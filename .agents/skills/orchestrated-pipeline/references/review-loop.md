# Review loop

Used at S2 (spec), S5 (plan), P3 (code per track), P4 (whole branch). One
procedure. The reviewer is launched with the Reviewer row of
`transports.md` (`cli`, read-only), whatever the worker transport.

## Procedure

1. **Commit and bind.** Commit the artifact under review. Record its SHA.
   A review covers only that SHA; any later change invalidates it.
2. **Send.** Fill `.agents/prompt-review.md` (stage, SHA, author, spec,
   plan, diff range for CODE, round number, previous findings file) and
   send it as the reviewer's spec. Save the full reply to
   `docs/superpowers/reviews/<YYYY-MM-DD>-<feature>-<stage>-review-r<n>.md`
   where `<stage>` is `spec`, `plan`, `code-be`, `code-fe`, or
   `code-branch`. Put reviewed commit, reviewer CLI, and model at the top.
3. **Parse the verdict.** The reply's `Verdict:` line is authoritative.
   - `APPROVED` → leave the loop.
   - `BLOCKED` → stop to the user (evidence the reviewer needs is missing;
     agents cannot manufacture it).
   - `REVISE` → continue to step 4.
   - Missing or unparsable verdict, empty reply, non-zero exit → not an
     approval. Retry the same round once; if still unparsable, stop to the
     user with the raw output path.
4. **Arbitrate.** Process each finding through `receiving-code-review`:
   accept (it goes into a fix dispatch) or reject (write the evidence-based
   reason). Record the disposition under each finding in the saved file.
   A rejection without evidence is not allowed.
5. **Fix and rerun.** Spec/plan: the coordinator edits the artifact. Code:
   dispatch a fix spec (see `worker-spec.md`) to the track's implementer;
   the coordinator does not edit worker code. Rerun the track gate. Commit.
   Round n+1 starts at step 1 with the new SHA and the previous findings
   file as context. Plan/spec rounds may resume the same reviewer session;
   code rounds always use a new session.
6. **Cap.** The cap is the plan's `Review cap` (default 5). After the cap:
   - any open high or medium finding → stop to the user, listing them;
   - only low findings open → leave the loop; record them under "Risks
     accepted" in the ledger.

## Ledger row per round

| Stage | Round | Reviewer | Commit | Verdict | Open high/medium | File |
|---|---|---|---|---|---|---|

## What the reviewer checks (from `prompt-review.md`)

Spec and plan: gaps against intent, ambiguous BE/FE contract, unverifiable
steps, wrong dependency order, missing edge cases and security risks, SOP
violations, missing REQUIRED SKILL annotations.

Code: bugs, regressions, spec/plan/SOP violations, authorization gaps,
tests that only confirm the implementation, missed files, skill checklists
(`backend-code-review`, `frontend-code-review`, `backend-security-review`,
`frontend-security-review`, `backend-type-safety`, `frontend-type-safety`,
`rbac-permissions`) applied to the touched layers. The reviewer does not
run tests; the implementer's report carries the evidence.
