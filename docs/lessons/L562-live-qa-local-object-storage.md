# L562 — Live QA uploads failed because the S3 keys in .env were refused

Date: 2026-12-16 · Area: process · Source: browser · Status: active
Keywords: qa, live, s3, minio, upload, storage

## Symptom

The S4-2b/c joint live QA stopped at step 01: every upload answered 502 StorageError; a Bun probe returned InvalidAccessKeyId for the S3 keys in apps/api/.env.

## Cause

The local .env carried S3 keys that the provider refused; earlier live QA runs had avoided uploads, so nobody noticed.

## Rule

Probe the storage before a live QA with uploads; on a refusal, run a local MinIO through env overrides.

## Guard

The QA env note (.design-board/qa/item-s4-2bc-qc-warehouse/env.md) records the MinIO setup: MinIO on 127.0.0.1:9100, a bucket, and the QA API started with S3_* overrides; the rerun passed. None yet in a skill.

## Evidence

docs/qa/2026-12-15-item-s4-2bc-qc-warehouse.md → Environment; plan c ledger row T24.
