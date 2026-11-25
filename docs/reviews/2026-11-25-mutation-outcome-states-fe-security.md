# Frontend security evidence — mutation outcome states

Skill: frontend-security-review
Scope: apps/web/src/lib, apps/web/src/hooks, apps/web/src/components/ui, apps/web/src/features/purchase/tracking, apps/web/src/app/(application)/purchase/tracking (apps/web)
Findings: 1. `apps/web/src/features/purchase/tracking/components/tracking-shipment-outcome.tsx:46` — the `Kirim Ulang` write control is not wrapped in `<Can perm={TRACKING_WRITE}>` (FS01).
Remediation: Wrap `Kirim Ulang` in `<Can perm={TRACKING_WRITE}>`. Add a read-only UI assertion. The control requires a pending attempt with the exact current identity scope. The API still enforces `trackingWrite`; no bypass was observed. This finding remains open because this launch must not apply security fixes.
Re-review: Reviewed the changed frontend diff, auth path, tracking route, service chain, and replay code. Final required checks and their output appear below. `git diff --check aacaf4f41..HEAD -- apps/web` exited 0. The first full UI run exposed a stale test mock. Its adapter was updated without changing assertions, and the final UI run passed. The initial grep check found deprecated `fetchQuery` calls in a new test. These now use `query`, and the final grep check found no hits.
Status: CHECKPOINT — one low FS01 finding remains open for orchestrator follow-up.

## Entry points reviewed

- `route.tsx` → `TrackingDetail` → `TrackingShipmentSheet` → `useFormTrackingShipment` → `tracking.service.createShipment` / `updateShipment` → `tracking.route.ts` POST / PATCH.
- The write routes require `purchase.trackingRead` and `purchase.trackingWrite`, validate path and request bodies, and call the existing shipment handlers.
- `TrackingDetail` owns the in-memory pending attempt and the saved-but-stale notice. Production and arrival retain their command-key flows through the shared hook.

## Checklist

- Authorization: The route guard checks tracking and PO-category read access. The sidebar requires those grants. Existing write controls use `Can`. The resend control is the FS01 finding above. API routes use the matching registered keys.
- Tokens and session: No token, auth store, or refresh flow changed. Tracking scope contains account identifiers and grants. It does not contain tokens. Pending command data stays in React state.
- Transport and auth errors: Writes use the `apiFetch` service. The opt-in flag preserves shared auth retries. No component-level refresh or cookie-only `/api/app` request was added.
- Environment and bundle: No environment value, dependency, or lockfile changed.
- Rendering: No unsafe HTML, dynamic URL, print builder, or log statement was added. React renders notice text as text.
- Redirects: No redirect behavior changed. The existing fixed list link uses the typed router route.
- Errors: Unknown errors use a generic Indonesian message. No stack or request body is rendered. API messages use `ApiClientError.message`.
- Client trust and integrity: Request bodies use form values, the expected revision, and the idempotency key. They contain no owner, permission, PO status, or client total authority. The pending attempt binds payload, key, identity, and post-replay codes.
- Uploads and downloads: No upload or download flow changed. The existing arrival upload remains separate.
- Dependencies: No package changed, so no dependency audit was required.

## Findings

### 🟡 Should fix

1. **`apps/web/src/features/purchase/tracking/components/tracking-shipment-outcome.tsx:46` — resend lacks the explicit UI permission wrapper (FS01).** The attempt and identity checks constrain the button. The API remains the authority. Wrap the resend button in `Can`. Add a read-only UI assertion in a follow-up.

## Coverage (owasp.md)

