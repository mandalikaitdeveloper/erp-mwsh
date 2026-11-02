import type { Context } from "hono";
import { sendSuccess } from "../../../../../lib/api.response.js";
import type { RequestUser } from "../../../../../types/index.js";
import * as settingsService from "./settings.service.js";

type PurchaseContext = Context<{ Variables: { user: RequestUser } }>;

export const settingsHandler = async (c: PurchaseContext) => sendSuccess(c, settingsService.getPurchaseSettings(), 200);
