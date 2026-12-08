import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../config/prisma.js";
import { loadItemSalesHistory } from "../../modules/application/forecast/internal/forecast.run.shared.js";
import { itemForecastFixture } from "./fixtures/item-forecast.fixture.js";

// Replaces the General FG run BR14, AC9 (the run used the copied sales of a FINISHED Prodev Projection).
// S8 README ID3: the item run does not read `prodev_sales_copies` until S9. Real sales are the only history.
const fixture = itemForecastFixture({ prefix: "FCPS-" });
beforeEach(fixture.cleanup);
afterEach(fixture.cleanup);

describe("ID3: the item run does not read the Prodev sales copy", () => {
    test("a month without an issuance row has no history entry (no fallback to a copy)", async () => {
        const item = await fixture.createFgItem({ suffix: "A" });
        const channel = await fixture.createChannel();
        await fixture.addIssuance(item.id, channel.id, { year: 2031, month: 4 }, 40);
        await fixture.addIssuance(item.id, channel.id, { year: 2031, month: 5 }, 0);

        const history = await loadItemSalesHistory(prisma, [item.id], [{ year: 2031, month: 3 }, { year: 2031, month: 4 }, { year: 2031, month: 5 }]);

        // A row with 0 stays a real row; March has none.
        expect(Object.fromEntries(history)).toEqual({ [`${item.id}|2031|4`]: 40, [`${item.id}|2031|5`]: 0 });
    });

    test("the source of the run does not name the copy table", () => {
        const source = readFileSync(new URL("../../modules/application/forecast/internal/forecast.run.shared.ts", import.meta.url), "utf8");
        expect(source).not.toContain("prodev_sales_copies");
        expect(source).not.toContain("prodevSalesCopy");
    });
});
