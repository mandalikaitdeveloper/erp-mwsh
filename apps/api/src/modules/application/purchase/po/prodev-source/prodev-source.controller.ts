import type { Context } from "hono";
import { sendSuccess } from "../../../../../lib/api.response.js";
import { getValidated } from "../../../../../lib/validator.js";
import type { RequestUser } from "../../../../../types/index.js";
import type { QueryPurchaseOrderProdevSourceDTO } from "./prodev-source.schema.js";
import * as prodevSourceService from "./prodev-source.service.js";

type PurchaseContext = Context<{ Variables: { user: RequestUser } }>;

export const listProdevSourcesHandler = async (c: PurchaseContext) => {
  const query = getValidated<QueryPurchaseOrderProdevSourceDTO>(c, "query");
  return sendSuccess(c, await prodevSourceService.listProdevSources(query, c.get("user")), 200);
};
