import type { Context } from "hono";
import { sendSuccess, csvResponse } from "../../../../../../lib/api.response.js";
import { getValidated } from "../../../../../../lib/validator.js";
import { logActivity } from "../../../../../../lib/activity-logger.js";
import { GetUploadedFile } from "../../../../../../lib/get.file.js";
import * as importService from "./import.service.js";
import type {
  RequestExecuteFGStockImportDTO,
  ParamFGStockImportDTO,
} from "./import.schema.js";
import type { RequestUser } from "../../../../../../types/index.js";

export const templateHandler = async (_c: Context) => {
  const buffer = await importService.template();
  return csvResponse(buffer, "fg-stock-import-template.csv");
};

export const previewHandler = async (c: Context) => {
  const buffer = await GetUploadedFile(c);
  const actorEmail = (c.get("user") as RequestUser).email;
  const data = await importService.preview(buffer, actorEmail);
  return sendSuccess(c, data, 201);
};

export const getPreviewHandler = async (c: Context) => {
  const { import_id } = getValidated<ParamFGStockImportDTO>(c, "param");
  const actorEmail = (c.get("user") as RequestUser).email;
  const data = await importService.getPreview(import_id, actorEmail);
  return sendSuccess(c, data, 200);
};

export const executeHandler = async (c: Context) => {
  const { import_id, period_month } = getValidated<RequestExecuteFGStockImportDTO>(c, "json");
  const actorEmail = (c.get("user") as RequestUser).email;
  const data = await importService.execute(import_id, actorEmail, period_month);
  await logActivity(c, "CREATE", `Import stock FG #${import_id} bulan ${period_month}`);
  return sendSuccess(c, data, 202);
};

export const getStatusHandler = async (c: Context) => {
  const { import_id } = getValidated<ParamFGStockImportDTO>(c, "param");
  const actorEmail = (c.get("user") as RequestUser).email;
  const data = await importService.getStatus(import_id, actorEmail);
  return sendSuccess(c, data, 200);
};
