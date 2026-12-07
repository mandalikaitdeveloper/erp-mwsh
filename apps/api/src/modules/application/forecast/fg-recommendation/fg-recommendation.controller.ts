import type { Context } from "hono";
import { sendSuccess } from "../../../../lib/api.response.js";
import { csvResponse } from "../../../../lib/api.response.js";
import { getValidated } from "../../../../lib/validator.js";
import { logActivity } from "../../../../lib/activity-logger.js";
import type { QueryFgRecommendationDTO, RequestFgRecommendationReportDTO } from "./fg-recommendation.schema.js";
import * as service from "./fg-recommendation.service.js";

export const listHandler = async (c: Context) => sendSuccess(c, await service.list(getValidated<QueryFgRecommendationDTO>(c, "query")), 200);

export const reportPrintHandler = async (c: Context) => {
  const request = getValidated<RequestFgRecommendationReportDTO>(c, "json");
  const report = await service.reportRows(request);
  await logActivity(c, "CREATE", `FG recommendation report print scope=${request.scope}`);
  return sendSuccess(c, report, 200);
};

export const reportCsvHandler = async (c: Context) => {
  const request = getValidated<RequestFgRecommendationReportDTO>(c, "json");
  const csv = await service.reportCsv(request);
  await logActivity(c, "CREATE", `FG recommendation report CSV scope=${request.scope}`);
  return csvResponse(csv, "rekomendasi-fg.csv");
};
