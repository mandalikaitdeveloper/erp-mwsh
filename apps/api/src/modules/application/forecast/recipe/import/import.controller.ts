import type { Context } from "hono";
import { sendSuccess } from "../../../../../lib/api.response.js";
import { logActivity } from "../../../../../lib/activity-logger.js";
import { GetUploadedFile } from "../../../../../lib/get.file.js";
import { getValidated } from "../../../../../lib/validator.js";
import type { RequestUser } from "../../../../../types/index.js";
import type { ParamFGRecipeImportDTO, RequestFGRecipeImportDTO } from "./import.schema.js";
import * as importService from "./import.service.js";

export const previewHandler = async (c: Context) => {
  const buffer = await GetUploadedFile(c, 413);
  const actorEmail = (c.get("user") as RequestUser).email;
  const data = await importService.preview(buffer, actorEmail);
  await logActivity(c, "CREATE", `Pratinjau import resep ${data.import_id}`);
  return sendSuccess(c, data, 201);
};

export const getPreviewHandler = async (c: Context) => {
  const { import_id } = getValidated<ParamFGRecipeImportDTO>(c, "param");
  const actorEmail = (c.get("user") as RequestUser).email;
  return sendSuccess(c, await importService.getPreview(import_id, actorEmail), 200);
};

export const executeHandler = async (c: Context) => {
  const { import_id, mode } = getValidated<RequestFGRecipeImportDTO>(c, "json");
  const actorEmail = (c.get("user") as RequestUser).email;
  const data = await importService.execute(import_id, actorEmail, mode);
  await logActivity(c, "CREATE", `Enqueued recipe import ${import_id} in mode ${mode}`);
  return sendSuccess(c, data, 202);
};

export const getStatusHandler = async (c: Context) => {
  const { import_id } = getValidated<ParamFGRecipeImportDTO>(c, "param");
  const actorEmail = (c.get("user") as RequestUser).email;
  return sendSuccess(c, await importService.getStatus(import_id, actorEmail), 200);
};