- Idempotency: not found: create and update send a generated key. Uncertain state keeps the original payload and key. Resend reuses both. Only per-command post-replay codes release the attempt. The API replay check runs before lifecycle checks.
- Race conditions: not found: submit and resend have in-flight guards. The sheet guards same-turn submit and close races. The API command uses a PO lock and idempotency replay.
- N+1: not found: service tests assert exact API calls. No request runs per row or in a loop. Refresh targets use cached query keys for the current PO.
- A01 Access control / API1 / API5 / API7: found: one low FS01 gap at the resend control. The route guard and backend checks remain. No BOLA bypass or user-supplied URL fetch was found. Tenant isolation is n/a (S09).
- A02 Misconfiguration / API8: not found: no CORS, security header, body-limit, or route configuration changed. The existing absence of web CSP remains unchanged (FS08).
- A03 Supply chain: n/a: no dependency or lockfile changed; `check:audit` is not required for this diff.
- A04 Cryptography: not found: token handling and secrets are unchanged. No secret was added. Command UUIDs are identifiers, not credentials.
- A05 Injection: not found: no SQL, log string, CSV, formula, raw HTML, or print builder changed. React escapes notice text.
- A06 Insecure design / API6: not found: the lost-answer path locks payload and key until replay or a listed post-replay response. No sensitive business flow was added.
- A07 Authentication / API2: n/a: no login, refresh, credential, or authentication route changed.
- A08 Data integrity: not found: frontend retries preserve the original idempotent command. No backend write, activity log, job, transaction, or outbox code changed.
- A09 Logging and alerting: not found: no logging or alerting code changed. Changed frontend source adds no `console.*` call or secret logging.
- A10 Exceptional conditions: not found: transport uncertainty is explicit. Unknown errors stay generic. Refresh failure does not mark a committed mutation as failed.
- API3 Object properties: not found: shipment requests use shared schemas. They contain no owner, role, permission, status, or total authority.
- API4 Resource consumption: not found: no unbounded request or retry loop was added. Mutation retry remains zero.
- API9 Inventory: n/a: no API route was added or changed.
- API10 Third-party APIs: n/a: no external service call was added or changed.

## Required command output

### `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/web gate` — exit 0

```text
$ bun run check && bun run test:logic
$ bun run check:conventions && bun run check:arch && bun run typecheck
$ bun scripts/check-conventions.ts
src/features/forecast/components/columns.tsx:1: [F003] Component file is 414 lines (limit 400) — split per frontend-ui skill (Splitting a large component) (warn)
src/features/integration-client/integration-client-form.schema.ts:61: [F005] 'IntegrationSsoFormSchema' is defined locally with z.object(...) instead of imported from @erp/shared (SP4 migration debt — see frontend-api-client) (warn)

0 error, 2 warn
$ vitest run --testTimeout 60000 src/test/arch/

 RUN  v4.1.12 /Users/mandalikait/orca/workspaces/erp-flamboyan/mutation-outcome-fe/apps/web

 Test Files  4 passed (4)
      Tests  10 passed (10)
   Start at  13:14:17
   Duration  4.98s (transform 82ms, setup 239ms, import 277ms, tests 4.80s, environment 0ms)

$ tsc --noEmit
$ vitest run --config vitest.logic.config.ts

 Test Files  442 passed (442)
      Tests  3890 passed (3890)
   Start at  13:14:34
   Duration  18.98s (transform 23.16s, setup 24.48s, import 93.56s, tests 34.72s, environment 42.77s)
```

### `bun run --cwd apps/web test:ui src/test/purchase/tracking src/test/components/ui` — exit 0

```text
$ vitest run --config vitest.ui.config.ts src/test/purchase/tracking src/test/components/ui

 RUN  v4.1.12 /Users/mandalikait/orca/workspaces/erp-flamboyan/mutation-outcome-fe/apps/web

 Test Files  15 passed (15)
      Tests  264 passed (264)
   Start at  13:15:30
   Duration  5.86s (transform 2.98s, setup 1.05s, import 9.81s, tests 13.80s, environment 4.82s)
```

### `bun .agents/skills/frontend-verify/scripts/verify-greps.ts --include-ui` — exit 0

```text
verify-greps: no hit (6a-6i, 1705 added line(s))
```

### `bun run --cwd apps/web test:logic` — exit 0

```text
$ vitest run --config vitest.logic.config.ts

 RUN  v4.1.12 /Users/mandalikait/orca/workspaces/erp-flamboyan/mutation-outcome-fe/apps/web

 Test Files  442 passed (442)
      Tests  3890 passed (3890)
   Start at  13:15:07
   Duration  20.76s (transform 27.89s, setup 26.42s, import 106.81s, tests 36.30s, environment 46.13s)
```

### `bun run --cwd apps/web typecheck` — exit 0

```text
$ tsc --noEmit
```
