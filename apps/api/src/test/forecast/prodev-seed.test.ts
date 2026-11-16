import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../config/prisma.js";
import * as forecastRun from "../../modules/application/forecast/internal/forecast.run.shared.js";
import { runForecast } from "../../modules/application/forecast/internal/forecast.run.shared.js";
import * as finishService from "../../modules/application/prodev/projection/finish.service.js";
import { ACTOR, addIssuance, cleanupProdev, createChannel, createRm, pinForecastSetting } from "../prodev/prodev.fixtures.js";
import { LAUNCH, seedProjection } from "../prodev/prodev.seed.js";

// History window of the copy: the 3 months before the launch month (6/2031) are 3, 4, and 5 of 2031.
const HISTORY = [{ year: 2031, month: 3 }, { year: 2031, month: 4 }, { year: 2031, month: 5 }];
const WINDOW = [{ year: 2031, month: 2 }, ...HISTORY];

let restoreSetting: () => Promise<void>;
let previousMethod: string | undefined;
beforeAll(async () => {
  restoreSetting = await pinForecastSetting({ sales_history_months: 3 });
  previousMethod = (await prisma.forecastSetting.findUnique({ where: { id: 1 } }))?.forecast_method;
  await prisma.forecastSetting.update({ where: { id: 1 }, data: { forecast_method: "MODEL" } });
});
afterAll(async () => {
  await cleanup();
  if (previousMethod) await prisma.forecastSetting.update({ where: { id: 1 }, data: { forecast_method: previousMethod as "MODEL" } });
  await restoreSetting();
});

async function cleanup() {
  await prisma.fGSafetyStock.deleteMany({ where: { fg: { item: { sku: { contains: "PRDV" } } } } });
  await prisma.forecast.deleteMany({ where: { fg: { item: { sku: { contains: "PRDV" } } } } });
  await prisma.itemIssuance.deleteMany({ where: { item: { sku: { contains: "PRDV" } } } });
  await cleanupProdev();
}
beforeEach(cleanup);
afterEach(cleanup);

async function finishedProjection(copies: Array<{ year: number; month: number; qty: number }>) {
  const rm = await createRm("sd");
  const { projection, members } = await seedProjection("Sd", [{ key: "SD1", bom: [{ rm, quantity: 1 }] }]);
  const fg = members[0]!;
  // The create already copied the reference sales (zero rows here): the test sets the quantities.
  for (const copy of copies) {
    await prisma.prodevSalesCopy.upsert({
      where: { fg_id_year_month: { fg_id: fg.id, year: copy.year, month: copy.month } },
      create: { projection_id: projection.id, fg_id: fg.id, ...copy },
      update: { qty: copy.qty },
    });
  }
  return { projection, fg };
}

describe("BR14, AC9: the General FG run uses the copied sales of a finished Projection", () => {
  test("without an FGIssuance row in the window the run uses the copy (it is not skipped for a missing anchor month)", async () => {
    const { projection, fg } = await finishedProjection(HISTORY.map((period) => ({ ...period, qty: 100 })));
    await finishService.finish(projection.id, ACTOR);

    const result = await runForecast(prisma, { fg_slug: fg.slug, start_month: LAUNCH.month, start_year: LAUNCH.year, horizon: 2 }, ACTOR);

    expect(result).toMatchObject({ processed_fg_count: 1, skipped_fg_count: 0 });
    const rows = await prisma.forecast.findMany({ where: { fg_id: fg.id }, orderBy: [{ year: "asc" }, { month: "asc" }] });
    expect(rows).toHaveLength(2);
    expect(rows.every((row) => Math.abs(Number(row.base_forecast) - 100) <= 1)).toBe(true);
  });

  test("an OPEN Projection copy is not used: the member is NEW_LAUNCHING and the run does not see it", async () => {
    const { fg } = await finishedProjection(HISTORY.map((period) => ({ ...period, qty: 100 })));

    await expect(runForecast(prisma, { fg_slug: fg.slug, start_month: LAUNCH.month, start_year: LAUNCH.year, horizon: 2 }, ACTOR))
      .rejects.toMatchObject({ statusCode: 404 });
    expect(await prisma.forecast.count({ where: { fg_id: fg.id } })).toBe(0);
  });

  test("a month with an FGIssuance row uses the real sales; the copy fills only the months without a row", async () => {
    const { projection, fg } = await finishedProjection([
      ...HISTORY.map((period) => ({ ...period, qty: 100 })),
      { year: 2031, month: 2, qty: 77 },
    ]);
    await finishService.finish(projection.id, ACTOR);
    const channel = await createChannel();
    await addIssuance(fg.id, channel.id, { year: 2031, month: 4 }, 40);
    await addIssuance(fg.id, channel.id, { year: 2031, month: 5 }, 0);

    const history = await forecastRun.loadFgSalesHistory(prisma, [fg.id], WINDOW);

    expect(Object.fromEntries(history)).toEqual({
      [`${fg.id}|2031|2`]: 77,
      [`${fg.id}|2031|3`]: 100,
      [`${fg.id}|2031|4`]: 40,
      // A row with 0 is still a real row: it replaces the copy.
      [`${fg.id}|2031|5`]: 0,
    });
  });

  test("two channels in one month add up and replace the copy", async () => {
    const { projection, fg } = await finishedProjection([{ year: 2031, month: 5, qty: 100 }]);
    await finishService.finish(projection.id, ACTOR);
    const channel = await createChannel();
    const other = await prisma.issuanceChannel.create({ data: { code: "PRDV-CH2", name: "Prodev channel 2", created_by: ACTOR } });
    await addIssuance(fg.id, channel.id, { year: 2031, month: 5 }, 10);
    await addIssuance(fg.id, other.id, { year: 2031, month: 5 }, 15);

    const history = await forecastRun.loadFgSalesHistory(prisma, [fg.id], WINDOW);

    expect(history.get(`${fg.id}|2031|5`)).toBe(25);
  });

  test("a copy of an OPEN Projection is ignored by the history read", async () => {
    const { fg } = await finishedProjection([{ year: 2031, month: 5, qty: 100 }]);

    const history = await forecastRun.loadFgSalesHistory(prisma, [fg.id], WINDOW);

    expect(history.size).toBe(0);
  });

  test("the read is one statement for the issuance and one for the copies, for any number of FG", async () => {
    const { fg } = await finishedProjection([{ year: 2031, month: 5, qty: 100 }]);
    let raw = 0;
    let groupBy = 0;
    const counting = new Proxy(prisma, {
      get(target, prop, receiver) {
        if (prop === "$queryRaw") return (...args: Parameters<typeof prisma.$queryRaw>) => { raw += 1; return Reflect.get(target, prop, receiver).apply(target, args); };
        if (prop === "itemIssuance") {
          return new Proxy(target.itemIssuance, {
            get(model, method, modelReceiver) {
              if (method === "groupBy") return (...args: unknown[]) => { groupBy += 1; return (Reflect.get(model, method, modelReceiver) as (...a: unknown[]) => unknown).apply(model, args); };
              return Reflect.get(model, method, modelReceiver);
            },
          });
        }
        return Reflect.get(target, prop, receiver);
      },
    }) as typeof prisma;

    await forecastRun.loadFgSalesHistory(counting, [fg.id, "unknown-1", "unknown-2"], WINDOW);

    expect({ raw, groupBy }).toEqual({ raw: 1, groupBy: 1 });
  });
});
