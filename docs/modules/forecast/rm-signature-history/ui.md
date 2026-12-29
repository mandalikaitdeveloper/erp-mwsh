# RM signature history UI

## Screen flow

Open an [RM recommendation group](../recommendation-responsive/ui.md) → select the period → expand Riwayat beneath the signature panel.
Keep the same table in both approval flows. Keep existing phone scrolling, paging, loading, error, retry and empty states.

## Elements

| Element | Source | Behavior |
|---|---|---|
| E1 · Peristiwa | Unit history event | Show “Tanda tangan dibatalkan (Dibuat oleh)” for maker revocations and “Tanda tangan dibatalkan (Diketahui oleh)” for approver revocations. |
| E2 · Oleh | History actor email | Show the recorded ending account email for both revocation types, even when a display name exists. |
| E3 · Waktu | History occurrence | Format the end time in WIB. Keep signing and revocation as distinct rows. |
| E4 · Keterangan | Existing reference and note | Keep current rendering. Add no new action, dialog or filter. |

Keep the existing label and actor fallback for other events. A revocation describes an outcome, including automatic revocations during signing.
