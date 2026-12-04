# Forecast — Signatures — Flows

## Unit stages (workflow change 2026-11-24, BR21–BR30)

```mermaid
stateDiagram-v2
    [*] --> DRAFT
    DRAFT --> DIAJUKAN: maker signs (forecast rm finalize or prodev manage)
    DIAJUKAN --> DRAFT: maker revokes (no approver sign-off)
    DIAJUKAN --> DRAFT: maker sign-off turns stale (group change, A8)
    DIAJUKAN --> DIRILIS: approver signs (all WOs APPROVED, candidate approve key)
    DIRILIS --> DIAJUKAN: approver revokes (no PO allocation)
```

| Stage | Planner (WO writers) | Approver (Kandidat WO) | Purchase (PO writers) |
|---|---|---|---|
| DRAFT | create, change, reset, delete | unit hidden in the candidates list, info "<unit> belum diajukan pembuat"; approve and correction refused | refused |
| DIAJUKAN | refused, 409 `RECOMMENDATION_LOCKED` | view, correction (proposal, not in the fingerprint), approve, approver sign when all APPROVED | refused, 422 `RECOMMENDATION_NOT_RELEASED` |
| DIRILIS | refused | view; correction refused; approver revoke while no PO allocation | allowed (group into POs as before) |
| legacy WO (BR30) | quantity change makes it DRAFT and non-legacy | always listed, even in a DRAFT unit; its approver shown | allowed for that WO whatever the unit stage |

Gate points (one shared helper `assertUnitStage` in `forecast/internal/sign-off/`; every caller passes the unit of each WO):
- WO writers: RM save and reset (`forecast/rm/rm-forecast.service.ts`), Prodev upsert and discard (`prodev/work-order/work-order.service.ts`), Prodev corrections (`prodev/recommendation/recommendation.service.ts`), Discontinue save (`forecast/discontinue/material/material.service.ts`) → DRAFT only.
- Approve single and bulk (`forecast/rm/internal/rm-work-order.shared.ts`, `purchase/po/candidates/candidates.service.ts`) and corrections (`rm-work-order.shared.ts`) → DIAJUKAN only.
- PO allocation writers (every function that inserts `po_work_order_allocations`; the plan lists them by grep, L167) → DIRILIS or legacy.
- Candidates list and candidates approvers read → WOs, approvers, names, and signatures of DIAJUKAN or DIRILIS units and of legacy WOs only; a DRAFT unit gives only label, stage, and WO count (BR24).

Concurrency (AB9, AB11, D14): a transaction-scoped advisory lock per unit key (namespace `recommendation_unit`, pattern of `forecast/internal/forecast.period-lock.shared.ts`). Maker and approver sign and revoke take it EXCLUSIVE as their first lock. WO writers, approve, correction, and the PO writers that add an allocation take it SHARED for every unit they touch, in ascending key order. Global order: `SUPPLIER_CATEGORY` (first statement where taken) → unit locks → the existing D14 order (PO → RM → warehouse → FG → period → WO). A writer first reads the unit keys of its WOs without a lock, then takes the unit locks, then its row locks, then reads the stage. Draft create today calls `lockDraftResources` (`purchase/po/po.service.ts:1444-1445`, Supplier rows at `:1041-1073`, RM rows at `:1087-1093`) and then locks the WO rows (`:1451`). With the gate it runs: take `SUPPLIER_CATEGORY` shared, read the unit keys of its WOs without a lock, take the unit locks (shared, ascending), then `lockDraftResources` (Supplier, RM), then the WO rows, then check the stage. Draft replace and candidates add-to-draft follow the same order. Only the paths that add an allocation get the gate (draft create, draft replace, candidates add-to-draft); submit, approve, delete, and remainder cancel work on allocations that already passed the gate, and the approver revoke is refused while an allocation exists (BR27). So a revoke waits for a running approve or allocation, and an allocation waits for a running revoke.

Approver sign (BR26): lock the unit exclusive; compute the maker fingerprint; refuse when the unit is not DIAJUKAN (422), when the body fingerprint differs (409 `SIGN_OFF_STALE`), when a WO of the unit is not APPROVED (422), or when an approver row is active (409); check the key mapped to the group (403); insert the APPROVER row with the signature snapshot; activity log.

## Sign-off lifecycle

The stored row has two states: active (`ended_at` is null) and ended. The view status adds the
fingerprint check of each read (BR9).

```mermaid
stateDiagram-v2
    [*] --> UNSIGNED
    UNSIGNED --> VALID: sign (fingerprint matches)
    VALID --> STALE: unit content changes (computed on read)
    STALE --> VALID: content returns to the signed content
    VALID --> UNSIGNED: revoke (end_reason REVOKED)
    STALE --> UNSIGNED: revoke (end_reason REVOKED)
    STALE --> VALID: sign again (old row end_reason REPLACED_STALE)
```

