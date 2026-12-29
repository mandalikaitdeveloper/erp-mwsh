# RM signature history data

Use existing [sign-off rows](../wo-signature/data.md) with role MAKER or APPROVER.
Match scope, planning group, month and year. Read ended_at, ended_by, end_reason and end_note from the same row.
Read past and future revocations directly. No migration, backfill, signature image read, correction or deletion is required.
Keep the existing event identity `sign_off:<id>:ended`. Count and page the same relation.
