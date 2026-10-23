# L028 — List build-time env files as Turbo inputs

Date: 2026-10-23 · Area: tooling · Source: review · Status: active
Keywords: turbo, cache, env, vite, build, inputs

## Symptom

CODE review r1 of the brand config (F1, medium): the web build reads `VITE_BRAND_NAME` from `apps/web/.env`. `turbo run build --dry=json` listed only `.env.example` as an input, so a brand change could restore the cached bundle of another brand.

## Cause

Turborepo hashes only git-tracked files by default. A gitignored `.env` is not in the hash, and Strict env mode drops `VITE_*` values that `env` does not list.

## Rule

When a build reads a gitignored env file, list it as a Turbo task input and its vars as env.

## Guard

`turbo.json` → `@erp/web#build` with inputs `$TURBO_DEFAULT$`, `.env*` and env `VITE_*`. No script check yet.

## Evidence

`docs/reviews/2026-10-23-brand-config-code-branch-r1.md` F1; dry-run hash changes with `.env` and with an exported `VITE_BRAND_NAME`.
