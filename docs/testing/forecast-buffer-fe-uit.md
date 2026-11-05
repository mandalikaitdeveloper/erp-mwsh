# Forecast RM buffer FE UIT

Status: not run (browser verification needs the user's go-ahead, `frontend-testing`).
FE source of the controls in this document: branch `feature/forecast-buffer`, merge commits `6258fd2e` (CRUD) and `3f53fadb` (apply).
Settings section visibility: branch `hotfix/hide-buffer-settings-tab`, commit `c204e643` (U-01, U-18).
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
| F0 | FG Forecast inactive (`fg_forecast_active = false`), required by U-01 to U-13: the settings section "Buffer RM" and the Forecast RM chip show only then | Global & Engine: select MODEL, clear "FG Forecast Aktif", Simpan Pengaturan |
| F1 | "Normal" 10% active, "Lebaran" 25% inactive, "Low season" 5% inactive | U-02 and U-03 below |

## Case matrix

| ID | Actor | Steps | Expected result | Result |
| --- | --- | --- | --- | --- |
| U-01 | A2 | F0; open `/forecast/settings?section=buffer` | Sidebar item "Buffer RM" active; no "Tambah Buffer", switch, edit, or delete control | Not run |
| U-02 | A1 | F0; "Tambah Buffer": name "Normal", 10,00, Aktifkan on, Simpan | 201; row "Normal" 10,00 active; helper "Buffer aktif lain akan dinonaktifkan." shown in the dialog | Not run |
| U-03 | A1 | F0; create "Lebaran" 25 and "Low season" 5 inactive | Both listed inactive, after "Normal" (active first, then name) | Not run |
| U-04 | A1 | F0; create " normal " | Field error on Nama: "Nama buffer sudah dipakai"; dialog stays open | Not run |
| U-05 | A1 | F0; create with 0, 1000, or 10,123 | Field error on Buffer (%); no request for client-side errors | Not run |
| U-06 | A1 | F0; switch "Lebaran" on | "Lebaran" active, "Normal" inactive after refresh; all switches disabled while the request runs | Not run |
| U-07 | A1 | F0; filter Status: Aktif, search "low", go back to Semua, reload | `is_active` and `search` in the URL, page resets to 1, state restored on reload | Not run |
| U-08 | A1 | F0; delete the active buffer | ConfirmDialog "Hapus buffer Lebaran?" with "Tidak ada buffer aktif setelah ini."; after delete no buffer active | Not run |
| U-09 | A1 | F0; open `/forecast/rm` with "Normal" active | Chip "Buffer aktif: Normal 10%" on Master RM and on a group tab | Not run |
| U-10 | A1 | F0; chip → pick "Lebaran" → Simpan | Chip shows "Buffer aktif: Lebaran 25%"; settings list agrees after refresh | Not run |
| U-11 | A1 | F0; chip → "Tanpa buffer" while another session activated a different buffer | Message "Buffer aktif berubah, muat ulang"; dialog stays open; no change sent | Not run |
| U-12 | A3 | F0; open `/forecast/rm` | Chip visible, read-only (no dialog); no "Kelola buffer" link | Not run |
| U-13 | A1 | F0; chip dialog → "Kelola buffer" | Opens `/forecast/settings?section=buffer` | Not run |
| U-14 | A1 | FG Forecast inactive, buffer "Normal" 10% active; open `/forecast/rm` (Master RM) | The M1 cell shows the buffered final with the marker "B +10%"; tooltip "Forecast … + Buffer 10% (…) = …" | Not run |
| U-15 | A1 | FG Forecast active; open `/forecast/rm` | No "Buffer aktif" chip; no buffer marker in the month cells | Not run |
| U-16 | A1 | FG Forecast inactive; finalize a period with buffer 10% active, then activate a 25% buffer | FINALIZED months keep 10%; DRAFT months use 25% | Not run |
| U-17 | A1 | FG Forecast inactive; sort Need Produce descending | The order follows the displayed (buffered) Need Produce | Not run |
| U-18 | A1 | FG Forecast active; open `/forecast/settings?section=buffer` | No "Buffer RM" item in the sidebar; the Global & Engine panel opens and its sidebar item is active | Not run |

## Evidence

Automated coverage (Vitest, branch `feature/forecast-buffer`): `apps/web/src/test/forecast/settings/components/buffer-section.test.tsx`,
`buffer-form-dialog.test.tsx`, `use.settings.buffer.test.tsx`, `settings-page.test.tsx` (section visibility, U-01 and U-18), `apps/web/src/test/forecast/rm/components/buffer-chip.test.tsx`,
`apps/web/src/test/forecast/rm/use.buffer.test.tsx`. Browser results: none yet.
