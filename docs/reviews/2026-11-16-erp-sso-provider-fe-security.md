# Frontend security evidence — erp-sso-provider

Branch: `feature/erp-sso-provider-fe` · Plan: `docs/plans/2026-11-16-erp-sso-provider.md` · Tasks: T17–T21
Reviewed range: `5f1600eb..e6e246c6` (37 files under `apps/web/src`) · Reviewer: Claude Code (`claude-sonnet-5-5`), building session
Launch type: checkpoint (findings recorded), then a continuation launch that applied both fixes.

Skill: frontend-security-review
Scope: apps/web/src/features/me/sso, apps/web/src/app/(application)/me/sso, apps/web/src/features/integration-client, apps/web/src/components/layout/sidebar-nav.tsx, apps/web/src/features/rbac/permission/permission-scopes.ts
Findings: 2 low, both fixed (see Remediation). No high or medium finding.
1. Low — `apps/web/src/features/me/sso/components/sso-authorize-page.tsx:60` (FS09 content spoofing). The busy text "Mengarahkan ke {client_id}…" shows the `client_id` query value before the server accepts it. Before the fix, a crafted link could show attacker text (up to 40 characters; the shared schema allows any text) on an ERP page for a short time. The access-denied and inactive messages also name the app by `client_id`, but the server returns those two codes only for an existing client, so that value is a real client code.
2. Low, not a security risk — `apps/web/src/features/me/sso/sso.navigation.ts:3` (correctness). `window.location.assign` keeps `/me/sso/authorize?...` in the history. Back from the satellite app returns to the page, which asks for a new code and redirects again. The user cannot go back. Each Back press also issues one unused code (60 s lifetime, single use).
Remediation: both findings fixed in commit `7fe2e045c`.
1. Fixed. The busy state shows the generic text "Mengarahkan ke aplikasi…" (`apps/web/src/features/me/sso/components/sso-authorize-page.tsx:60`). The two server-confirmed refusal states keep the client code (disposition: accepted, no contract change; `ui.md` on the plan branch uses `{code}`). New UI test: the busy state does not contain `client_id` (`apps/web/src/test/me/sso/sso-authorize-page.test.tsx`, failed first).
2. Fixed. `leaveToApp` calls `window.location.replace` (`apps/web/src/features/me/sso/sso.navigation.ts:4`). New logic test with a stubbed `location` (`apps/web/src/test/me/sso/sso.navigation.test.ts`, failed first: `replace` was not called). No visual check is left for this item.
Re-review: on commit `7fe2e045c`, all exit 0, no pipes. `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/web gate` (337 files, 2696 tests); `bun run --cwd apps/web test:ui -- src/test/me/sso src/test/layout src/test/integration-client` (14 files, 100 tests); `bun .agents/skills/frontend-verify/scripts/verify-greps.ts --include-ui` ("no hit (6a-6i, 1487 added line(s))"); `bun run check:parity` (0 error, 2 warn: new FE module `me/sso` has no BE module until the `be` track merges). `bun run check:security` is the orchestrator gate and was not run here. Finding 1 also removed the unvalidated `client_id` echo that the A05 and A06 lines below refer to.
Status: PASS

## Entry points reviewed: 6

1. `/me/sso/authorize` route → `SsoAuthorizePage` → `useActionSso().authorize` → `ssoService.authorize` → `POST /api/app/me/sso/authorize` (self-service exception, backend S01/S05: no `requirePerm`; verify after the `be` merge). The route has the shell guard only, as `frontend-auth` Checklist B allows under `me/`.
2. Sidebar group "Aplikasi" → `useSsoApps` → `ssoService.apps` → `GET /api/app/me/sso/apps` (self-service; the server filters by BR6 and BR7; verify after merge).
3. Client detail → `SsoSettingsDialog` → `useFormIntegrationClient().updateSso` → `integrationClientService.updateSso` → `PUT /api/app/integration-clients/:code/sso` (`system:integration:manage`).
4. `SsoSecretCreateDialog` → `useActionIntegrationClient().createSsoSecret` → `POST /api/app/integration-clients/:code/sso/secrets` (`system:integration:manage`).
5. `SsoSection` → `useActionIntegrationClient().revokeSsoSecret` → `POST /api/app/integration-clients/:code/sso/secrets/:prefix/revoke` (`system:integration:manage`).
6. Permission editor → `classifyPermission` puts `sso:drp:access` in the scope "SSO — Aplikasi" (no request).

