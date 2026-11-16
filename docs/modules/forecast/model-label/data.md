# Forecast Model Label Data

Status: planned ([plan](../../../plans/2026-11-16-forecast-model-label.md)).

Reuse the stored `model_used` in Forecast and RMForecast rows and the mode in ForecastSetting.
Use the selected item's results within the requested horizon, including its first forecast month.
Use a model only if all persisted, usable results in that horizon refer to the same statistical model.
Ignore placeholder months without results. Treat AUTO and PERCENTAGE as ineligible for a statistical model label.
Treat conflicting or unidentified persisted results as insufficient evidence for one model.
The RM planning source determines whether the result comes from the RM engine or FG and BOM.
Use the full forecast horizon even when a PDF prints a subset of its months.
