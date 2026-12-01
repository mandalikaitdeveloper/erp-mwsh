# L372 — Parse env URLs, never sed-redact

Date: 2026-12-01 · Area: security · Source: execution · Status: active
Keywords: DATABASE_URL, secret, redact, sed, password, env, leak

## Symptom

On 2026-11-30 a `sed` command had to hide the password in `apps/api/.env`. It printed the full
`DATABASE_URL` of the local development database instead, with its password, into the tool output.

## Cause

The pattern expected an unquoted value. The file quoted the value, so the pattern did not match,
and `sed` printed the line unchanged. A failed redaction fails open.

## Rule

Print an env URL only through a URL parser that keeps host, port, and database; never redact with sed.

## Guard

None yet.

1. Read the value with `new URL(...)`.
2. Print only `hostname`, `port`, and the database name.
3. Pass a password to `psql` or `createdb` through `PGPASSWORD`, never on the command line.

## Evidence

The owner was told on 2026-11-30 and advised to rotate the local password. This lesson does not
repeat the value, and no ledger row holds it.
