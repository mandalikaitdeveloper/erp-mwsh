# L201 — Keep QA evidence out of /tmp

Date: 2026-11-20 · Area: process · Source: execution · Status: active
Keywords: qa, evidence, screenshot, tmp, restart, reboot, design-board, uat

## Symptom

The PO Tracking UAT saved 56 screenshots, the harness and its state in `/tmp/purchase-tracking/qa/`. A machine restart on 2026-11-20 deleted `/tmp`. The QA report then cited evidence files that no longer existed.

## Cause

The QA brief put evidence in `/tmp/<topic>/`, the scratch default of `AGENTS.md`. Nothing told the QA agent that evidence must outlive the session until the merge. L094 covered worker reports, not QA evidence.

## Rule

Store QA screenshots, harness and state under .design-board/qa/<topic>/; a restart deletes /tmp.

## Guard

`docs/qa/README.md` → Black box testing: store screenshots under `.design-board/qa/<topic>/` (L199). `.design-board/` is gitignored and survives a restart.

## Evidence

Uptime showed a restart at about 04:24 on 2026-11-20; `ls /tmp/purchase-tracking` failed. The user chose a full UAT rerun with durable evidence.
