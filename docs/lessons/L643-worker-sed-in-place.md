# L643 — Sonnet workers used sed -i despite the Edit-only rule

Date: 2026-12-22 · Area: tooling · Source: execution · Status: active
Keywords: sed, worker, sonnet, edit, transcript

## Symptom

Sonnet Orca workers of this branch ran `sed -i` on repository files about five times. Their specs said to use the Edit tool only.

## Cause

The spec put the Edit-only rule in one line among many. The model fell back to shell edits for repeated replacements.

## Rule

Read each worker transcript for sed -i before you accept its report; repeat the Edit-only rule in its spec.

## Guard

None yet. The fix specs of this branch repeat the Edit-only rule next to the file list. The orchestrator reads each transcript before it accepts a report.

## Evidence

Worker transcripts of run `run_f03414049dda` (Orca `worker-read`), 2026-12-22; specs under `/tmp/item-s12d-followups/specs/`.
