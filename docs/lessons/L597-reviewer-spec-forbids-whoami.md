# L597 — A read-only reviewer spec forbids team:whoami

Date: 2026-12-19 · Area: process · Source: review · Status: active
Keywords: reviewer, spec, read-only, team:whoami, git fetch, orca, worker

## Symptom

`docs/reviews/2026-12-19-qc-ba-number-photos-code-branch-r2.md` and r1 slice 2: the read-only reviewers ran `bun run team:whoami` from the boot sequence of `AGENTS.md`.
The script runs `git fetch`, which writes Git metadata; both reviewers reported it.

## Cause

The spec allowed read-only `git` commands but did not name the boot command, and the boot sequence asks every agent to run it.

## Rule

In a read-only reviewer spec, forbid bun run team:whoami; it runs git fetch and writes Git metadata.

## Guard

The branch reviewer spec of the next round names `bun run team:whoami` as forbidden. No script check yet.

## Evidence

Limitations of the r1 slice 2 and r2 replies.
