# Purchase — Flows

Status: implemented. See [API](api.md), [data](data.md), and [screens](ui.md).

## Draft to issued PO

```mermaid
stateDiagram-v2
  [*] --> DRAFT
  DRAFT --> DRAFT: Save edits or refresh a changed policy
  DRAFT --> PENDING_APPROVAL: Submit with approval enabled
  DRAFT --> ORDERED: Publish with approval disabled
  PENDING_APPROVAL --> ORDERED: Approve
  PENDING_APPROVAL --> DRAFT: Request correction
```

- Both draft origins use the same wizard. WO entry first assigns eligible quantity using the current candidate transaction. Manual entry creates the draft at the summary.
- Publishing uses current completeness and authorization. Approval off exposes direct publication to an eligible publisher. Approval on directs new submissions to pending approval.
- Changing the setting never transitions existing POs. Approvers can find eligible pending POs with the main list filter and decide from the detail.
- If the approval mode changes while the buyer has a draft open, reload policy and permissions. Require a new confirmation for the refreshed action only if the buyer may take it.
- Keep existing PO states after issuance. “Catat Kedatangan” hands the delivery note to QC Incoming through its current API. Track supplier remainder and QC progress separately.

## Approval policy and submission

```mermaid
sequenceDiagram
  participant A as Settings manager
  participant P as Purchase policy
  participant B as Buyer
  A->>P: Save mode with expected revision and reason
  P-->>A: Saved mode and revision, or conflict
  B->>P: Submit with observed revision
  alt Observed revision is current
    P-->>B: Existing approval or direct publish outcome
  else Policy changed
    P-->>B: Conflict, draft preserved
    B->>P: Reload and confirm the new action
  end
```

Serialize policy writes with new submission decisions. Start both paths under the same transaction-scoped policy lock. Submissions use shared access. Policy updates use exclusive access. Acquire the policy lock before the PO lock. Retain existing downstream lock order. Read policy after acquiring its lock. Commit the override and immutable history together. The controller records the operational activity after success.
