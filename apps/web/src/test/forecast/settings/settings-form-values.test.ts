import { describe, expect, it } from "vitest";
import {
    FORECAST_AUTO_SWITCH_MARGIN_DEFAULT,
    RequestForecastSettingSchema,
    ResponseForecastSettingSchema,
    WAREHOUSE_SAFETY_DEFAULTS,
} from "@erp/shared/forecast/settings/settings.schema";
import { settingValues } from "@/features/forecast/settings/settings-form-values";

// Server-shaped responses, parsed by the shared schema (L275).
const baseResponse = {
    forecast_method: "PERCENTAGE",
    use_lead_time: false,
    sales_history_months: 3,
    safety_window_months: 4,
    fg_forecast_active: true,
    outlet_service_level: 90,
    fg_horizon_months: 6,
    auto_selection_metric: "MAE",
    auto_mape_threshold: null,
    auto_switch_margin: 3,
    updated_by: "admin@example.com",
    updated_at: "2026-12-05T00:00:00.000Z",
};

const scopes = {
    top6: { percentage: 30, sales_window_months: 3, application_months: 6 },
    others: { percentage: 20, sales_window_months: 2, application_months: 3 },
};

describe("settingValues", () => {
    it("maps a response with warehouse_safety to the form values", () => {
        const response = ResponseForecastSettingSchema.parse({ ...baseResponse, warehouse_safety: scopes });

        expect(settingValues(response)).toEqual({
            forecast_method: "PERCENTAGE",
            use_lead_time: false,
            sales_history_months: 3,
            safety_window_months: 4,
            fg_forecast_active: true,
            outlet_service_level: 90,
            warehouse_safety: scopes,
            auto_selection_metric: "MAE",
            auto_mape_threshold: null,
            auto_switch_margin: 3,
        });
    });

    it("has no lock-window fallback: a response without warehouse_safety fails the shared schema", () => {
        expect(ResponseForecastSettingSchema.safeParse(baseResponse).success).toBe(false);
    });

    it("reads a response without the margin as the default margin", () => {
        const { auto_switch_margin: _margin, ...withoutMargin } = baseResponse;
        const response = ResponseForecastSettingSchema.parse({ ...withoutMargin, warehouse_safety: scopes });

        expect(settingValues(response).auto_switch_margin).toBe(FORECAST_AUTO_SWITCH_MARGIN_DEFAULT);
    });

    it("gives form values that pass the shared request schema with warehouse_safety in the body", () => {
        const response = ResponseForecastSettingSchema.parse({ ...baseResponse, warehouse_safety: scopes });

        const body = RequestForecastSettingSchema.parse(settingValues(response));

        expect(body.warehouse_safety).toEqual(scopes);
    });

    it("takes the scopes of the response, not the deploy defaults", () => {
        const response = ResponseForecastSettingSchema.parse({ ...baseResponse, warehouse_safety: scopes });

        const values = settingValues(response);

        expect(values.warehouse_safety).toEqual(scopes);
        expect(values.warehouse_safety).not.toEqual(WAREHOUSE_SAFETY_DEFAULTS);
    });
});
