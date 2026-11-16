# Forecast Model Label Data

Status: implemented on the feature branch ([plan](../../../plans/2026-11-16-forecast-model-label.md)).

Reuse the stored `model_used` in Forecast and RMForecast rows and the mode in ForecastSetting.
Resolve the model from the returned `monthly_data` of the item. This data spans its resolved forecast horizon.
Use a model only if all persisted, usable results in that horizon refer to the same statistical model.
Ignore placeholder months without results. Treat AUTO and PERCENTAGE as ineligible for a statistical model label.
Treat conflicting or unidentified persisted results as insufficient evidence for one model.
For Recommendation, require `planning.source` to be `RM_ENGINE`. Master RM has direct RM engine results.
A Recommendation row without planning data has no model label.
Use the full forecast horizon even when a PDF prints a subset of its months.

For Recommendation, the configured group horizon controls which months are returned. Ignore per-row purchase limits.
