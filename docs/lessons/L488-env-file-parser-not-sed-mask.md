# L488 — Read env targets with a parser, not a sed mask

Date: 2026-12-04 · Area: security · Source: execution · Status: active
Keywords: env, DATABASE_URL, credential, sed, mask, quote

## Symptom

A `sed` mask for `DATABASE_URL` printed the local development password into the tool output. The value in the env file had single quotes, and the pattern did not expect them.

## Cause

A text mask depends on the exact shape of the line. The mask failed open: a line that did not match was printed whole.

## Rule

Read an env file with a parser that prints host and database only; a sed mask misses quoted values.

## Guard

none yet. The session now reads env files with a parser that prints only chosen keys, and host and database of a URL. Follow-up: put that parser in `orchestrator` O5.

## Evidence

Session of 2026-12-04, O3 readiness of `docs/plans/2026-12-04-qc-sampling-standard.md`. The value is the password of a local container on 127.0.0.1. It stays in the session transcript.

It happened again on 2026-12-16 in the setup of `docs/plans/2026-12-16-qc-lot-quality-release.md` (N12), with the same single quotes and a local container.
