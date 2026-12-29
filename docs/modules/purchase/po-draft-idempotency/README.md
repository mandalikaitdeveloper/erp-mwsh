# Purchase — manual PO draft idempotency

> **Since the Estimasi Pembelian job** (`docs/plans/2026-12-29-ppic-purchase-estimate.md`): the Kandidat WO page, its endpoints, the six candidate keys, and the old sign routes are removed. The unfinished legacy units move to the new flow at the release ([purchase-estimate README BR11–BR15](../../forecast/purchase-estimate/README.md)). Text in this module folder about them is history.

Status: implemented (docs/plans/2026-11-12-po-draft-idempotency.md)
Owner modules: backend `apps/api/src/modules/application/purchase/po/`, contract `packages/shared/src/purchase/po/`, frontend `apps/web/src/features/purchase/po/`
Base path: `/api/app/purchase/po`
Plans: [2026-11-12-po-draft-idempotency](../../../plans/2026-11-12-po-draft-idempotency.md)
Issue: [#249](https://github.com/mandalikaitdeveloper/erp-flamboyan/issues/249)

Other files: [data.md](data.md), [api.md](api.md), [ui.md](ui.md).

## Purpose

The manual draft create (`POST /api/app/purchase/po`) has no idempotency key. When the response
is lost and the client sends the same request again, the API creates a second DRAFT Purchase
Order with the same lines and charges. A user can then submit both drafts. This change makes a
repeated create return the first draft.

## Codebase findings

- Exists: the route `poRoute.post("/", requireAnyPerm(...writePermissions), validate("json", createDraftSchema, 400), createDraftHandler)`
  (`apps/api/src/modules/application/purchase/po/po.route.ts:94`). `createDraftSchema` is a `pick`
  of `RequestPurchaseOrderSchema` (`po.route.ts:46-60`).
- Exists: `RequestPurchaseOrderSchema` has no `idempotency_key`
  (`packages/shared/src/purchase/po/po.schema.ts:169`). Create, replace, and cancel pick their
  fields from it.
- Exists: `createDraft` writes the PO in one transaction and takes `candidateHooks` with an
  `afterWrite(tx, poId)` step that the Add To PO path uses to store its key in the same commit
  (`po.service.ts:1465-1479`).
- Exists: Add To PO already treats a draft write as an S11 request. It requires a UUID key
  (`packages/shared/src/purchase/po/candidates/candidates.schema.ts:140`), takes an advisory lock
  on the key before the replay lookup, stores scope + key + `request_hash` + `po_id` in
  `purchase_candidate_draft_requests`, and replays the current PO
  (`po/candidates/candidates.service.ts:78-129`, `:458-470`, `:547`).
- Exists: `purchase_candidate_draft_requests` is unique on (`idempotency_scope`, `idempotency_key`),
  `idempotency_scope` is `VarChar(64)`, and `po_id` cascades on PO delete
  (`apps/api/prisma/schema.prisma:1487-1500`).
- Exists: `apps/api/src/lib/idempotency.ts` holds `hashRequest`, `assertSameRequest`, and the
  shared 409 message.
- Exists: submit and approve store the first response in `purchase_order_decision_requests` and
  replay that snapshot (BR13 of [wo-single-approval](../wo-single-approval/README.md)).
- Affected: the web hook `useFormPurchaseOrder` calls `poService.createDraft(body)` with no key
  (`apps/web/src/features/purchase/po/use.po.ts:411-417`). The only caller is the page form
  `components/form/po-editor.tsx:138`, `:254`.
- Affected: the Add To PO web hook already keeps one key per dialog open and rotates it on a
  changed payload or a success (`apps/web/src/features/purchase/po/candidates/use.candidates.ts:54-81`).
- Affected: `po-editor.tsx:257-260` sets the version-conflict state for every 409, also on create.
  A create has no version, so a create 409 shows a wrong message.
- Affected: backend route tests post to `POST /api/app/purchase/po` without a key
  (`apps/api/src/test/purchase/po/po.routes.test.ts:64`, `:249`, `:276`, `:281`, `:322`, `:418`,
  `:422`; `po.discount.routes.test.ts:28` builds the same path). Service fixtures call
  `createDraft` directly and do not pass through the route schema
  (`apps/api/src/test/purchase/po/po-discount.fixture.ts:69`,
  `term-document/term-document.fixture.ts:53`).

Recommendation: copy the Add To PO pattern and reuse its key table with a new scope. Reason: the
pattern is already reviewed (Codex r1, r2 on Add To PO), the table has the columns and the
constraint this needs, and no migration is needed.

## Actors and permissions

No new permission key. The route keeps `purchase:po:<category>:write`
(`packages/shared/src/rbac/permissions.ts`). A replay returns the PO only when the actor still
has `purchase:po:<category>:read` for its category.

## Scope

In scope:
- A required `idempotency_key` on the manual draft create request.
- Replay, conflict, and parallel behavior on the server.
- One key per form open in the web form.

Out of scope:
- The other PO writers. Replace, financials, amend, and cancel use `expected_version`.
- Removal of duplicate drafts that exist now.
- A rename of `purchase_candidate_draft_requests` (SOP decisions, D-names).

Implementation: the key lock, lookup, insert, and lock-timeout mapping live in
`apps/api/src/modules/application/purchase/internal/draft-request.shared.ts`; Add To PO and the manual
create (`createManualDraft` in `po/po.service.ts`) both use them.

## Business rules

| ID | Rule | Enforced by | Status |
|---|---|---|---|
| BR1 | The manual draft create request needs an `idempotency_key` (UUID). A request without it is 400. | `@erp/shared` schema + route `validate` | implemented |
| BR2 | The key scope is the operation and the actor: `po-draft:<actor id>`. Two actors with the same key get two drafts. | service | implemented |
| BR3 | The key, the request hash, and the new PO id are stored in the same transaction as the PO. If the PO write fails, no key is stored. | service + unique constraint | implemented |
| BR4 | The request hash is the canonical request body without `idempotency_key`. | service (`hashRequest`) | implemented |
| BR5 | The same key with the same hash returns the current state of the first draft, with `201`, and writes no second PO. The service returns `{ data, replayed }`, as Add To PO does (`candidates.controller.ts:43-45`); the controller writes the activity log only when `replayed` is false. | service + controller | implemented |
| BR6 | The same key with another hash returns 409 `IDEMPOTENCY_CONFLICT` with the shared message, and writes nothing. | service (`assertSameRequest`) | implemented |
| BR7 | Parallel requests with the same key and scope give one PO. The second request waits for the first and then replays it. A wait past the lock transaction timeout returns 409 `PURCHASE_PO_DRAFT_LOCK_TIMEOUT` with "Draf PO sedang diproses. Tunggu sebentar, lalu simpan lagi." and writes nothing. | advisory lock on scope + key, then unique constraint | implemented |
| BR8 | A replay checks `purchase:po:<category>:read` for the stored PO. Without it, the replay is 403. | service | implemented |
| BR9 | When the first draft was deleted, its key row is deleted with it (cascade). The same key then creates a new draft. | FK `ON DELETE CASCADE` | implemented |
| BR10 | The web form makes one key per form open. It reuses the key for a retry of the same payload, makes a new key when the payload changes, makes a new key after a success, and makes a new key after a 409 `IDEMPOTENCY_CONFLICT`. | web hook | implemented |
| BR11 | On create, the web form shows a 409 as an error toast with the text of [ui.md](ui.md) → Messages (DS-W03). The version-conflict notice (`PoConflictNotice`) shows only on replace. | web form | implemented |

## Acceptance criteria

| ID | Criterion | Check |
|---|---|---|
| AC1 | A create without `idempotency_key`, or with a value that is not a UUID, returns 400 and writes no PO. | route test |
| AC2 | Two sequential creates with the same key and body return the same PO slug; the database has one PO and one key row; the activity log has one `CREATE` row. The service returns `replayed: false` for the first call and `replayed: true` for the second. | route test + service test |
| AC3 | The same key with a changed body returns 409 `IDEMPOTENCY_CONFLICT`; the PO count does not change. | route test |
| AC4 | Two parallel creates with the same key and body give one PO; both responses have the same slug. | race test |
| AC5 | The same key from two actors gives two POs. | route test |
| AC6 | A replay after the first draft changed (replace) returns the current draft, not the first response. | service test |
| AC7 | A replay by an actor without read permission on the PO category returns 403. | route test |
| AC8 | A create that fails validation inside the transaction (for example a deleted supplier) stores no key; the same key with a fixed body then creates the draft. | service test |
| AC9 | The web form sends the same key on a retry of the same payload, a new key after a payload change, a new key after a success, and a new key after a 409 `IDEMPOTENCY_CONFLICT`. | logic test (hook) |
| AC10 | On create, a 409 `IDEMPOTENCY_CONFLICT` or `WORK_ORDER_ALLOCATION_OVERFLOW` shows the toast text of ui.md → Messages and not the version-conflict notice; on replace, a 409 still shows the notice. | UI test |

## Abuse cases

| ID | Case | Attack | Expected | Rules | Check |
|---|---|---|---|---|---|
| AB1 | Double submit | Two clicks or a client retry after a lost response | One draft; both responses have its slug | S11, BR5, BR7 | AC2, AC4 |
| AB2 | Key reuse with another payload | Same key, changed lines or supplier | 409, no second draft | S11, BR6 | AC3 |
| AB3 | Key of another user | Actor B sends the key of actor A | Scope differs: B gets a new draft, never A's PO | S05, T08, BR2 | AC5 |
| AB4 | Replay to read a PO of another category | Actor loses read permission, then replays | 403 | S05, BR8 | AC7 |

## SOP decisions

| Rule | Decision | Reason |
|---|---|---|
| S11 | A manual DRAFT is a document for S11, and the key is required. User decision on 2026-11-12. | Add To PO already requires a key for a draft write; the manual path must not be the gap. |
| H06 | Breaking request change: a new required field. Old web builds get 400 on draft create. API and web deploy together (Rollout). | A required key closes the gap for every client; an optional key leaves it open. |
| D-names | Reuse `purchase_candidate_draft_requests` with the scope prefix `po-draft:`. No migration. The table name stays; a code comment on the model says it holds every draft-create key. | No schema change and no deploy window; a rename touches the Add To PO code and adds a migration for a name only. |
| S11 replay | Replay returns the current draft, as Add To PO does, not a stored snapshot (BR13 style). | A draft changes after create; the client needs its current state and `version` for the next replace. |
| T08 | The scope includes the actor id. `po-draft:` + a 36-character id fits `VarChar(64)`. | Required by T08; same as Add To PO and BR13. |
| A08 | Reuse `hashRequest` and `assertSameRequest` from `apps/api/src/lib/idempotency.ts`. | Shared helper exists. |
| FS10 | The web hook keeps one key per form open (BR10), same as `useActionAddRmCandidateToPo`. | Existing frontend pattern. |

## Rollout

- Deploy the API and the web build together. Between the two, a browser tab with the old bundle
  gets 400 on "Simpan Draf"; a reload fixes it.
- No migration and no data change.

## Open questions

None.