Routes of items 1–5 do not exist in this worktree. The service paths and keys come from `docs/modules/sso/api.md`. Verify them after the `be` merge.

## 🔴 Must fix

None.

## 🟡 Should fix

None open. Findings 1 and 2 above are fixed.

## Coverage (owasp.md)

- Idempotency: n/a — no shared SSO request schema has `idempotency_key`. The authorize request sends one call per page load (a ref guards the StrictMode double effect; `retry: false`). The code is single use (BR4), which is the backend guard.
- Race conditions: not found — no client-side check-then-act. The secret dialog stays open while the request runs, so a late secret never lands in a closed dialog; `Buat secret` is disabled at 2 active secrets (UX only; the backend returns 409).
- N+1: not found — one `GET /me/sso/apps` per session (same query key for the desktop and mobile sidebar, global `staleTime` 15 min). No API call per row or in a loop (FD06).
- A01 Access control / API1 / API5 / API7: not found — every SSO write control sits inside `<Can perm={PERMISSIONS.system.integrationManage}>` and the backend route key is the same (verify after merge). Reader test uses `is_system: false`. The authorize page and the app list are self-service by design.
- A02 Misconfiguration / API8: n/a — no env, proxy, or header change; no `VITE_*` value added.
- A03 Supply chain: n/a — no dependency change.
- A04 Cryptography: n/a — no crypto in the browser. PKCE values come from the satellite app and pass unchanged.
- A05 Injection: not found — no `dangerouslySetInnerHTML`; every value renders as React text. Finding 1 (text spoofing) is fixed. App links check `http:` / `https:` and use `target="_blank"` with `rel="noopener noreferrer"`.
- A06 Insecure design / API6: found and fixed — finding 1 (low). Redirect target: only `redirect_to` from the API, and only after an `http:` / `https:` check (`isSafeRedirectTarget`); the page never redirects on an error.
- A07 Authentication / API2: not found — no token in a URL, a storage, or a log. The one-time code travels only in `redirect_to`; the mutation has `gcTime: 0`, and a test proves the code is not in the mutation cache after `reset()`. The login `next` round trip keeps the authorize query and passes the existing same-origin check (FS04); a router test proves it.
- A08 Data integrity: not found — the settings request is built by a typed converter from the form; the server validates the same shared schema (AC9b). No owner, role, status, or total goes to the API as an authority.
- A09 Logging and alerting: n/a — no `console.*` added. The backend logs satellite logins (BR8).
- A10 Exceptional conditions: not found — the authorize page shows fixed Indonesian texts for 422, 403, 503, 429, and network errors; it renders no server text and no error code (DS-W03). Settings and secret dialogs show `ApiClientError.message` or a field error.
- API3 Object properties: not found — the secret list type carries no hash; the plain secret exists only in the create response and in the dialog state (never in the query cache; tests assert both caches).
- API4 Resource consumption: n/a — no polling, no loop, no upload.
- API9 Inventory: n/a — see "Entry points reviewed".
- API10 Third-party APIs: n/a — the browser calls only the ERP API; the satellite URL is a navigation target, not a fetch.

## ✅ Checked, no issue

- Authorization: self-service pages follow the `me/` exception; the integration client section has the guard of the existing detail route, `<Can>` on every write control, and no sidebar entry is needed. The new key has a scope in `permission-scopes.ts`.
- Tokens: no Web Storage, no server-side store write, no URL token.
- Integrity: no authority fields; no personal data in URLs (the authorize query holds client id, redirect URI, state, nonce, and the PKCE challenge: protocol values, no personal data).
- Rendering: no `dangerouslySetInnerHTML`; no print builder touched.
- Dependencies: none added, so `bun audit` is not needed.
