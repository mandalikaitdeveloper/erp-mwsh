import { expect, test } from "bun:test";

const settingsRoutePath = "src/modules/application/forecast/settings/settings.route.ts";

test("Forecast bootstrap confirm route validates with the canonical shared contract", async () => {
    const source = await Bun.file(settingsRoutePath).text();

    expect(source).toContain("RequestForecastBootstrapConfirmSchema");
    expect(source).not.toContain("const bootstrapConfirmSchema = z.object");
    expect(source).toContain('validate("json", RequestForecastBootstrapConfirmSchema)');
});