| Transition | Who | Guard | Side effects | Status |
|---|---|---|---|---|
| UNSIGNED → VALID | sign key of the unit (BR3), not under act-as (BR16) | unit has a Work Order (BR8); body fingerprint = server fingerprint (BR19); no active row (partial unique) | insert row with the signer snapshot and the active `UserSignature` id (BR4); activity log (BR18) | implemented |
| STALE → VALID | same | same; the active row is stale | end the stale row with `REPLACED_STALE` by a guarded update (`ended_at IS NULL`, count 1), then insert, in one transaction; activity log | implemented |
| VALID or STALE → UNSIGNED | same | an active row exists, else 404 (BR7) | guarded update `ended_at IS NULL` sets `ended_at`, `ended_by`, `REVOKED`; activity log | implemented |
| VALID → STALE | nobody (derived) | read fingerprint ≠ stored fingerprint | none; the row stays active | implemented |

`STALE → VALID` without a sign happens when a quantity goes back to its signed value: the
content is the same as signed, so the signature is true again. A reset and re-create gives a new
WO id, so it does not match.

## Unit content and fingerprint

The fingerprint is the SHA-256 hex of the canonical form of the unit content. One helper builds
it for the sign and for every read, so the two can never use different rules.

| Scope | Work Orders in the unit | Correction tuples |
|---|---|---|
| `RM_GROUP` | `source = GENERAL`, the month and year, and the RM's planning group **now** = the unit group (the CASE filter of `forecast/rm/internal/rm-planning.scope.shared.ts:240`). Only the RMs that the Recommendation list can show count: the list scope of `rm-planning.scope.shared.ts` (not deleted, not an excluded barcode such as `FO-ALK`, `:98-114`, `:262-266`), reused, not copied (be security review F2, 2026-11-24). Hidden RMs count. An RM with no group (two preferred suppliers) is in no unit | `rm_recommendation_corrections` of those RMs for the month and year |
| `PRODEV` | `source = PRODEV`, the Projection, the month and year | `prodev_recommendation_corrections` of the Projection for the RMs of those WOs (no month column, `schema.prisma:1200-1217`) |
| `DISCONTINUE` | `source = DISCONTINUE`, the month and year | none (corrections apply to GENERAL WOs only, `forecast/rm/internal/rm-work-order.shared.ts:136`) |

Serialization: `JSON.stringify` of one array of tuples, then SHA-256 hex. Work Order tuple:
`["wo", <id number>, "<rm_id>", "<quantity, 2 decimals>"]`. Correction tuple:
`["corr", "<rm_id>", "<quantity, 2 decimals>" or null, "<reason>" or null]`. Sort the tuples by
their JSON text. JSON keeps a null apart from the text `"null"` and escapes every delimiter, so
two different contents never give the same input to the hash.
The correction reason is in the line because the Recommendation shows it
(`apps/web/src/features/forecast/rm/components/recommendation-columns.tsx:253-256`).
Status, version, `approved_*`, and PO allocations are not in the tuples, so an approval or an
allocation never makes a unit stale (BR9, AC16). One read is one set-based query per unit (D09).

## Sign (main flow)

```mermaid
sequenceDiagram
    actor U as Planner
    participant W as apps/web
    participant A as apps/api
    participant D as Postgres
    U->>W: open the screen
    W->>A: GET unit sign-off
    A->>D: read unit content, active row, approvers
    A-->>W: 200 status, fingerprint F1, signer, approvers
    U->>W: Tandatangani, then confirm
    W->>A: POST unit sign-off with F1
    A->>A: forbidActAs, requirePerm, validate
    A->>D: begin transaction
    A->>D: compute fingerprint F, count WOs
    A->>D: read the active UserSignature of the actor
    A->>D: end a stale active row (guarded), insert the new row
    D-->>A: P2002 when a parallel sign won
    A-->>W: 201, or 409 SIGN_OFF_STALE when F differs from F1, or 409 SIGN_OFF_EXISTS, or 422
    A->>A: logActivity after success
```

No new lock. The sign does not take a lock on the Work Orders, and no WO writer changes. A WO
edit that commits during the sign leaves a row with the old fingerprint, and every later read
shows it as stale (AB3). Two parallel signs meet at the partial unique index: one inserts, the
other gets P2002 → 409 (AC10). Two parallel signs on a stale unit meet at the guarded update:
the second one updates 0 rows → 409.

No idempotency key (S11): a sign posts no stock, money, or document number. A replay finds the
active row and returns 409 `SIGN_OFF_EXISTS`, which the client handles as "already signed"
with a refetch.

## Read (view)

One GET per unit returns: the status (`VALID`, `STALE`, `UNSIGNED`), the current fingerprint,
the signer snapshot and the presigned image URL (only when `VALID`), and the approvers. The
approvers are the APPROVED Work Orders of the unit content grouped by `approved_by`. Each
approver shows its latest approval in the unit: that row's `approved_by_name` (fallback: the
current user name of the email, then the email), its `approved_signature_id` image, and its
`approved_at` (ASSUMPTION A2). A row approved before the release has no image (BR14).
The API keeps the list (no contract change). The client shows only the approver with the
latest `approved_at` in the "Diketahui Oleh" box (BR15, ASSUMPTION A5); "Disetujui Oleh" is the
fixed wet-signature text "( Direktur / CSCO )".

