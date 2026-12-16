# Backend security review — item S4-2b QC Warehouse flow, Penyerahan, ship date (be track)

Scope: apps/api/src/modules/application/{qc,purchase/tracking,purchase/po,purchase/internal,item}/, apps/api/src/lib/item-unit-quantity.ts (diff `9b78b7a49..074c06c5a`, tasks T7–T20, T41, T43; ARC T39)
Skill: backend-security-review
Findings: none
Remediation: none needed
Re-review: added-line grep for `$queryRawUnsafe`, `$executeRawUnsafe`, `c.req.json(`, `z.coerce`, `as any`, `console.`: no hit; one `Prisma.raw` holds code constants only (the QCP number target); API gate 0 (conventions, arch, typecheck), FULL API suite 13072 pass 0 fail, `test:migration` 1053 pass; `bun run check:security` on the committed head (plan ledger row `self-review BE`)
Status: PASS

## Checklist

| Area | Result |
|---|---|
| Authorization (S01, S05) | Penyerahan: 5 routes, each `requirePerm` (`qc:penyerahan:read`, `:submit`, `:reverse`) first; the PO category key in the service (`assertPurchaseCategory`, 403 per `api.md:80`, the QC rule); route tests for 401, 403 per key, 403 per category, 404, and a `qc:handover:*` role refused. Tracking, incoming, issue keep their keys |
| Act-as (S14) | `forbidActAs` on the Penyerahan submit and reverse; listed in `forbid-act-as.routes.test.ts` (the S4-2a main mark route was added there too). The goods issue routes (`issue.route.ts`) are unchanged by this plan and keep their existing guards (no act-as guard before S4-2b either) |
| SQL and N+1 (D04, D09, D10) | Tagged queries; list `take` from `zListTake`; locks read in batches, no await per row |
| Input (H02, H03) | Strict bodies from @erp/shared; submit 1–200 unique lines, qty > 0 with 2 decimals; reverse reason 1–500; `bodyLimit` 256 KB on both writes; ship date business day, server-checked range (BR39) |
| Integrity (S10–S14, D12–D14) | Server computes number, status, posting, and the destination (main holder); `idempotency_key` with scope per action and actor, replay = first result, another payload 409; one posting group per QC row (BR32); deferred state guard + delete guards in the DB (M2); held-lock races for DRAFT sync vs submit, goods issue vs submit, Trash vs LOAN; reverse needs a reason and writes the audit event; posted rows never update or delete (S13) |
| Stock and money | Terima Fisik GOOD at Q; decisions move at Q; goods issue GOOD→REJECT (CONSUMPTION, LOAN); return no stock; settlement REJECT−; Penyerahan Q→main one posting group per line; reversals opposite |
| Print data | `GET …/print-data` behind the read key and the category; the web escapes every value (FE evidence) |
| Organization scope (S09) | No new boundary |
| Dependencies | No new package |

## Abuse-case walk

| Endpoint | 1 tamper | 2 repeat | 3 low-priv | 4 other scope | 5 amount | 6 posted | 7 file/CSV |
|---|---|---|---|---|---|---|---|
| POST /qc/penyerahan/:slug/submit | ok: lines by slug, server decides destination and number | ok: replay, 409 on another payload, race tests | ok 403 key / category, act-as refused | ok 403 category, 404 unknown | ok: 0, 3 decimals, over remaining → 400/422 | ok: non-DRAFT → 409 state | n/a |
| POST /qc/penyerahan/:slug/reverse | ok | ok | ok | ok | n/a | ok: only POSTED, once (409) | n/a |
| POST /qc/issue (+ returns, settlements) | ok | ok (existing keys) | ok: 403 per key; routes unchanged (no act-as guard, pre-existing) | ok | ok: above remaining GOOD → 400 | ok: reversals only | n/a |
| POST/PATCH tracking shipments (BR39) | ok: ship date bounded by the server | ok: in the replay hash | ok | ok | n/a | ok: locked after Terima Fisik (BR6) | ok: existing file checks |
| DELETE /item/{rm,fg}/:id | ok | ok: race tests | ok | ok | n/a | ok: 409 ITEM_HAS_OPEN_PURCHASE | n/a |
