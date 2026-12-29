# History contract delta

Keep [GET unit/history](../recommendation-approval/api.md#history-events), existing paging, read scope, release checks, response fields and errors.
Add two values to the shared history event enum. Only RM_GROUP emits them.

| Source | Event | Consumer |
|---|---|---|
| REVOKED maker | MAKER_REVOKED | Riwayat E1–E3 |
| REVOKED approver | APPROVER_REVOKED | Riwayat E1–E3 |

Return one end event per matching sign-off. Keep the original signature row.
Map ended_at to occurred_at, ended_by to actor_email and id to sign_off_id. Keep the existing actor name lookup and note mapping.
Ship the updated shared decoder and consumer with or before the producer. Older strict decoders reject unknown event values.
