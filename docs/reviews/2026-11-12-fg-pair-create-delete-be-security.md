# Security review — FG pair at create and delete option (be track)

Plan: `docs/plans/2026-11-12-fg-pair-create-delete-option.md`, tasks T1–T5.
Diff: `git diff 9628952e..3950d756 -- apps/api packages/shared`.
Reviewer: claude:claude-opus-5-5 (building session, flow §7). The CODE review by another model family follows.

Scope: apps/api (inventory/fg route, controller, service create and soft delete; inventory/fg/paired-rm controller and service; inventory/shared pair-rm and rm-trash), packages/shared (fg and builder schemas)
Skill: backend-security-review
Findings: none. Two notes below are accepted design behavior (TD2, TD3), not findings.
Remediation: not needed.
Re-review: `bun run check:security` after the commit of this file (see the plan ledger row `security | be`).
Status: PASS

Routes reviewed: `fg.route.ts` 14 registrations, `paired-rm.route.ts` 1, `builder.route.ts` 1; each has `requirePerm` as its first middleware.
Changed routes:
- `POST /api/app/inventory/fg`: `requirePerm(inventory:fg:write)`, `validate("json", RequestFGSchema)`. With `paired_rm` the controller also checks `inventory:rm:write`, `forecast:recipe:write`, and `inventory:rm:read` in mode `EXISTING` (`assertPairPerms`, the pair route helper). One 403 test per key (AB23).
- `PATCH /api/app/inventory/fg/:slug`: the strict body omits `paired_rm` (422, AB24).
- `POST /api/app/inventory/fg/builder`: `fg.paired_rm` is `z.never()` (422, AB24).
- `DELETE /api/app/inventory/fg/:slug`: `requirePerm(inventory:fg:delete)`, `validate("query", QueryFGDeleteSchema)` with `zQueryBool` (only `true` or `false`; a typo answers 422, AB26).

## 🔴 Must fix

None.

## 🟡 Should fix

None.

## Notes (accepted design behavior)

- **TD2:** `trash_paired_rm=false` releases a pair that another live FG uses in its recipe (no T2 refusal, AB25). The RM stays live, so no recipe loses an RM. User decision 2026-11-12.
- **TD3:** a restore after a release brings back the FG without a pair; the user pairs it again. The RM may be paired to another FG in between; P1 and P2 then refuse a second pair as usual.

## Coverage (owasp.md)

- Idempotency: not found — master data; a repeat create answers 400 (FG code taken) and leaves one pair; a repeat delete answers 404.
- Race conditions: not found — create locks the new FG row, then the RM row (P13); two creates that link one RM leave one FG (`fg.create-pair.service.test.ts`); delete keeps the FG → RM lock order; a lock conflict answers 409 (`mapLockConflict`, `throwPairWriteError`).
- N+1: not found — one RM lock and at most one anchor item delete per request.
- A01 Access control / API1 / API5: not found — every route gated; conditional keys checked after validation with tests; no owner scope (ERP master data, S09).
- A02 Misconfiguration / API8: n/a — no config, CORS, or header change.
- A03 Supply chain: n/a — no dependency change.
- A04 Cryptography: n/a — no token or secret change.
- A05 Injection: not found — tagged templates only; the create log strips control characters from the code and the barcode (S26).
- A06 Insecure design / API6: not found — the delete default stays T1; the release needs an explicit `false`.
- A07 Authentication / API2: not found — the app token chain is unchanged.
- A08 Data integrity: not found — the pair trigger still backs P11; a release sets `paired_fg_id` null, which the trigger allows; the create and its pair share one transaction.
- A09 Logging: not found — create logs the pair; delete logs the trashed or released RM and the removed anchor item.
- A10 Exceptional conditions: not found — the create transaction now has `{ maxWait: 5_000, timeout: 15_000 }`, as the pair route.
- API3 Object properties: not found — strict pair body; the actor comes from the token; `RM_BARCODE_TAKEN` details only with `inventory:rm:read`.
- API4 Resource consumption: not found — no new list or unbounded input.
- API7 SSRF: n/a — no URL input.
- API9 Inventory: not found — the changed routes are in `docs/modules/inventory/fg/api.md`; Postman in T9.
- API10 Third-party APIs: n/a — the RM and FG sheet jobs run after commit as before.

## Abuse-case walk

| Endpoint | 1 tamper | 2 repeat | 3 low-priv | 4 other scope | 5 amount | 6 posted | 7 file/CSV |
|---|---|---|---|---|---|---|---|
| POST /inventory/fg with paired_rm | ok: strict pair body; server derives the new RM from the FG | ok: one FG, one pair | ok: 403 per key (AB23) | n/a | n/a | n/a | ok: control characters removed from the log |
| PATCH /inventory/fg/:slug | ok: `paired_rm` refused (AB24) | ok | unchanged key | n/a | n/a | n/a | n/a |
| DELETE /inventory/fg/:slug?trash_paired_rm | ok: only `true`/`false` (AB26) | ok: second call 404 | unchanged key | n/a | n/a | n/a | n/a |
