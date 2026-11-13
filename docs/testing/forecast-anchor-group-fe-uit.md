# Forecast anchor groups FE UIT

Status: not run (browser verification needs the user's go-ahead, `frontend-testing`).
FE source of the controls in this document: branch `feature/rm-paper-tester`, merge commit `70a6da4f`.
If a control or a message changes after that commit, mark the case
`TBD <!-- verify after FE implementation -->` and check it again.

## Scope and environment

- FE routes: `/forecast/settings?section=anchor`, `/forecast/rm?group=TESTER`.
- FE: Vite dev server on port 3001 (`bun run dev` in `apps/web`). API: the configured origin.
- Database: a disposable database with the legacy tester fixture (24 KT RM paired to their FG,
  KA-0.6MM and KA-0.4MM). Never use the development or production database for write cases.
- Storage, queue, or sheet targets: none.
- API contract: [api.md](../modules/forecast/anchor-group/api.md).

## Actors and permissions

Use non-system accounts for every case. A system position passes every permission check.

| Actor | Permission keys | Use |
| --- | --- | --- |
| A1 planning admin | `forecast:read`, `forecast:rm:read`, `forecast:rm:anchor-groups` | CRUD, lookup, preview |
| A2 forecast reader | `forecast:read` | settings section read-only, preview |
| A3 RM planner | `forecast:rm:read`, `forecast:rm:adjust` | `TESTER` tab, override |

## Fixtures

| ID | Data | How to create |
| --- | --- | --- |
| F1 | KA-0.6MM, KTL members with yield 256, `stock_per_anchor_unit` 5000/14000 | U-02 below |
| F2 | Manual FG forecast 562,500 pcs for one KTL member, no FG or RM stock | Forecast FG manual update |
| F3 | A member FG recipe without its paired RM line | Recipe screen, remove the KT line |

## Case matrix

| ID | Actor | Steps | Expected result | Result |
| --- | --- | --- | --- | --- |
| U-01 | A2 | Open `/forecast/settings?section=anchor` | List shows groups; no "Tambah Grup", edit, or delete control | Not run |
| U-02 | A1 | Create F1 through the form; pick RM through the picker | 201; group listed with status "Valid"; the picker loads RM without `inventory:rm:read` | Not run |
| U-03 | A1 | Save a group whose member RM is already in another group | 409 shown on the member row | Not run |
| U-04 | A1 | Open "Lihat preview" for F1 with F2 for October 2026 | 2.197,27 lembar · 21,97 pack · 784,74 satuan stok RM | Not run |
| U-05 | A1 | Apply F3, reload the list | Status "Tidak valid"; the popover lists the reason | Not run |
| U-06 | A1 | Search "absorb", go to page 2, reload | Search and page stay in the URL and are restored | Not run |
| U-07 | A1 | Press Escape while a save is pending | Dialog stays open until the request ends | Not run |
| U-08 | A3 | Open `/forecast/rm?group=TESTER` | Tab "Kertas Tester" lists KA and KT rows with Grup, Peran, Lembar, Pack, Stok FG pasangan, Coverage | Not run |
| U-09 | A3 | Override the anchor need of one month | Badge "Anchor di-override"; dialog text "Override hanya mengubah anchor; member tidak berubah"; member rows unchanged | Not run |
| U-10 | A3 | Switch Forecast settings to RM engine mode, open the tab again | Group RM show the same need as in FG mode | Not run |
| U-11 | A3 | Open `/forecast/rm?group=TESTER` with a KTP member of yield 232 and Base 86.565 (BR19, plan `2026-11-13-tester-recommendation-rounding`) | Columns "Rekomendasi Base" 86.565 and "Final Rekomendasi" 86.768 side by side; the KA row shows "—" under Rekomendasi Base and its usual value under Final Rekomendasi | Not run |
| U-12 | A3 | Hover or focus the Final value of the KTP row from U-11 | Tooltip: "Rekomendasi Base 86.565 ÷ Yield 232", "Dibulatkan ke atas: 374 lembar", "374 × 232 = 86.768"; the KA row has no tooltip | Not run |
| U-13 | A3 | Open the Work Order dialog of the KTP row from U-11; print and export the TESTER report with both columns | The dialog proposes 86768; the print and CSV carry "Rekomendasi Base" and "Final Rekomendasi"; the FFO tab keeps "Rekomendasi" and has no Base column | Not run |
