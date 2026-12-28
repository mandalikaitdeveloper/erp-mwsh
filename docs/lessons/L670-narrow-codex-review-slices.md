# L670 — Give a Codex review slice one narrow scope in plain words

Date: 2026-12-28 · Area: process · Source: review · Status: active
Keywords: codex, review, slice, refused, narrow, security words, focus files, read-only

## Symptom

In the PU1 be-basis CODE review, Codex refused one wide slice whose spec listed many files and security words; the orchestrator had to send a narrow replacement slice (s3).

## Cause

A slice with many focus files and an audit-style security wording makes the read-only Codex reviewer refuse or answer without a verdict. One wide slice also costs a whole round when it fails.

## Rule

Give each Codex review slice at most about ten focus files and plain review words; split a wider slice.

## Guard

The review spec generator `/tmp/purchase-revision/mkcodereview.py` takes a focus filter per slice and uses plain review words; the orchestrator splits a slice above about ten focus files (fe-legacy ran as two slices).

## Evidence

`docs/reviews/2026-12-28-purchase-draft-po-core-code-be-basis-r1.md` (s2 refused, s3 replacement); `docs/reviews/2026-12-28-purchase-draft-po-core-code-fe-legacy-r1.md` (two slices, APPROVED).
