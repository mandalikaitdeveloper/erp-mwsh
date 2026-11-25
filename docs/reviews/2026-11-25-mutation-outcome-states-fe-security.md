# Frontend security evidence — mutation outcome states

Skill: frontend-security-review
Scope: (apps/web)
Findings: 1. Resolved low FS01 at \`tracking-shipment-outcome.tsx:46\`: resend was not wrapped in \`<Can perm={TRACKING_WRITE}>\`. 2. Resolved medium FS12 at \`mutation-outcome.ts:8\`: an untyped error after a successful send could unlock the form and discard its attempt.
Remediation: Finding 1 is fixed in commit \`dc44b0437\` by gating resend with \`Can\`; its UI test confirms a read-only user sees no resend action. Finding 2 is fixed in commit \`dc44b0437\` by classifying non-\`ApiClientError\` errors as uncertain; classifier and hook tests confirm the attempt key and payload remain locked after post-send mapping failure.
Re-review: Finding 2 scenario: the command send resolves, then result mapping throws a \`TypeError\`; previously the hook marked failure, discarded the attempt, and allowed a changed payload. The hook now retains the pending attempt and rejects another payload. O2 and O3 were also resolved in \`dc44b0437\`; approved generic copy is used for uncertain outcomes, and resend uses the success variant. Final check outputs appear below. \`git diff --check\` exited 0.
Re-review: CODE review r1 fix dispatch. The fixes touch the identity, key, and resend paths, so each was checked again. A pending attempt now reaches only the hook and sheet of its own shipment target, so viewing another shipment can no longer clear it and free a new key. The outcome layer reads the identity through a ref and by value at each send, wraps a stale refresh session as an unknown identity outcome, and never leaves a resendable attempt after an identity change. A refused send returns an explicit result, so no success toast shows without a send. No token, storage, redirect, or permission check changed. Final outputs appear below.
Re-review: CODE review r2 fix dispatch. The fixes touch the identity, key, and in-flight lock paths. The uncertain lock and the in-flight flag now live in refs, so a `submit` or `resend` reference from an earlier render cannot send a new key. The page owner holds the command attempt from the moment its send starts (phase sending, then uncertain), keeps it when a terminal read removes the sheet, and refuses a discard while a send runs. While an attempt exists, every other shipment sheet is read-only, so no second attempt can be dropped and re-sent with a new key. A post-commit refresh failure never changes a confirmed save. No token, storage, redirect, or permission check changed. Final outputs appear below.
Re-review: CODE review r3 refactor. The attempt state machine was replaced, so identity, key, and lock paths were checked again. The page now holds one attempt slot per PO page (`key={poSlug}`); every change of the attempt is a compare-and-set on its key, so a late answer of an old session, another PO, or an unmounted sheet cannot change or release another attempt, and so cannot free a second send with a new key. The send claims the slot by key before it is queued, so a send that waits offline already holds the lock. A resend rejection is stored in the slot with its key: an access block removes Kirim Ulang for every sheet, and a listed post-replay code is shown by the mounted sheet before the command is released. No token, storage, redirect, or permission check changed. Final outputs appear below.
Re-review: CODE review r4 fix dispatch. The fixes touch the key, identity, and release paths of the attempt slot. A send now leaves only while the slot still holds its claimed key in the phase sending, and it uses exactly that key, so an identity round trip while it waited offline sends nothing under a key the slot does not hold. `acknowledge` takes the key of the shown rejection and releases the slot only for that key and only for a listed post-replay code or a confirmed first-send failure, so a 429, a generic validation error, or a stale key cannot free a second send with a new key. A refresh counts only the fetch it started itself. The accepted risks of BR15 (navigation away, an identity round trip) are unchanged and tracked as AB5 and AB6 with backlog B8. No token, storage, redirect, or permission check changed. Final outputs appear below.
Re-review: CODE review r5 fix dispatch. The fixes touch the key, release, and refresh paths again. A refresh counts only a fetch it started itself: a fetch that another caller replaced, or that joined a second refresh, no longer reports a fresh result, so no false saved-and-fresh state shows. After a rejected first send is shown in a restored sheet, the receiving hook takes over the key and payload, so an identical retry sends the first key and a changed payload a new one; a release code such as IDEMPOTENCY_CONFLICT is never taken over. Rejection details of a read-only sheet show as a form-level message, and the slot is freed only in the effect after the render that holds it. A load error that replaces the form shows the confirmed rejection with a close action that frees the slot, so the page is never locked. The texts are generic and carry no request body, key, or token. The static-staleTime skip of `refetchQueries` is kept. No token, storage, redirect, or permission check changed. Final outputs appear below.
Status: PASS

## Entry points reviewed

- \`route.tsx\` → \`TrackingDetail\` → \`TrackingShipmentSheet\` → \`useFormTrackingShipment\` → \`tracking.service.createShipment\` / \`updateShipment\` → \`tracking.route.ts\` POST / PATCH.
- The write routes require \`purchase.trackingRead\` and \`purchase.trackingWrite\`, validate path and request bodies, and call the existing shipment handlers.
- \`TrackingDetail\` owns the in-memory pending attempt and the saved-but-stale notice. Production and arrival retain their command-key flows through the shared hook.

## Checklist

- Authorization: The route guard checks tracking and PO-category read access. The sidebar and resend action require the matching grants. API routes use the matching registered keys.
- Tokens and session: No token, auth store, or refresh flow changed. Tracking scope contains account identifiers and grants. It does not contain tokens. Pending command data stays in React state.
- Transport and auth errors: Writes use the \`apiFetch\` service. The opt-in flag preserves shared auth retries. No component-level refresh or cookie-only \`/api/app\` request was added.
- Environment and bundle: No environment value, dependency, or lockfile changed.
- Rendering: No unsafe HTML, dynamic URL, print builder, or log statement was added. React renders notice text as text.
- Redirects: No redirect behavior changed. The existing fixed list link uses the typed router route.
- Errors: Unknown errors after a send remain uncertain and show generic Indonesian copy. No stack or request body is rendered. Expected API messages remain visible for resend rejections.
- Client trust and integrity: Request bodies use form values, the expected revision, and the idempotency key. They contain no owner, permission, PO status, or client total authority. The pending attempt binds payload, key, identity, and post-replay codes.
- Uploads and downloads: No upload or download flow changed. The existing arrival upload remains separate.
- Dependencies: No package changed, so no dependency audit was required.

## Findings

### 🟡 Should fix — resolved

1. **FS01, low — resend lacked the explicit UI permission wrapper.** The original location was \`apps/web/src/features/purchase/tracking/components/tracking-shipment-outcome.tsx:46\`. Commit \`dc44b0437\` wraps the action in \`<Can perm={TRACKING_WRITE}>\`; the read-only UI test confirms \`Kirim Ulang\` is absent.
2. **FS12, medium — untyped post-send errors could unlock a mutation.** If \`execute\` resolved the send and result mapping then threw a \`TypeError\`, the classifier returned failure. The hook discarded the pending key and payload, allowing a different command while the first might have committed. Commit \`dc44b0437\` classifies untyped errors as uncertain. The hook keeps the pending key and payload and refuses a changed payload; errors before attempt creation still use the existing failure path.

O2 was fixed in \`dc44b0437\`: uncertain 5xx responses use the approved generic message, while identity, access-denial, and resend-rejection messages retain their specified handling. O3 was fixed in the same commit: \`Kirim Ulang\` uses the success button variant.

## Coverage (owasp.md)

- Idempotency: not found: create and update send a generated key. Uncertain state keeps the original payload and key. Resend reuses both. Only per-command post-replay codes release the attempt. The API replay check runs before lifecycle checks.
- Race conditions: not found: submit and resend have in-flight guards. The sheet guards same-turn submit and close races. The API command uses a PO lock and idempotency replay.
- N+1: not found: service tests assert exact API calls. No request runs per row or in a loop. Refresh targets use cached query keys for the current PO.
- A01 Access control / API1 / API5 / API7: not found: the resend control now requires \`TRACKING_WRITE\`. The route guard and backend checks remain. No BOLA bypass or user-supplied URL fetch was found. Tenant isolation is n/a (S09).
- A02 Misconfiguration / API8: not found: no CORS, security header, body-limit, or route configuration changed. The existing absence of web CSP remains unchanged (FS08).
- A03 Supply chain: n/a: no dependency or lockfile changed; \`check:audit\` is not required for this diff.
- A04 Cryptography: not found: token handling and secrets are unchanged. No secret was added. Command UUIDs are identifiers, not credentials.
- A05 Injection: not found: no SQL, log string, CSV, formula, raw HTML, or print builder changed. React escapes notice text.
- A06 Insecure design / API6: not found: the lost-answer path locks payload and key until replay or a listed post-replay response. Untyped errors after an attempt exists remain uncertain.
- A07 Authentication / API2: n/a: no login, refresh, credential, or authentication route changed.
- A08 Data integrity: not found: frontend retries preserve the original idempotent command. Unknown post-send errors retain the attempt. No backend write, activity log, job, transaction, or outbox code changed.
- A09 Logging and alerting: not found: no logging or alerting code changed. Changed frontend source adds no \`console.*\` call or secret logging.
- A10 Exceptional conditions: not found: transport uncertainty is explicit. Unknown post-send errors stay generic and uncertain. Refresh failure does not mark a committed mutation as failed.
- API3 Object properties: not found: shipment requests use shared schemas. They contain no owner, role, permission, status, or total authority.
- API4 Resource consumption: not found: no unbounded request or retry loop was added. Mutation retry remains zero.
- API9 Inventory: n/a: no API route was added or changed.
- API10 Third-party APIs: n/a: no external service call was added or changed.

## Required command output

Captured after the CODE review r5 fix dispatch (commits `34ee13767`, `fe5159994`, `4a9ac0f02`, `4f4081fd8`).

### \`NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/web gate\` — exit 0

~~~text
$ bun run check && bun run test:logic
$ bun run check:conventions && bun run check:arch && bun run typecheck
$ bun scripts/check-conventions.ts
src/features/forecast/components/columns.tsx:1: [F003] Component file is 414 lines (limit 400) — split per frontend-ui skill (Splitting a large component) (warn)
src/features/integration-client/integration-client-form.schema.ts:61: [F005] 'IntegrationSsoFormSchema' is defined locally with z.object(...) instead of imported from @erp/shared (SP4 migration debt — see frontend-api-client) (warn)

0 error, 2 warn
$ vitest run --testTimeout 60000 src/test/arch/

 RUN  v4.1.12 /Users/mandalikait/orca/workspaces/erp-flamboyan/mutation-outcome-fe2/apps/web


 Test Files  4 passed (4)
      Tests  10 passed (10)
   Start at  16:14:14
   Duration  4.75s (transform 73ms, setup 196ms, import 297ms, tests 4.55s, environment 0ms)

$ tsc --noEmit
$ vitest run --config vitest.logic.config.ts

 RUN  v4.1.12 /Users/mandalikait/orca/workspaces/erp-flamboyan/mutation-outcome-fe2/apps/web


 Test Files  445 passed (445)
      Tests  3969 passed (3969)
   Start at  16:14:32
   Duration  18.83s (transform 22.24s, setup 24.32s, import 90.62s, tests 35.48s, environment 42.82s)
~~~

### \`bun run --cwd apps/web test:ui\` — exit 0

~~~text
$ vitest run --config vitest.ui.config.ts

 RUN  v4.1.12 /Users/mandalikait/orca/workspaces/erp-flamboyan/mutation-outcome-fe2/apps/web

Not implemented: Window's scrollTo() method
Not implemented: Window's scrollTo() method
Not implemented: Window's scrollTo() method
Not implemented: Window's scrollTo() method
Not implemented: Window's scrollTo() method
Not implemented: Window's scrollTo() method
Not implemented: Window's scrollTo() method
Not implemented: Window's scrollTo() method
Not implemented: Window's scrollTo() method
Not implemented: Window's scrollTo() method
Not implemented: Window's scrollTo() method
Not implemented: Window's scrollTo() method
Not implemented: Window's scrollTo() method
Not implemented: Window's scrollTo() method

 Test Files  294 passed (294)
      Tests  2877 passed (2877)
   Start at  16:14:54
   Duration  49.04s (transform 23.10s, setup 16.98s, import 204.65s, tests 294.42s, environment 80.04s)
~~~

### \`bun .agents/skills/frontend-verify/scripts/verify-greps.ts --include-ui\` — exit 0

~~~text
verify-greps: no hit (6a-6i, 4893 added line(s))
~~~

### \`bun run check:parity\` — exit 0

~~~text
$ bun scripts/check-parity.ts
enum-parity: 0 error
module-parity: 0 warn

0 error, 0 warn
~~~

### \`bun run --cwd apps/web build\` — exit 0

~~~text

✓ built in 445ms
ℹ Generated .output/nitro.json

[nitro] ✔ You can preview this build using npx vite preview
~~~
