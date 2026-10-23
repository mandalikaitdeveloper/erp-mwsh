# L023 — Name the target database before any data step

Date: 2026-10-22 · Area: process · Source: user · Status: active
Keywords: database, production, dev, env, target

## Symptom

The user asked to build the anchor groups on production. The agent had only the dev database URL and suggested the dev database might be the production one. The user corrected it sharply.

## Cause

After the dev database moved to a remote host, the agent kept reasoning from the one URL it had instead of asking which database the user meant.

## Rule

Before a data step, state the exact target database (dev, test, or production) and never assume one.

## Guard

Every data prompt and script prints the target host and database name and asks the user to confirm it before any read or write. The data-sync prompt of 2026-10-22 carries this step. none yet as a script check.

## Evidence

Session 2026-10-22 00:57–00:58 WIB; user message "bukan itu kan dev … bukan production".

Repeat on 2026-10-23 (`feature/recommendation-approval`): `backend-verify` ran the full API suite against the remote test database in `apps/api/.env.test`. Hooks timed out, and the user asked why it was not local. Read `DATABASE_URL` of `.env.test` before a suite run.
