# L173 — Push only on this branch's go-ahead

Date: 2026-11-16 · Area: process · Source: user · Status: active
Keywords: push, go-ahead, finish, approval, branch-finish, chain, remote

## Symptom

The orchestrator ran the finish checks of `docs/allowed-tools-absolute-path` and `git push -u origin docs/allowed-tools-absolute-path` in one chained command. The plan said `Finish: stop before push`, and the user had approved a push only for PR #343.

## Cause

The agent carried the go-ahead of the previous branch over to the next branch. It put the push at the end of a check command, so no stop came between the checks and the push.

## Rule

Run git push as its own command, after this branch's go-ahead; an earlier approval does not carry over.

## Guard

`.agents/skills/branch-finish/SKILL.md` §5: "Ask before the push otherwise." That line does not name the chained command; a skill line for it is a follow-up.

## Evidence

PR #344 body, "Risks and follow-ups"; the user then chose to keep the branch and open the draft PR (session 2026-11-16).
