---
name: frontend-security-review
description: Use when a frontend feature in apps/web/src/features/ or apps/web/src/app/ is done (after frontend-dev-flow Step 9 — UI) and needs a security gate before commit — especially when the feature persists tokens, redirects from a query-string/user-controlled value, renders user-authored content, or adds a VITE_ env var. Catches credential exposure, open redirect, and XSS in the TanStack Start + PASETO Bearer stack.
---

# Frontend Security Review

Security gate after `frontend-dev-flow` Step 9 (UI), before `frontend-testing`.

```
Step 1→...→9 (UI) → [frontend-security-review] → frontend-testing
```

BE is the authorization boundary; this gate covers what only exists on the client — credential storage, redirects, rendered content, and the auth-error handling contract. For authorization itself (route guard / `<Can>` / sidebar), this skill defers entirely to `rbac-permissions` — do not re-derive it here.

## Checklist

### 1. Authorization — delegate, don't re-derive

New route or gated action → satisfy `rbac-permissions` Checklist B (FE section) in full: `beforeLoad` guard, `<Can>` wrap on write controls, sidebar `perm:` entry. Confirm the matching BE `requirePerm` exists — **the FE guard is UX, not the security boundary**; a page that only checks auth client-side is not gated.

### 2. Token & credential storage (REQUIRED)

- [ ] Access token and refresh token are never written to `localStorage` or `sessionStorage` — both are JS-readable, so any XSS on the page (yours or a dependency's) reads them directly
- [ ] Session survives a full page reload via the existing pattern only: in-memory token (`accessTokenAtom`, cleared on reload) + httpOnly refresh-token cookie + silent bootstrap (`resolveAuthToken` in `auth.guard.ts`) — **do not invent a new persistence layer** to make "survive F5" feel snappier
- [ ] `use-local-storage.ts` (`@/hooks`) is for non-sensitive UI state only (table column widths, filter prefs) — never for anything auth-related

```ts
// ❌ any Web Storage for a bearer token — readable by any injected script
sessionStorage.setItem("erp.access_token", token);

// ✅ the pattern already in this codebase — in-memory + cookie bootstrap
// (@/features/auth/auth.store.ts, auth.guard.ts) — nothing new to build
```

### 3. Redirect safety

Any `navigate()` / `window.location.assign()` / `<a href>` driven by a query-string or otherwise user-controlled value must be validated same-origin-relative before use. Reference implementation — `login-form.tsx`:

```ts
!!next && next.startsWith("/") && !next.startsWith("//") && !next.startsWith("/login");
```

Reject (fall back to a safe default) anything that isn't a single leading `/` — a bare `startsWith("/")` alone still admits protocol-relative `//evil.com`.

### 4. Rendering untrusted content

- [ ] No `dangerouslySetInnerHTML` without running the value through a sanitizer (e.g. DOMPurify) with an **allowlist** (`ALLOWED_TAGS`/`ALLOWED_ATTR`), never a denylist/strip-script approach — denylists miss event handlers (`onerror=`) and `data:` URIs
- [ ] Applies to any user-authored free text rendered for *other* viewers (bio, notes, comments) — the viewer is the one exposed, not the author, so "the user typed it themselves" is not a safety argument
- [ ] Currently zero `dangerouslySetInnerHTML` in `apps/web/src` — keep it that way unless a sanitizer ships in the same change

### 5. Client-trust boundary

- [ ] Zod form validation is UX only — never assume it substitutes for BE validation, and never skip handling a mutation's error response on the theory "the form already checked this"
- [ ] Don't branch UI-only logic (e.g. hiding a field) as a stand-in for a real permission check — that's `rbac-permissions` territory (§1)

### 6. Auth error-handling contract

- [ ] 401 → refresh once → retry once (`requestWithAuth` in `@/lib/api`) — no loops, no per-component ad-hoc refresh calls
- [ ] 429 from `/api/auth/refresh` is **not** treated as an invalid session — no session clear, no silent logout; surface a retryable error instead (see `api.ts` / `auth.guard.ts` — a rate-limited refresh is not proof the refresh token is invalid)
- [ ] Query client `retry` excludes 401/403/429 — auto-retrying a rate-limited or auth-rejected request just re-triggers the same block/rejection

### 7. Env / build-time secrets

- [ ] Anything prefixed `VITE_*` is bundled into client JS and readable in the shipped bundle by anyone — never put a real secret behind `VITE_*`, only public config (API base URL, public sheet links)
- [ ] Current legitimate usage: `VITE_API_URL`, `VITE_API_PREFIX`, `VITE_GOOGLE_FG_SHEET_URL` — all non-secret by design; a new `VITE_*` var holding an API key or credential is a review-blocking finding

## Common mistakes

| Mistake | Fix |
|---|---|
| Token in `localStorage`/`sessionStorage` for "F5 persistence" | Use the existing in-memory + httpOnly-cookie bootstrap (`resolveAuthToken`) — the durable fix already exists, don't reinvent a weaker one |
| `next` param passed straight to `navigate()` | Allowlist same-origin relative path — see §3 pattern |
| `dangerouslySetInnerHTML={{ __html: userText }}` raw | DOMPurify with `ALLOWED_TAGS` allowlist, never denylist |
| New `VITE_*` var holding a real credential | Move it server-side (`apps/api` env, proxied through a route) — anything `VITE_*` ships to every visitor's browser |
| 429 on refresh → session cleared / user bounced to login | Distinguish 429 (retryable) from 401 (invalid session) — see §6 |

## Cross-references

`rbac-permissions` — §1 authorization, FE enforcement layers (route guard/`<Can>`/sidebar) | `frontend-service` — `apiFetch`, `ApiClientError`, token bridge | `frontend-code-review` — general quality review (non-security) | `backend-security-review` — BE-side mirror of this gate
