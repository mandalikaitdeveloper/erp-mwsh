import type { Context } from "hono";
import { sendSuccess } from "../../../../../lib/api.response.js";
import { getValidated } from "../../../../../lib/validator.js";
import { logActivity } from "../../../../../lib/activity-logger.js";
import type { RequestUser } from "../../../../../types/index.js";
import type { RequestRmWorkOrderCorrectionDTO } from "@erp/shared/forecast/rm/work-order.schema";
import * as correctionService from "./correction.service.js";

export const saveCorrectionHandler = async (c: Context) => {
  const { rm_slug } = getValidated<{ rm_slug: string }>(c, "param");
  const body = getValidated<RequestRmWorkOrderCorrectionDTO>(c, "json");
  const actor = (c.get("user") as RequestUser).email;
  const data = await correctionService.saveCorrection(rm_slug, body, actor);
  await logActivity(c, "UPDATE", `RM Recommendation correction: ${rm_slug} ${body.month}/${body.year}`);
  return sendSuccess(c, data, 200);
};
