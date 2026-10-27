# L053 — Vite /api proxy returns 404 in a browser check

Date: 2026-10-27 · Area: tooling · Source: browser · Status: active
Keywords: proxy, vite, nitro, cors, ipv6, browser, VITE_API_URL, login

## Symptom

The login page of a worktree web dev server showed "Auth request gagal (500)". `curl -X POST http://localhost:3021/api/auth/refresh` returned a 404 HTML page, and so did the second dev server on :3001. The API answered 401 on `[::1]:3000` and refused `127.0.0.1:3000`.

## Cause

With `VITE_API_URL` empty, the browser calls `/api` on the web origin (`apps/web/src/lib/ssr.ts:17,22`). The `server.proxy` block in `apps/web/vite.config.ts` does not serve that call. The request reaches the app router and gets a 404 [Likely: nitro dev handler]. The running API also listened on IPv6 only and allowed one CORS origin (`CORS_ORIGINS` in its `.env`).

## Rule

For a browser check, set VITE_API_URL to the API origin and serve the web on a CORS_ORIGINS port.

## Guard

None yet. Follow-up: fix the dev proxy, or change `frontend-testing` → Browser and E2E gate step 4. That step still says the cookie reaches the API only through the proxy.

## Evidence

Ledger of `docs/plans/2026-10-26-sidebar-regroup.md`, row `verify | dev env probe` (2026-10-27): the curl commands and their results, the listen addresses, and the `CORS_ORIGINS` value. Row `verify | browser`: web on :3101 with `VITE_API_URL=http://localhost:3000` worked. The dev servers were stopped afterwards, so the probe cannot be rerun on the final head.
