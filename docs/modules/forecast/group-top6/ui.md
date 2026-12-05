# Forecast FG Top 6 Groups — UI

Design rules: `docs/DESIGN.md`. Feature code: `apps/web/src/features/forecast/`. Route:
`apps/web/src/app/(application)/forecast/index.tsx`. Status: implemented ([plan](../../../plans/2026-12-05-forecast-group-top6.md)).

This is a delta on the existing Forecast FG list and its print. No screen, dialog, route,
filter, or action is added. The floorplan stays a list report (`frontend-design`).

## Screen flow

```mermaid
flowchart LR
  list["/forecast Forecast FG list (entry: PPIC)"] -->|"Print"| print[["Forecast FG print"]]
  list -->|"page, search, filter, sort"| list
```

## Screens

| Route | Purpose | Read permission | Actions (permission) | Status |
|---|---|---|---|---|
| `/forecast` (`app/(application)/forecast/index.tsx`) | Forecast FG list with group colors | `forecast:read` | Print (`forecast:read`), existing | changed, planned |

## Elements

### List `/forecast`

Wireframe (local mockup confirmed by the user: `.design-board/forecast-top6-mockup.html`):

```text
| Produk                         | ... forecast columns ...           |
|--------------------------------|------------------------------------|
| ▌FG name / meta  [#1 Grup A]   |  light highlight tint              |  rank 1
| ▌FG name / meta  [#2 Grup B]   |  strong highlight tint             |  rank 2
| ...                            |                                    |  rank 3–6 alternate
|================================| thick highlight line               |  boundary
| FG name / meta                 |  cycle color 1                     |  rank 7 (no pill)
| FG name / meta                 |  cycle color 2                     |  rank 8 (no pill)
| FG name / meta                 |  no background                     |  no group (no pill)
```

| Element | Data shown | Action | Endpoint | Permission | AC |
|---|---|---|---|---|---|
| Row background, rank 1–6 | `forecast_group_rank` 1–6; odd rank light tint, even rank strong tint; left edge `highlight` line | - | `GET /api/app/forecast` | `forecast:read` | AC4, AC5, AC6 |
| Row background, other groups | `forecast_group.id`; the current cycle of 6 backgrounds, assigned in the order the groups appear, so adjacent groups differ | - | `GET /api/app/forecast` | `forecast:read` | AC7 |
| Row background, no group | none | - | `GET /api/app/forecast` | `forecast:read` | AC7 |
| Boundary line | above the first row that is not rank 1–6 (a group with rank null or > 6, or an ungrouped FG) when the row before it on the same page has rank 1–6. The line marks where the top 6 end | - | `GET /api/app/forecast` | `forecast:read` | AC6 |
| Group pill (in the product cell) | rank 1–6 only: "#<rank> <forecast_group.name>" in a `highlight` pill. Other rows show no pill, as today (`columns.tsx:168`, `:206`) | - | `GET /api/app/forecast` | `forecast:read` | AC5, AC6 |

Color tokens (`DESIGN.md` → new rule): `highlight` `#B8935A` and `highlight-foreground`
(dark brown, at least 4.5:1 on both tints). Light tint `bg-highlight/6`, strong tint
`bg-highlight/20`, pill `border-highlight/45 bg-highlight/18 text-highlight-foreground`. The
token marks rank emphasis only; it never shows a status (DS-C08).

Contrast (WCAG 2.x, computed 2026-12-05): on the light tint `#fbf9f5` (6 %), `muted-foreground` is 5.32:1. On the strong tint `#f1e9de` (20 %), `muted-foreground` is 4.65:1 and
`highlight-foreground` 6.32:1. A 24 % tint gave `muted-foreground` 4.48:1, below 4.5:1, so the
strong tint is 20 % (fe security review 2026-12-05). The light tint is 6 % so the two levels stay distinct (user, live QA 2026-12-05).

### Print (Forecast FG)

The print renders the same rules from the print response: the tints, the boundary line, the
rank pill in the name cell of rank 1–6 rows only, and the cycle colors for other groups. The print sets
`print-color-adjust: exact` on these cells so the browser prints the backgrounds. The rank
pill text and the boundary line keep the top 6 readable on a black-and-white printer. This
follows the amended DS-P01 (plan T11).

| Element | Data shown | Action | Endpoint | Permission | AC |
|---|---|---|---|---|---|
| Name cell group pill | `forecast_group_name`, `forecast_group_rank` | Print | `POST /api/app/forecast/report/print` | `forecast:read` | AC8 |
| Row background and boundary line | `forecast_group_id`, `forecast_group_rank` | Print | `POST /api/app/forecast/report/print` | `forecast:read` | AC8 |

## Permission matrix

| Role | Read list colors | Print with colors |
|---|---|---|
| Holder of `forecast:read` | allow | allow |
| Without `forecast:read` | deny | deny |

## States

- Loading, empty, and error states do not change.
- Fewer than 6 groups with sales: only those groups use the highlight (AC3).
- A page without top 6 rows shows no highlight and no boundary line.
