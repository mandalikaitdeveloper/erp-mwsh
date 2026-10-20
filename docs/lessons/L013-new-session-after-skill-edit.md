# L013 — Start a new session after a skill edit

Date: 2026-10-20 · Area: process · Source: execution · Status: active
Keywords: skill, stale, session, reload, worker, reviewer

## Symptom

In the flow trial, a worker followed the old `feature-design` text after the skill was fixed in the same session.

## Cause

A running agent session keeps the skill text it loaded first. Workers and reviewers started before the commit read the old text too.

## Rule

Commit a skill or agent-doc edit, then start a new agent session before you use it.

## Guard

`AGENTS.md` → Skills ("start a new agent session"; workers and reviewers: "launch them after the commit"); `CLAUDE.md` → Claude Code notes.

## Evidence

`docs/reviews/2026-10-20-trial-skill-fixes-design.md`; commit caa4364a.
