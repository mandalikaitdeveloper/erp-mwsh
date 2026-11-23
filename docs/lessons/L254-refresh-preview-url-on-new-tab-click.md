# L254 — Refresh preview URL when opening a new tab

Date: 2026-11-23 · Area: frontend · Source: review · Status: active
Keywords: qc, attachment, presigned, url, ttl, popup

## Symptom

The branch CODE review found that Buka di Tab Baru reused the URL loaded when the dialog opened. A long-open dialog can use an expired URL.

## Cause

The click handler opened the cached URL instead of requesting a fresh signed URL.

## Rule

Request a fresh presigned URL inside the click that opens its tab.

## Guard

`attachment-preview-dialog.test.tsx` checks a fresh inline URL on click and closes the tab with an error on request failure.

## Evidence

Review: `/tmp/qc-count-decision-ux/branch-fe-attach-r1-out.txt`, finding att-F2.
