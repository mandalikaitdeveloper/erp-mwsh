import type { Context } from "hono";
import { sendSuccess } from "../../../../lib/api.response.js";
import { logActivity } from "../../../../lib/activity-logger.js";
import { getLatest } from "../../../../lib/exchange-rate.js";
import { refresh } from "./exchange-rate.service.js";

export const getLatestHandler = async (c: Context) => {
  const data = await getLatest();
  return sendSuccess(c, data, 200);
};

export const refreshHandler = async (c: Context) => {
  const data = await refresh();
  await logActivity(c, "CREATE", "Force refreshed exchange rate from Bank Indonesia");
  return sendSuccess(c, data, 200);
};
