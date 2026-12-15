# Backend security review — item S4-2c QC Warehouse REJECT flows (be track)

Scope: apps/api/src/modules/application/{qc/issue,warehouse/stock/disposal,warehouse/stock,warehouse/stock-opname}/, apps/api/src/lib/item-stock-ledger.ts (diff `6ce081702..07b25ffe6`, tasks T7–T12, T28; the be2 worktree T10, T11 merged at `25be57b50`)
Skill: backend-security-review
Findings: none
Remediation: none needed
Re-review: added-line grep for `$queryRawUnsafe`, `$executeRawUnsafe`, `Prisma.raw(`, `c.req.json(`, `z.coerce`, `as any`, `console.`: no hit; API gate 0 (conventions, arch, typecheck), FULL API suite 13185 pass 0 fail, `test:migration` 1069 pass; `bun run check:security` on the committed head (plan ledger row `self-review BE`)
Status: PASS

## Checklist

| Area | Result |
|---|---|
| Authorization (S01, S05) | Release `POST /qc/issue/:slug/releases` needs `qc:issue:release`, its reversal `qc:issue:reverse`, both with the PO category key in the service; the 9 RM disposal routes need `warehouse:item-stock:rm:{read,dispose,approve-dispose}` per action; FG routes keep their keys; route tests for 401, 403 per key, 404 |
| Act-as (S14) | `forbidActAs` on the release, the release reversal, and the RM disposal approve (as the FG approve); all listed in `forbid-act-as.routes.test.ts` |
| SQL and N+1 (D04, D09, D10) | Tagged queries; no await per row |
| Input (H02, H03) | Strict bodies from @erp/shared; release qty > 0 with 2 decimals and a reason; RM disposal lines 2 decimals, FG whole; locations `purpose` validated (unknown → 422) |
| Integrity (S10–S14, D12–D14) | Release: REJECT − / GOOD + at Q in one posting group, capped by returned − released (`qc_issue_items_release_check`), return reversal refused once a release exists (409 `QC_RELEASE_EXISTS`), reversal once (409 `QC_RELEASE_ALREADY_REVERSED`), DRAFT Penyerahan sync; idempotency per action and actor; disposal at Q reserves REJECT only (GOOD and RETURN refused, BR50), RM scope per type, composite FK keeps RM lines on RM documents, FG reads filter FG; opname at Q counts GOOD only and freezes the Warehouse; held-lock races for release vs submit and disposal vs opname; posted rows never update or delete (S13) |
| Uploads (S19) | RM disposal proofs reuse the existing attachment upload (size and type checks, private storage, presigned download) |
| Organization scope (S09) | No new boundary |
| Dependencies | No new package |

## Abuse-case walk

| Endpoint | 1 tamper | 2 repeat | 3 low-priv | 4 other scope | 5 amount | 6 posted | 7 file/CSV |
|---|---|---|---|---|---|---|---|
| POST /qc/issue/:slug/releases | ok: line by slug, server caps the quantity | ok: replay, race tests | ok 403, act-as refused | ok 403 category, 404 | ok: 0, above returned − released → 422 | ok: CONSUMPTION 422; reversal only | n/a |
| POST …/releases/:event_slug/reverse | ok | ok: once (409) | ok | ok | n/a | ok | n/a |
| RM disposal create/update/approve | ok: server reserves REJECT at Q only | ok: replay per RM scope | ok 403 per key, approve act-as refused | ok 404 for an FG slug on RM routes and the reverse | ok: 0, 3 decimals, above free REJECT → 400/422 | ok: approved is final | ok: existing upload checks |
| Opname at Q (plan, start, counts) | ok | ok | ok | ok | ok | ok: frozen Warehouse refuses other writes | n/a |
