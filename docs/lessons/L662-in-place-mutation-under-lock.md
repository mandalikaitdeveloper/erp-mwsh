# L662 — Run an in-place mutation only under the shared test lock

Date: 2026-12-25 · Area: process · Source: execution · Status: active
Keywords: mutation, N18, in-place, restore, trap, shared-checkout, heavy-gate, worker

## Symptom

The T75 worker ran its N18 mutations in place in the plan checkout. A bash bug in its script left five mutations in production files for about 3 minutes after it released the heavy-gate lock.

## Cause

Two workers shared one checkout, and the script restored the files only on its success path. Another runner could take the lock and test the mutated code.

## Rule

Mutate a shared checkout only while you hold its test lock, with a trap that restores before you release it.

## Guard

Every integration spec of the orchestrator now says: mutate in place only while holding the lock, restore with a trap, and show an empty `git diff` before the release. No script check yet.

## Evidence

`/tmp/recommendation-revision/integration/T75-report.md` → Incident; plan ledger row T75 (`2b75b63dfa`).