The candidates approvers endpoint uses the same approver rule on the Work Orders that the
candidates list of that category and month shows (`purchase/po/candidates/candidates.service.ts:55`,
`:296`).

## WO approval snapshot (changed writers)

| Writer | Change | Status |
|---|---|---|
| `approveWorkOrderWithClient` (`forecast/rm/internal/rm-work-order.shared.ts:76`) | also sets `approved_signature_id` (the actor's active `UserSignature` id, or null) and `approved_by_name` | implemented |
| `approveWorkOrdersBulk` (`purchase/po/candidates/candidates.service.ts:152`) | reads the actor's active signature once, before the guarded UPDATE, and sets the two columns in the same UPDATE (D09) | implemented |
| `saveWorkOrder` demotion (`forecast/rm/rm-forecast.service.ts:258`) | sets both columns to null with `approved_by` (BR13) | implemented |
| `APPROVED` change rows (both approve paths) | `after` also holds `approved_signature_id` | implemented |

The approve routes keep `forbidActAs` (`candidates.route.ts:43-64`), so an approval snapshot
is always the real actor's own signature (BR16).

## Approver signature (Diketahui Oleh)

Since the workflow change (2026-11-24) "Diketahui Oleh" is the approver sign-off of the unit (BR26), signed after every WO is APPROVED. The per-WO approval snapshot below stays as audit data. The approver signature on a WO is a snapshot taken when a Work Order is approved. It is never read
again from the approver's profile, so a later upload or delete changes no approved document
(BR5, BR11).

```mermaid
sequenceDiagram
    actor AP as WO approver
    participant W as apps/web
    participant A as apps/api
    participant D as Postgres
    participant S as S3
    AP->>W: Profil, Unggah TTD
    W->>A: POST /me/signature (refused under act-as)
    A->>S: put the image as webp
    A->>D: deactivate the old UserSignature, insert the new active row
    AP->>W: Kandidat WO "Setujui WO" (one), or "Setujui n WO" (bulk, Kandidat WO or RM Recommendation)
    W->>A: POST .../work-order/approve or .../approve-bulk (refused under act-as)
    A->>D: lock, guarded UPDATE status APPROVED, approved_by, approved_by_name, approved_signature_id = the active row or null
    A->>D: APPROVED change row with approved_signature_id
    actor R as Reader
    R->>W: Recommendation or Kandidat WO, screen or print
    W->>A: GET sign-off view or GET candidates approvers
    A->>D: APPROVED WOs of the unit or list, latest approval
    A->>A: presign a GET URL for the stored image (approved_signature_id), no S3 call
    A-->>W: approvers[] with name, signature_url, approved_at
    W->>S: browser loads the image from signature_url
    W-->>R: per-WO snapshot shown in the WO history, Diketahui Oleh = approver sign-off of the unit (BR26)
```

| Case | Trigger | Stored on the WO | Shown in "Diketahui Oleh" | Rule |
|---|---|---|---|---|
| Approve with an active signature | Setujui WO or bulk approve | `approved_signature_id` = active row, `approved_by_name` | name, image, approval date | BR11 |
| Approve without a signature | same | `approved_signature_id` = null, name stored | name and date, no image | BR11 |
| Upload a new signature after approving | Profil upload | unchanged (old row id stays) | the old image | BR5 |
| Delete the signature after approving | Profil delete | unchanged; the row is only deactivated, the S3 object stays | the old image | BR5 |
| WO quantity changed after approval | planner saves the WO | back to DRAFT; `approved_by`, `approved_by_name`, `approved_signature_id` cleared | the next latest approver, or the caption "( Head Dept / Manager )" | BR13 |
| Approve under act-as | any approve | nothing (403 `ACT_AS_BLOCKED`) | unchanged | BR16 |
| Approval before the release | – | no snapshot (null) | name from the user row (else email) and date, no image | BR14 |
| Several approvers in one unit | – | each WO keeps its own snapshot | only the approver of the latest approval | BR15, A5 |
| Approval does not change the content | – | – | the sign-off stays VALID (approval is not in the fingerprint) | BR9, BR12 |
| Workflow change (2026-11-24) | – | – | "Diketahui Oleh" now shows the approver sign-off of the unit (BR15, BR26), not the latest WO approval; the WO snapshot stays as audit | BR15 |

## Print

The RM Recommendation print stays server-built (`POST /forecast/rm/report/print`). The client
adds the signature blocks from a fresh GET of the view. The candidates, Prodev, and Discontinue
prints are built in the client from the shown rows and the fresh view (or approvers) response.
Every print goes through `printHtmlInHost` and prints after `load` (BR17).

## Jobs and cross-module calls

| Name | Queue | Trigger | Lock / idempotency key | Retry | Status |
|---|---|---|---|---|---|
| Unit content helper (fingerprint + approvers) | none (direct call) | every sign and every view read, from `forecast/rm`, `forecast/discontinue`, `prodev`, and `purchase/po/candidates` | none | – | implemented |
| Active signature lookup by account | none (direct call) | sign and both approve paths | none | – | implemented |
