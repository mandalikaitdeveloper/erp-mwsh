// apps/web/src/test/forecast/forecast.schema.test.ts
import { describe, test, expect } from "vitest";
import { QueryForecastSchema } from "@/features/forecast/forecast.schema";

describe("QueryForecastSchema (FE re-export)", () => {
    test("defaults sortBy to code", () => {
        expect(QueryForecastSchema.parse({}).sortBy).toBe("code");
    });
});
