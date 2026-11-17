# Forecast Model Label Backend Code Review, Round 1

- Reviewer: Claude Sonnet, high, read-only
- Reviewed commits: `f9e394e78` and shared contract `4577cbbde`
- Verdict: CHANGES_REQUESTED

| Finding | Disposition |
| --- | --- |
| RM mode gate | Keep the Model requirement. The user specified it for inactive FG. The settings schema rejects inactive FG with Percentage. |
| Missing settings row | Use the existing FG default of active Model in the report. Cover this default in the service tests. |
| Internal CSV calls | The public and service CSV requests remain typed with their strict legacy schemas. The FG CSV projection rejects the model key when called with it. |
| Source and historical tests | Add a BOM anchor-group case with FG inactive and a stale stored RM model. Cover a saved Percentage month mixed with statistical FG results. |
| Horizon | The full displayed forecast horizon determines the label, including months beyond the per-row purchase limit. |
