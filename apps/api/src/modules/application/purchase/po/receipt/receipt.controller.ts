import type { Context } from "hono";
import { sendSuccess } from "../../../../../lib/api.response.js";
import { logActivity } from "../../../../../lib/activity-logger.js";
import { getValidated } from "../../../../../lib/validator.js";
import type { RequestUser } from "../../../../../types/index.js";
import type { ParamPurchaseOrderDTO } from "../po.schema.js";
import type { ParamPurchaseReceiptDTO } from "./receipt.schema.js";
import type {
  CreateReceiptInput,
  ReverseReceiptInput,
} from "./receipt.service.js";
import * as receiptService from "./receipt.service.js";

type PurchaseContext = Context<{ Variables: { user: RequestUser } }>;

export const createReceiptHandler = async (c: PurchaseContext) => {
  const { slug: poSlug } = getValidated<
    Pick<ParamPurchaseOrderDTO, "slug">
  >(c, "param");
  const body = getValidated<CreateReceiptInput>(c, "json");
  const actor = c.get("user");
  const result = await receiptService.createReceiptWithReplayInfo(poSlug, body, actor.email, actor);
  const data = result.data;

  if (result.created && !result.auditLogged) await logActivity(
    c,
    "CREATE",
    `Posted purchase receipt ${data.receipt_number} for PO ${data.po_slug}`,
  );
  return sendSuccess(c, data, 201);
};

export const reverseReceiptHandler = async (c: PurchaseContext) => {
  const { receipt_slug } = getValidated<
    Pick<ParamPurchaseReceiptDTO, "receipt_slug">
  >(c, "param");
  const body = getValidated<ReverseReceiptInput>(c, "json");
  const actor = c.get("user");
  const result = await receiptService.reverseReceiptWithReplayInfo(
    receipt_slug,
    body,
    actor.email,
    actor,
  );

  const data = result.data;
  if (result.created && !result.auditLogged) await logActivity(
    c,
    "UPDATE",
    `Reversed purchase receipt line as ${data.receipt_number} for PO ${data.po_slug}`,
  );
  return sendSuccess(c, data, 201);
};
