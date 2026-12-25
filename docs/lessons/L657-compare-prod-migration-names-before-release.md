# L657 — Compare production migration names before a release

Date: 2026-12-25 · Area: database · Source: verify · Status: active
Keywords: migration, rename, release, _prisma_migrations, P3018, back-merge, L138

## Symptom

The D9 T23 rehearsal ran `migrate deploy` of `staging` on a fresh production dump (production at `6ce6ff131`). It failed with P3018 at `20261221090000_qc_count_notification_type`: enum label `QC_COUNT_DIFFERENCE` already exists.

## Cause

The QC back-merge renamed 17 main migrations (`20261216074707` to `20261221152205`) because its Q1 answer said they were not deployed. Main was deployed later, so production holds the old names. Every release of `staging` to `main` now applies those folders a second time.

## Rule

Before a release rehearsal, compare production _prisma_migrations names with the migration folder; renamed applied folders fail deploy.

## Guard

The `branch-finish` line of L138 now asks for a read of production `_prisma_migrations` before a rename. No script check yet; the release owner reconciles the 17 names before release 1.

## Evidence

`/tmp/po-cancel-allocation-unit/rehearsal/mandalika/run.log` (first run, P3018); map of the 17 names in `/tmp/po-cancel-allocation-unit/rehearsal/rename-map.txt`; D9 plan ledger row T23.
