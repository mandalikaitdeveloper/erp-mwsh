# L575 — Disable external IO on clone builds

Date: 2026-12-19 · Area: tooling · Source: build · Status: active
Keywords: clone, production, dump, worker, google, sheet, sync, credentials, s3, gate, rehearsal

## Symptom

In the S12c-2 rehearsal, the side A worker ran on a clone of the production database with the development env file.
A pair call queued `rm-sheet-sync` jobs. The jobs opened the real Google Sheet of the deployment, because the clone
holds the production sheet ids and the development env file holds valid Google credentials. All 8 jobs failed on the
header check, so nothing was written. A matching header would have written clone data to a production sheet.

## Cause

A production clone carries every outbound target (sheet ids, webhook and integration settings). The development env
file carries working credentials. The S12c-1 harness blanked only the S3 settings.

## Rule

Start every API and worker on a production clone with empty `GOOGLE_*` credentials, sheet sync off, and dummy S3 values.

## Guard

The S12c-2 start script (`/tmp/item-s12c2/bin/start.sh`, plan S12c-2 N4) sets these values for each clone process.
No repo check yet; the runbook §6 and plan N4 name the rule.

## Evidence

Plan `docs/plans/2026-12-19-item-s12c2-rehearsal.md` ledger (incident row, T8); worker log of the mandalika run.
