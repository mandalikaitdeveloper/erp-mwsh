# Forecast — Signatures — Flows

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
fixed wet-signature text "( Direktur / COO )".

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

The approver signature is a snapshot taken when a Work Order is approved. It is never read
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
    W-->>R: Diketahui Oleh = latest approver, image, date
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
