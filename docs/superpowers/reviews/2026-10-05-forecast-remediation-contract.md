# Forecast remediation shared-contract handoff

Execution mode: FULL EXECUTION, selected by the user on 2026-10-05 at 21:03 WIB.

Database inspection: existing `ForecastPercentage.value Decimal(7,2)`, unique year/month, and transactional history model are sufficient. No schema or migration change. Existing production data is not rounded or rewritten.

`RequestForecastPercentageSchema` now rejects more than two decimal places with `Growth maksimal 2 angka desimal`. Strict number/null types, zero, -100, and 999.99 remain supported. Duplicate months use `Bulan tidak boleh duplikat`. PUT `/api/app/forecast/settings/percentages` retains `forecast:settings`; invalid input follows existing 422 `VALIDATION_ERROR` response. No permission or response-shape changes. The initial handoff note incorrectly said 400; source inspection of `validate()` confirmed 422 and this documentation was corrected before consumer route changes.

`@erp/shared/forecast/forecast-period` exports a pure whole-horizon validator and the Indonesian error string `Periode forecast harus berada antara tahun 2000 dan 2100`. It verifies integer year/month/horizon, supported month/horizon bounds, and final generated month within 2000–2100. Consumers resolve existing defaults before validating. Base Zod Request objects remain pickable; consumers add cross-field checks after constructing their existing derivative schemas. Others manual propagation validates twelve periods at its service boundary; General one-month manual edits retain their distinct semantics.

RED: shared Growth validation tests failed on excess precision and English duplicate-month message; period test initially failed because helper did not exist. GREEN and contract commit recorded in the implementation plan after verification.

Consumers must preserve existing current-period defaults, finalization, grouping permissions, engine calculations, numeric CSV cells, and previously authorized print personalization. No new endpoints, environment variables, or scripts.
