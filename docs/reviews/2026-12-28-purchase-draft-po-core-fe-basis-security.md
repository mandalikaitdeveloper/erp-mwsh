# Frontend Security Review — purchase-draft-po-core, track fe-basis (T14, T15)

Scope: bf7ec251bb..HEAD — apps/web/src/features/purchase/po, apps/web/src/features/forecast/recommendation, apps/web/src/components/ui/blocker-strip.tsx
Skill: frontend-security-review
Findings:
1. `apps/web/src/features/purchase/po/use.po-bulk-submit.ts:20` with `po.service.ts` (`bulkSubmit`) — FS12, FD03 (severity: low). The service opts into
   `throwOnUnknownOutcome`, so a lost answer throws `ApiOutcomeUnknownError`. The mutation declares `ApiClientError` as its error type
   (the T14 Verification text). The declared type is wrong at runtime. The consumer (fe-list T36, the bulk dialog) reads
   `error.status` or `error.message` as an `ApiClientError`, so it can show "gagal" for a batch that may have committed. The key
   stays for the same payload (`keyFor`), so a resend replays safely. Nothing leaks and nothing double-submits in this track.
2. `apps/web/src/features/purchase/po/po.service.ts` (`bulkSubmit` has an optional `isCurrent`) and `use.po-bulk-submit.ts` — FS12 (severity: low).
   The hook never passes `isCurrent`, so an account switch while the request runs is not detected. The backend scopes the key per
   actor, so the server does not mix accounts. The risk is only a stale result on screen for the other account.
Remediation:
1. Type the mutation error as `ApiClientError | ApiOutcomeUnknownError` and have the bulk dialog (T36) show the "Kirim Ulang"
   uncertain state with the same payload, or drop `throwOnUnknownOutcome` from `bulkSubmit`. Prefer the first: it keeps the
   lost-answer signal that DS-M07 needs.
   Disposition: accepted and fixed in e26e0b9aaa. `useActionPoBulkSubmit` (`use.po-bulk-submit.ts`) runs the command on `useCommandOutcome`
   with its own attempt slot, as `useFormPurchaseOrderPayment` does. A lost answer gives `status: "uncertain"` and `canResend`;
   `resend()` sends the same key and payload; `response` holds the confirmed result. The older plain mutation hook
   `useActionBulkSubmitPurchaseOrders` stays with its tests, now typed `ApiClientError | ApiOutcomeUnknownError`, and is marked
   `@deprecated`; the bulk dialog (fe-list T36) uses the new hook and removes the old one with its tests.
2. Pass `isCurrent` from the dialog (read the auth scope at each send, as `useActionPoDeleteDraft` does) when T36 wires the hook.
   Disposition: accepted and fixed in e26e0b9aaa. The primitive builds the guard from `authScopeFromStore` and the hook passes it to
   `poService.bulkSubmit(body, isCurrent)`. The test switches the account during the request: the guard turns false, the service
   rejects with the identity error, and `response` stays null.
Re-review: `use.po-bulk-submit.test.tsx` 13 tests (5 new: UUID key and guard to the service, lost answer then Kirim Ulang with the same key and payload, confirmed refusal, account switch drops the result, list invalidation), `use.po-recommendation-reads.test.tsx` has the new writer, web gate 632 files and 7857 tests green, `test:ui src/test/purchase/po` 90 files and 1198 tests green, verify-greps no hit. The scan output: `bun run check:security -- --base 6649d736145b19920df8cbcd41902ccf1aeacd61 --head HEAD` prints `security-quality: PASS (56 changed files, 1 security scope(s))`.
Section result: Authorization — no new screen, route, sidebar entry, or write control in this track. The new reads
(`history`, `purchaseTotals`) and the write (`bulkSubmit`) are services and hooks only. Their permission gates are `requireAnyPerm`
on the API routes (api.md) and `<Can>` or route guards in the consumers (fe-list T36, fe-object, fe-legacy T57): verify after merge.
Section result: Tokens and session — no Web Storage, no token, no cookie, no `import.meta.env`, no server-side store write in the diff.
Section result: Transport — every call goes through `apiFetch` in a service (FA02). No new `fetch`, no per-component refresh.
Section result: Rendering — no `dangerouslySetInnerHTML`, no print builder, no `href` or `src` from user data. `BlockerStrip` renders
static Indonesian text from code maps and a line count; the item slugs never reach the DOM. Texts render as React text nodes.
Section result: Redirects and URLs — no redirect or `navigate` in the diff. The history path uses `encodeURIComponent(slug)`; query
params are `tab`, `page`, `take`, and the unit triple (ids, slugs, enums). No personal data in a URL (FS11). `scope` is dropped when `tab` is set.
Section result: Client trust and integrity — the bulk body holds slugs, versions, the policy revision, and the key. No owner, status,
total, or Priority goes as an authority; the server derives them (S10). `idempotency_key` lifecycle (FS10): one key per dialog
open (`useDecisionIdempotencyKey(open)`), the same key for a retry of the same selection, a new key for a changed selection,
after a success, after a 409 `IDEMPOTENCY_CONFLICT`, and on a new open. Covered by `use.po-bulk-submit.test.tsx`. Create keeps its
key rules. Replace sends `expected_version` and an optional `change_reason`; the server trims and strips control text (S26).
Section result: Errors — no `error.stack`, no `console.*`, no toast in a hook. Errors bubble as `ApiClientError`.
Section result: Uploads and dependencies — no upload, no export, no new package.
Section result: OWASP coverage — Idempotency and race: double submit guarded by the key and the backend claim (api.md → Idempotency);
the lost-answer path is finding 1. HTTP N+1: none, one request per page; exact call lists are asserted (FQ07). Injection: none (no HTML,
no SQL, no redirects). Data exposure: no new field is stored in the browser.
Section result: Transitional type — `createDraft` and `replaceDraft` still accept the old `RequestPurchaseOrderDTO` next to the draft
schemas, because `po-editor.tsx` (fe-object T41) builds that type. The server schema is strict and refuses extra keys, so a wrong key
fails with 400 and never widens authority. T41 removes the old member.
Status: PASS
