# Forecast Model Label UI

Status: implemented on the feature branch ([plan](../../../plans/2026-11-16-forecast-model-label.md)).

## Screen flow

```mermaid
flowchart LR
  User["User with Forecast read access"] --> FG["Forecast FG"]
  User --> RM["Forecast RM"]
  FG --> FGPDF["Forecast FG PDF"]
  RM --> RMPDF["Forecast RM PDF"]
```

### Forecast FG

Use the existing list report. Place a left-aligned label above the month cells inside the Forecast column.

```wireframe
Forecast FG @primary | Print PDF
Forecast @table
Model · Regresi linear @muted
Nov 2026 | Des 2026 | Jan 2027 | Feb 2027
3.247 | 2.930 | 2.930 | 2.930
```

### Forecast RM

Use the same placement in the current Forecast column. Apply it to Master RM and RM engine results in Recommendation.

```wireframe
Master RM @primary | Print PDF
Forecast @table
Model · Holt-Winters @muted
Nov 2026 | Des 2026 | Jan 2027 | Feb 2027
650 | 620 | 615 | 610
```

### PDF

Use the existing name cell. Place the label directly under Nama FG or Nama RM. In Recommendation, show the label under the name and place the existing barcode after the label.
Use the same text as the list. Label the source forecast model for Recommendation. Use readable gray text and allow long model names to wrap at word boundaries.

```wireframe
Forecast FG / Forecast RM @primary
Nama FG / Nama RM @table | Nov 2026 | Des 2026
Model · Regresi linear @muted | 3.247 | 2.930
```

## Elements

| Screen | Element | Action | API | Permission | Acceptance |
| --- | --- | --- | --- | --- | --- |
| Forecast FG | Model above the forecast months | Read | GET /forecast and GET /forecast/settings | `forecast:read` | AC1, AC2, AC4 |
| Master RM and Recommendation | Model above the forecast months | Read | GET /forecast/rm and GET /forecast/settings | `forecast:rm:read` | AC3, AC4 |
| Forecast FG PDF | Model under Nama FG | Print all or selected | POST /forecast/report/print | `forecast:read` | AC1, AC2, AC4, AC5 |
| Forecast RM PDF | Model in the material name cell | Print all or selected | POST /forecast/rm/report/print | `forecast:rm:read` | AC3, AC4, AC5 |

## Permission matrix

| Reader with the listed key | Read FG model | Print FG model | Read RM model | Print RM model |
| --- | --- | --- | --- | --- |
| `forecast:read` only | allow | allow | deny | deny |
| `forecast:rm:read` only | deny | deny | allow | allow |
| Both read keys | allow | allow | allow | allow |
| Neither read key | deny | deny | deny | deny |

Current permission bypass rules still apply.
