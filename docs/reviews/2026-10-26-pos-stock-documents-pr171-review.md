# PR #171 review — POS stock documents (plan 1 + plan 2)

Reviewer: the user's review session (Codex CLI `gpt-6-luna`, effort high, read-only; a Claude subagent pending; coordinator Claude Code Opus 5.5). Reviewed commit: `daea8f7b`. Builder: Claude Code (claude-opus-5-5).
User concerns: (A) no slug as an identifier, use code or SKU; (B) security; (C) fit with the ERP rules.

Verdict: REVISE. User decision 2026-10-26: option 1, the outlet code is the integration key and is locked while an integration client holds the outlet. The POS team was informed by the user.

## Findings and dispositions

| ID | Sev | Finding | Disposition |
|---|---|---|---|
| F1 | medium | `location.slug` identifies the outlet in the stock document | Fixed: `location.code` (`integrationOutletCode`, max 50) |
| F2 | medium | `stock_outlet_slugs` sets the client outlets | Fixed: `stock_outlet_codes` |
| F3 | medium | `ResponseIntegrationStockOutletSchema` exposes `slug` as the key | Fixed: `stock_outlets` and options carry `code`, `name` |
| F4 | medium | The picker stores and sends `option.slug` | Fixed: value, chips, and keys use `code` |
| F5 | low | The activity log writes the raw `location.slug` | Fixed: logs `location.code`, only after the exact lookup matched |
| F6 | medium | `resolveClientOutletId` looks up by slug | Fixed: looks up by code |
| F7 | medium | The request hash keeps UUID case: a retry in another case answers 409 | Fixed test-first: the hash lowercases `document_id`, `movement_id`, `refund_of_movement_id` |
| F8 | low | Foreign and unknown outlets get different messages | Fixed test-first: one message on `location.code` |
| F9 | medium | `customer_ref` reaches the app log | Fixed test-first: `SENSITIVE_KEY` redacts keys that start with `customer` |
| Option 1 | — | Code lock while a client holds the outlet | Built test-first: BR20, 409 `OUTLET_CODE_LOCKED_BY_INTEGRATION`; post-lock code check in the client save; race tests both orders; mutation proof |

Not changed (review section 3.1): existing read endpoints keep `slug` in responses and catalog cursors; FG and RM adjust, reject, and stock-condition keep `location_slug` (ERP app endpoints on `main`).
Section 4 (Claude subagent) was pending when the review was handed over.

## Verification after the fixes

- `backend-verify.ts --skip security`: all steps ✅; API 4125 pass, shared 942 pass, 0 fail. `check:security` runs after the commit.
- `bun run --cwd apps/web gate`: 0 error, 1804 pass; `test:ui` 1184 pass; verify-greps no hit.
- Lessons: L048 (business code as the integration key), L049 (Prisma drops an undefined filter).

## Re-review r1 (Codex `gpt-6-luna`, effort high, two slices, on `818bd0a6`)

Both slices: REVISE. F1–F9 and the code lock closed; new findings:
- F10 (medium, both slices): the hash now lowercases UUIDs, so a retry of a document stored before the change with uppercase UUIDs would answer 409.
  Disposition: rejected with evidence. A document stored before this change carries `location.slug` in its body and in its stored hash. The shared schema now requires `location.code` (`stock-document.schema.ts` `LocationSchema`), so a resend of the old body answers 422 before any hash is computed. A resend with `location.code` differs in `location` and answers 409 whatever the UUID case. A fallback to the old hash could never match. The real effect is the contract change itself; it applies to test data only, because no POS relay is live. `flow.md` (after the plan-2 deploy steps) now records it.
- F11 (low): the lock-order comment in `stock-ledger.ts` did not name the outlet update. Disposition: fixed.

## Re-review r2 (Codex `gpt-6-luna`, effort high, on `ceda4150`)

Verdict: APPROVED, no finding. F10 closed (the rejection holds: `LocationSchema` requires `location.code`, validation runs before the handler, and the stored `request_hash` covers `location.slug`). F11 closed. Approved commit: `ceda4150`.

## Re-review by AGY (`gemini-4-argon-high`, `agy --mode plan`, two slices, on `01a91211`)

The user asked for a second re-review by another model family. Scope: `daea8f7b..01a91211` (25 and 22 files); every earlier disposition re-checked, F10 included.
- Slice A (contract + API): APPROVED, one low finding. Slice B (web + docs): REVISE, one medium finding. Both slices close F1–F9, F11, and the code lock, and confirm the F10 rejection.
- Finding (medium in slice B, low in slice A; S11, D14, T08): the F7 fix lowercased the request hash but not the advisory lock key (`stock-document.service.ts`, `pg_advisory_xact_lock(hashtextextended(client id || ':' || document_id))`), and the controller compared `Idempotency-Key` with case. Scenario: request A with an uppercase `document_id` and retry B in lowercase run in parallel, take two different locks, and B can answer 422 "movement_id sudah dipakai dokumen lain" instead of `replayed`.
  Disposition: accepted, fixed test-first in `95a24669`. The key lock uses the lowercase `document_id`; the header comparison ignores case. The held-lock race test (`stock-document.service.test.ts`, "a retry with the document_id in another case waits on the same key lock") timed out before the fix, because the uppercase request took another lock; the route test answered 422 before the fix.

## AGY verification round r2 (`gemini-4-argon-high`, on `22ebbd44`)

Verdict: APPROVED, no finding. The case finding is closed: the request hash, the advisory lock key, the Idempotency-Key check, the uuid column lookup, and the movement keys now all ignore UUID letter case. Approved commit: `22ebbd44`.

## Move of the outlet stock lock (team decision, `f3c40f32`)

The team decided that `src/lib` holds no separate integration file. `lockOutletsForStockWrite` and `integrationManagedLocationError` moved from `apps/api/src/lib/integration-stock-location.ts` (deleted) into `apps/api/src/lib/stock-ledger.ts`, next to `lockStockWarehouse`: both are level 2 of the ledger lock order. The helper stays in `src/lib` because four files in two features use it (inventory FG stock and the integration stock document). Verification: `bun run --cwd apps/api gate` 0 error; `bun test --serial src/test/lib src/test/integration src/test/integration-client src/test/outlet src/test/inventory/fg` 799 pass. Brief review by AGY `gemini-4-argon-high`: APPROVED, no finding (same behavior, every importer updated, no living-doc reference left).
