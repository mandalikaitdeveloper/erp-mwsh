import { beforeAll, beforeEach, afterEach, expect, test } from "bun:test";
import app from "../../../app.js";
import prisma from "../../../config/prisma.js";
import { encryptAccess } from "../../../lib/paseto.js";
import { TEST_SUPERADMIN_ID } from "../../setup.js";
import { ForecastHistoryContextSchema } from "@erp/shared/forecast/history/history-meta.schema";
import { cleanupHistoryFixtures, ensureForecastSetting, seedGeneralFg, seedOthersFg, seedForecastRow, seedRegularRm, HIST_ACTOR, HIST_MONTH, HIST_YEAR } from "./history.fixtures.js";
let token: string;
beforeAll(async () => { token = await encryptAccess({ sub: TEST_SUPERADMIN_ID, role: "superadmin", perms: [], is_system: true, email: HIST_ACTOR }); });
beforeEach(async () => { await cleanupHistoryFixtures(); await ensureForecastSetting(); });
afterEach(cleanupHistoryFixtures);
test.each(["FG_GENERAL", "FG_OTHERS", "RM"] as const)("HTTP finalize %s captures selected horizon and is idempotent", async (scope) => {
  if (scope === "RM") { await seedRegularRm("FINALIZE"); await prisma.forecastSetting.update({ where: { id: 1 }, data: { fg_forecast_active: true } }); }
  else { const fg = await (scope === "FG_OTHERS" ? seedOthersFg : seedGeneralFg)("FINALIZE"); await seedForecastRow(fg.id, HIST_YEAR, HIST_MONTH, 500); }
  const path = scope === "RM" ? "/api/app/forecast/rm/finalize" : scope === "FG_OTHERS" ? "/api/app/forecast/others/finalize" : "/api/app/forecast/finalize";
  const request = () => app.request(path, { method: "PATCH", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, body: JSON.stringify({ month: HIST_MONTH, year: HIST_YEAR, horizon: 5, ...(scope === "RM" ? { po_months: 2 } : {}) }) });
  const res = await request(); expect(res.status).toBe(200);
  const body = await res.json() as { data: { history?: unknown } };
  const context = ForecastHistoryContextSchema.parse(body.data.history);
  expect(context).toMatchObject({ state: "COMPLETE", scope, horizon: 5, po_months: scope === "RM" ? 2 : null });
  const again = await request(); expect(again.status).toBe(200);
  expect(await prisma.forecastArchive.count({ where: { scope, year: HIST_YEAR, month: HIST_MONTH } })).toBe(1);
});
