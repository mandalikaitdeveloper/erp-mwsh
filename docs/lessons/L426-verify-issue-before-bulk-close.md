# L426 — Verify each issue before closing

Date: 2026-12-04 · Area: process · Source: execution · Status: active
Keywords: github, issue, close, milestone, bulk, github-tracking, 694

## Symptom

A bulk close of issues 688 to 698 closed #694 by mistake. The close ran on the S7c v2 start, 2026-12-04.

## Cause

The close used a number range. It did not read the milestone and title of each issue first.

## Rule

Read each issue's milestone and title, then close it one by one; never bulk close.

## Guard

The `github-tracking` close step closes each issue with its own call, after a read of its milestone and title. No skill line exists yet.

## Evidence

User report, 2026-12-04, S7c v2 start. No commit or file records it.
