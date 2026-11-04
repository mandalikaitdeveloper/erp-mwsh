# Forecast RM buffer FE UIT

Status: not run (browser verification needs the user's go-ahead, `frontend-testing`).
FE source of the controls in this document: branch `feature/forecast-buffer`, merge commits `6258fd2e` (CRUD) and `3f53fadb` (apply).
If a control or a message changes after that commit, mark the case
`TBD <!-- verify after FE implementation -->` and check it again.

## Scope and environment

- FE routes: `/forecast/settings?section=buffer`, `/forecast/rm` (Master RM and one group tab).
- FE: Vite dev server on port 3001 (`bun run dev` in `apps/web`). API: the configured origin.
- Database: a disposable database. Never use the development or production database for write cases.
- Storage, queue, or sheet targets: none.
- API contract: [api.md](../modules/forecast/buffer/api.md).

## Actors and permissions

Use non-system accounts for every case. A system position passes every permission check (L054).

| Actor | Permission keys | Use |
| --- | --- | --- |
| A1 planning admin | `forecast:read`, `forecast:rm:read`, `forecast:rm:buffer` | CRUD, activate, chip picker |
| A2 forecast reader | `forecast:read` | settings section read-only |
| A3 RM reader | `forecast:rm:read` | Forecast RM chip read-only, no "Kelola buffer" link |

## Fixtures

| ID | Data | How to create |
| --- | --- | --- |
| F1 | "Normal" 10% active, "Lebaran" 25% inactive, "Low season" 5% inactive | U-02 and U-03 below |

## Case matrix

| ID | Actor | Steps | Expected result | Result |
| --- | --- | --- | --- | --- |
| U-01 | A2 | Open `/forecast/settings?section=buffer` | Sidebar item "Buffer RM" active; info line "Buffer hanya berlaku saat Forecast FG non-aktif."; no "Tambah Buffer", switch, edit, or delete control | Not run |
| U-02 | A1 | "Tambah Buffer": name "Normal", 10,00, Aktifkan on, Simpan | 201; row "Normal" 10,00 active; helper "Buffer aktif lain akan dinonaktifkan." shown in the dialog | Not run |
| U-03 | A1 | Create "Lebaran" 25 and "Low season" 5 inactive | Both listed inactive, after "Normal" (active first, then name) | Not run |
| U-04 | A1 | Create " normal " | Field error on Nama: "Nama buffer sudah dipakai"; dialog stays open | Not run |
| U-05 | A1 | Create with 0, 1000, or 10,123 | Field error on Buffer (%); no request for client-side errors | Not run |
| U-06 | A1 | Switch "Lebaran" on | "Lebaran" active, "Normal" inactive after refresh; all switches disabled while the request runs | Not run |
| U-07 | A1 | Filter Status: Aktif, search "low", go back to Semua, reload | `is_active` and `search` in the URL, page resets to 1, state restored on reload | Not run |
| U-08 | A1 | Delete the active buffer | ConfirmDialog "Hapus buffer Lebaran?" with "Tidak ada buffer aktif setelah ini."; after delete no buffer active | Not run |
| U-09 | A1 | Open `/forecast/rm` with "Normal" active | Chip "Buffer aktif: Normal 10%" on Master RM and on a group tab | Not run |
| U-10 | A1 | Chip → pick "Lebaran" → Simpan | Chip shows "Buffer aktif: Lebaran 25%"; settings list agrees after refresh | Not run |
| U-11 | A1 | Chip → "Tanpa buffer" while another session activated a different buffer | Message "Buffer aktif berubah, muat ulang"; dialog stays open; no change sent | Not run |
| U-12 | A3 | Open `/forecast/rm` | Chip visible, read-only (no dialog); no "Kelola buffer" link | Not run |
| U-13 | A1 | Chip dialog → "Kelola buffer" | Opens `/forecast/settings?section=buffer` | Not run |
| U-14 | A1 | FG Forecast non-aktif, buffer "Normal" 10% aktif; buka `/forecast/rm` (Master RM) | Sel bulan M1 menampilkan final ber-buffer dengan penanda "B +10%"; tooltip "Forecast … + Buffer 10% (…) = …" | Not run |
| U-15 | A1 | FG Forecast aktif; buka `/forecast/rm` | Chip "Buffer aktif" tidak tampil; sel bulan tanpa penanda buffer | Not run |
| U-16 | A1 | FG Forecast non-aktif; finalize periode dengan buffer 10%, lalu aktifkan buffer 25% | Bulan FINALIZED tetap memakai 10%; bulan DRAFT memakai 25% | Not run |
| U-17 | A1 | FG Forecast non-aktif; sort Need Produce desc | Urutan mengikuti Need Produce yang tampil (sudah ber-buffer) | Not run |

## Evidence

Automated coverage (Vitest, branch `feature/forecast-buffer`): `apps/web/src/test/forecast/settings/components/buffer-section.test.tsx`,
`buffer-form-dialog.test.tsx`, `use.settings.buffer.test.tsx`, `apps/web/src/test/forecast/rm/components/buffer-chip.test.tsx`,
`apps/web/src/test/forecast/rm/use.buffer.test.tsx`. Browser results: none yet.
