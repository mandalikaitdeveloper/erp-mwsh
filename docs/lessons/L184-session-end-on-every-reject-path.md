# L184 — A session end ran only on the normal path

Date: 2026-11-17 · Area: security · Source: review · Status: active
Keywords: session, expiry, cleanup, guard, 401, act-as, audit, compare-and-delete

## Symptom

The whole-branch CODE review r1 of act-as found two gaps in nine slice findings. An expired act-as token got a plain 401 `UNAUTHORIZED`, and the web app cleared it locally. A resume after a revoke was refused by `requireActAsCapability` before its service ran. Both left the Redis session key without an end entry (BR11).

## Cause

The design put the end of a session on one path each: the web timer for the expiry, and the service for the BR10 check. It did not list the other paths that reject the same session. These are the token `exp` check in `authenticate` and a route guard before the service. The track reviews each saw one side, so the seam stayed open until the integrated review.

## Rule

Run the session-end cleanup on every path that rejects a session: timer, token expiry, and a failed guard.

## Guard

Tests of the fix: an expired act-as token ends the session once and answers `ACT_AS_ENDED`; a resume after a revoke ends the session once. No skill line yet; it needs its own `docs/` branch and a reviewer.

## Evidence

`docs/reviews/2026-11-17-act-as-code-branch-r1.md`, groups A and B. The fixes are the be and fe commits named "CODE branch r1". Round 2 found the same seam on the web side (`docs/reviews/2026-11-17-act-as-code-branch-r2.md`, F1). The fallback DELETE used the own token, so it could end a newer session of another tab.
