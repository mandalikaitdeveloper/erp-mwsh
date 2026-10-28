# L058 — Restored dump breaks /me without S3 settings

Date: 2026-10-28 · Area: tooling · Source: browser · Status: active
Keywords: browser, s3, presign, avatar, me, 500, restore, dump, login

## Symptom

After login on the dev app with a restored production dump, the app went back to `/login`. The
API log showed `GET /api/app/me 500` with "Missing S3 credentials".

## Cause

Production users have avatar keys. `toProfileDTO` presigns the avatar URL
(`apps/api/src/modules/application/me/me.service.ts:151`). Bun's S3 presign throws when the key,
the secret, and the endpoint are empty, as in the local `.env`.

## Rule

Give the dev API dummy S3 settings before a browser check on a restored production dump; /me presigns avatars.

## Guard

- None yet.
- For a browser check, start the API with dummy local values:
  `S3_ACCESS_KEY_ID=local-dev S3_SECRET_ACCESS_KEY=local-dev S3_ENDPOINT=http://127.0.0.1:9`.
  The presign runs locally, so `/me` answers 200. Only the avatar image fails.
- Follow-up: `/me` should not fail when S3 is not configured.

## Evidence

- N6 browser check of `docs/plans/2026-10-28-print-popup-low-spec-render.md`.
- API log of the worktree API on port 3010, 2026-10-28.
- Also name the browser window for the login. The first login ran in the user's own Chrome, not
  in the CDP window.
