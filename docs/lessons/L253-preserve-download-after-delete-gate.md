# L253 — Preserve attachment download after delete gate

Date: 2026-11-23 · Area: frontend · Source: review · Status: active
Keywords: qc, attachment, download, delete, permission, fallback

## Symptom

The branch CODE review found that a deletable row hid Unduh when the user lacked delete permissions. The permission gate hid the whole menu.

## Cause

The `<Can>` wrapped the menu containing both Unduh and Hapus without a fallback.

## Rule

Keep direct download available when the delete permission gate denies the menu.

## Guard

`attachment-dialogs.test.tsx` → "keeps direct Unduh when deletable is true but delete permissions are missing" checks the fallback.

## Evidence

Review: `/tmp/qc-count-decision-ux/branch-fe-attach-r1-out.txt`, finding att-F1.
