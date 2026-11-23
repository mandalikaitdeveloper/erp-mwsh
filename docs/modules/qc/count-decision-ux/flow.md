# QC Incoming — count and decision entry, attachment preview — Flow

Source of truth after the change: `apps/api/src/modules/application/qc/incoming/incoming.service.ts`
(`recordCounts`, `correctCount`) and `apps/api/src/modules/application/qc/attachment/attachment.service.ts`
(`download`).

## Lot count lifecycle (BR6, BR7)

`counted_at` on `qc_lots` marks a lot with an active count. No column changes.

```mermaid
stateDiagram-v2
  [*] --> Uncounted: Terima Fisik (receive)
  Uncounted --> Counted: POST …/counts (first count)
  Counted --> Counted: POST …/counts → 409 QC_LOT_ALREADY_COUNTED (implemented)
  Counted --> Uncounted: COUNT correction of the last active count, no active count left
  Counted --> Counted: COUNT correction when another active count remains (legacy data only)
  Counted --> [*]: decision, issue, loan, handover (correction then blocked by the downstream guard)
```

| From | Event | To | Guard | Status |
|---|---|---|---|---|
| Uncounted | count | Counted | Incoming received; lot and Incoming versions match; reason when actual ≠ reference (BR5); over-receipt guard | implemented |
| Counted | count | – | refused: 409 `QC_LOT_ALREADY_COUNTED` | implemented |
| Counted | COUNT correction | Uncounted | it is the last active count; no downstream transaction; HOLD covers the reversal | implemented |
| Counted | COUNT correction with a replacement (Koreksi Hitung, BR12) | Counted | as above, then the count checks of the replacement (BR5, BR14, over-receipt guard) after the reversal, in the same transaction; any refusal rolls back both | implemented |

Order inside the count transaction: lock PO → lock Incoming → version checks → lock lots →
**recount guard (new)** → downstream guard → reference quantity → reason check (moved from the
shared validator) → over-receipt guard → postings.

Data written before this change can hold several active counts on one lot. They stay. A
correction reverses the last one; the lot stays Counted until none is left.

## Count dialog submit (BR1–BR5)

```mermaid
flowchart TD
  open["Open Hitung Kuantitas"] --> lots["Lots with counted_at = null"]
  lots --> choice{"Choice per lot"}
  choice -->|"none"| skip["Not sent"]
  choice -->|"Sesuai SJ (one-lot item)"| sj["matches_sj true"]
  choice -->|"Sesuai Diterima (multi-lot item)"| rec["matches_sj false, actual = received_qty, no reason"]
  choice -->|"Ada Selisih"| diff["actual = reference − Kurang + Lebih, reason"]
  sj --> check["Form checks (ui.md)"]
  rec --> check
  diff --> check
  check -->|"fail"| field["Message at the field, no request"]
  check -->|"pass"| post["POST …/counts"]
  post -->|"201"| close["Close, refetch detail"]
  post -->|"400 / 422 / 409"| map["showQCApiError: field or form message; a 409 also reloads the detail"]
```

## Decision dialog submit (BR8, BR9)

GOOD of a lot that is on = max(HOLD − REJECT, 0) until the user types GOOD. A lot that is off is not
sent. The API keeps `STOCK_INSUFFICIENT` for GOOD + REJECT above HOLD.

## Attachment view and download (BR10, BR11)

```mermaid
sequenceDiagram
  participant U as User
  participant W as Web (AttachmentList)
  participant A as API
  participant S as S3
  U->>W: Lihat
  W->>A: GET …/download?disposition=inline
  A-->>W: url (Content-Disposition inline), expires_at
  W->>S: iframe or img src = url
  U->>W: Unduh
  W->>A: GET …/download?disposition=attachment
  A-->>W: url (Content-Disposition attachment)
  W->>S: navigate a hidden link to url (same tab); the browser saves the file
```
