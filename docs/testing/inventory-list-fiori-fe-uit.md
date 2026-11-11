# Inventory list report UI verification

Scope: Daftar Produk at `/inventory/fg` and Raw Materials at `/inventory/rm`.

Use a local account with inventory read and write access. Use a separate read-only account for permission cases.

| Case | Steps | Expected result |
|---|---|---|
| View and filters | Open Daftar Utama. Set a filter, then select Atur Ulang. | The URL reflects the active filter. Reset clears it and returns to page one. |
| Header and table scroll | Scroll the page. Scroll the table vertically and horizontally. | The page title scrolls with the page. The table header and its dividers remain visible. |
| Row actions | Open Pilih Aksi on an editable row. Open Edit and cancel. | Edit is first. Delete is separate at the bottom. Focus returns to the same row. |
| Trash actions | Open Sampah. Open a delete or cleanup confirmation, then cancel. | The dialog states the deletion scope. Cancellation sends no mutation. |
| Paired RM | Open the FG delete confirmation for a product with a live paired RM. Open restore for a product with a trashed paired RM. | The dialog names the paired RM when the action affects it. |
| Others | Select rows and open Ubah Others. Inspect the scope and cancel. | The dialog counts editable selected rows on the active page. Mixed values offer Pertahankan Nilai. |
| Report scope | Select rows and open Ekspor. Open the CSV or PDF column picker. | Selected and filtered scopes have separate groups. The picker opens without running a report. |
| Split menu layout | Open Ekspor at a wide and narrow viewport. Use the keyboard to open the column picker. | Both dividers align. The arrow stays at the right edge. Escape closes the picker. |
| Read-only access | Open each list with read-only permissions. Select rows and open Ekspor. | Report actions remain available. Write and delete actions are hidden. |

## Evidence

- Local browser checks covered filters, row menus, edit focus, Others scope, Trash confirmation, and report button layout before the main merge.
- Component tests cover the paired RM warnings through the current FG menu and restore button.
- Component tests cover row action permissions and export scope. The browser check used the local account for visual verification.
