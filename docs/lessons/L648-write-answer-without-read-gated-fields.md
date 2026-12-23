# L648 — Keep read-gated fields out of write answers

Date: 2026-12-22 · Area: security · Source: review · Status: active
Keywords: S05, API3, read permission, write answer, replay, projection, idempotency

## Symptom

CODE review round 1 of the be track, F1 (high): an account with `qc:incoming:receive` and without `qc:incoming:read` changed a supplier batch and got every Berita Acara text in the answer. The stored result kept the texts for each replay.

## Cause

Every write of one resource answers with the shared detail projection. A field that was added to that projection reached all ten writes, whose permission keys differ from the read key.

## Rule

Return a field behind a read permission only from that read, never from a write answer or its replay.

## Guard

`apps/api/src/test/qc/incoming/incoming.hold-action-answers.test.ts` checks the answer, the replay, and the stored result of all ten writes. No general check exists yet.

## Evidence

Finding `docs/reviews/2026-12-22-qc-hold-texts-code-be-r1.md` F1; fix `8104ba888`.
