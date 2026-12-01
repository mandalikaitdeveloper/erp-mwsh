# L365 — Throwaway OIDC key for QA env

Date: 2026-12-01 · Area: tooling · Source: browser · Status: active
Keywords: OIDC_SIGNING_KEYS, env, seed, browser QA, dotenv, single quotes, JWK

## Symptom

The seed of a new browser QA database stopped with
`OIDC_SIGNING_KEYS is required (a private EC P-256 JWK set with a kid per key)`. With a
double-quoted, escaped value, the API then stopped with `OIDC_SIGNING_KEYS must be a JSON JWK set`.

## Cause

The track `.env` came from a copy older than the OIDC provider; `src/config/env.ts` requires the
key outside `NODE_ENV=test`. Bun's `.env` loader kept the backslash escapes inside double quotes.

## Rule

In a QA dev env, generate a throwaway OIDC_SIGNING_KEYS and wrap its JSON in single quotes.

## Guard

None yet. Follow-up: add these steps to step 3 of `frontend-testing` → Browser and E2E gate.
Never copy a real key into a QA env. A real key gives the QA env the signing material of its source env.

1. Create a key pair with `crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"])`.
2. Export the private key as a JWK.
3. Add `kid`, `alg: "ES256"` and `use: "sig"` to the JWK.
4. Put the JWK in a set: `{"keys":[<jwk>]}`. `apps/api/src/lib/oidc-signing.ts:33-43` refuses a JWK without the `keys` array.
5. Write the set as `OIDC_SIGNING_KEYS='<json>'`.

## Evidence

Plan `docs/plans/2026-11-30-rm-model-safety.md`, ledger row `env T17 browser slot`.
