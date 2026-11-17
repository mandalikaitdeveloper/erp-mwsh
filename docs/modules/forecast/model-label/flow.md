# Forecast Model Label Flow

Status: implemented on the feature branch ([plan](../../../plans/2026-11-16-forecast-model-label.md)).

```mermaid
flowchart LR
  Source["Saved forecast results and settings"] --> Read["List data or print snapshot"]
  Read --> Mode{"Eligible mode and source?"}
  Mode -->|Yes| Model{"One actual model across the horizon?"}
  Model -->|Yes| Show["Render one label"]
  Mode -->|No| Omit["Omit the label"]
  Model -->|No| Omit
```

Call `resolveForecastModel` from `packages/shared/src/forecast/model-label.ts` in the list and print. Resolve each row from values already read for that row.
For PDF, use the same snapshot for item selection, forecast results, and model projection.
The RM report resolves the configured group horizon before its existing read transaction.
Render the label in the name cell only when that cell is included in the report.
