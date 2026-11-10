# L099 — A reviewer cannot read a record of a branch the worktree left

Date: 2026-11-10 · Area: review · Source: execution · Status: active
Keywords: reviewer, BLOCKED, worktree, branch switch, review record, git show, codex, round 2

## Symptom

Round 2 of a CODE review returned `BLOCKED` with no code finding. The reviewer could not find the
round 1 record that the prompt named by its repository path.

## Cause

The author committed the round 1 record on the bugfix branch, launched the reviewer, and then switched
the same worktree to a docs branch. The record was not in the working tree any more. The prompt gave
the code as `git show <sha>:<path>` and the record only as a path "at HEAD of the branch".

## Rule

Give a reviewer every input as a commit-pinned path or a copy in /tmp/<topic>/; a branch switch then hides nothing.

## Guard

`BLOCKED` with zero findings is unread (L004): the author fixed the cause and ran the round again with
the record copied to `/tmp/fg-safety/full-code-branch-r1.md` (`git show <sha>:<path> > <copy>`). Use
that form for every "earlier findings" input when the worktree can change during the review.

## Evidence

`docs/reviews/2026-11-10-forecast-fg-safety-full-code-branch-r2.md`: first run `BLOCKED` on `9ffb7942`,
second run with the copied record.
