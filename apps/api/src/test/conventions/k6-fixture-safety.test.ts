import { describe, expect, test } from "bun:test";
import packageJson from "../../../package.json" with { type: "json" };

describe("K6 fixture safety", () => {
    test("always seeds fixtures with the test environment", () => {
        expect(packageJson.scripts["test:k6:seed-fixtures"]).toStartWith("NODE_ENV=test ");
    });
});
