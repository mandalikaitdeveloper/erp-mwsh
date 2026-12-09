import type { Context } from "hono";
import { auditIdentityOf, logActivity } from "../../../../lib/activity-logger.js";
import { csvResponse, sendSuccess } from "../../../../lib/api.response.js";
import { getValidated } from "../../../../lib/validator.js";
import type { RequestUser } from "../../../../types/index.js";
import {
    describeBulkOthers,
    describeBulkStatus,
    describeCleanTrash,
    describeItemCreate,
    describeItemReport,
    describeItemRestore,
    describeItemTrash,
    describeItemUpdate,
    describePermanentDelete,
    activityDescriptionBudget,
} from "../item-log.service.js";
import { describeItemPrint, reportItemCsv, reportItemRows } from "../item-report.service.js";
import { bulkChangeItemOthers } from "../item-others.service.js";
import { bulkChangeItemStatus } from "../item-status.service.js";
import { cleanItemTrash, deleteTrashedItem, restoreItem, trashItem } from "../item-trash.service.js";
import * as itemService from "../item.service.js";
import type { BulkOthersItemDTO, BulkStatusItemDTO, ParamItemDTO, QueryRmItemDTO, RequestReportRmItemDTO, RequestCreateRmItemDTO, RequestUpdateRmItemDTO } from "./rm.schema.js";
import { supplierAccess } from "../item-supplier.service.js";

const requestUser = (c: Context): RequestUser | undefined => c.get("user") as RequestUser | undefined;

export const listRMItemsHandler = async (c: Context) => {
    const query = getValidated<QueryRmItemDTO>(c, "query");
    // BR8: the list returns only the supplier rows the actor can read, and its filters follow that.
    return sendSuccess(c, await itemService.listItems("RM", query, supplierAccess(requestUser(c))), 200);
};

export const detailRMItemHandler = async (c: Context) => {
    const { id } = getValidated<ParamItemDTO>(c, "param");
    return sendSuccess(c, await itemService.getItem("RM", id, supplierAccess(requestUser(c))), 200);
};

export const createRMItemHandler = async (c: Context) => {
    const data = getValidated<RequestCreateRmItemDTO>(c, "json");
    const actorEmail = (c.get("user") as RequestUser).email;
    const created = await itemService.createItem({ type: "RM", data }, actorEmail, supplierAccess(requestUser(c)));
    await logActivity(c, "CREATE", describeItemCreate(created));
    return sendSuccess(c, created, 201);
};

export const updateRMItemHandler = async (c: Context) => {
    const { id } = getValidated<ParamItemDTO>(c, "param");
    const data = getValidated<RequestUpdateRmItemDTO>(c, "json");
    const actorEmail = (c.get("user") as RequestUser).email;
    // The read before the write gives the old values for the log. A wrong type or a deleted row is 404 here.
    const before = await itemService.getItem("RM", id, supplierAccess(requestUser(c)));
    const updated = await itemService.updateItem({ type: "RM", id, data }, actorEmail, supplierAccess(requestUser(c)));
    // W2-1: the act-as prefix counts against the 255-character description, so the composer
    // keeps the supplier count whole inside what remains.
    const user = c.get("user") as RequestUser | undefined;
    const actAsTargetEmail = user === undefined ? undefined : auditIdentityOf(user).actAsTargetEmail;
    await logActivity(c, "UPDATE", describeItemUpdate(before, updated, activityDescriptionBudget(actAsTargetEmail)));
    return sendSuccess(c, updated, 200);
};

export const trashRMItemHandler = async (c: Context) => {
    const { id } = getValidated<ParamItemDTO>(c, "param");
    const actorEmail = (c.get("user") as RequestUser).email;
    const trashed = await trashItem("RM", id, actorEmail);
    await logActivity(c, "DELETE", describeItemTrash(trashed));
    return sendSuccess(c, trashed, 200);
};

export const restoreRMItemHandler = async (c: Context) => {
    const { id } = getValidated<ParamItemDTO>(c, "param");
    const actorEmail = (c.get("user") as RequestUser).email;
    const restored = await restoreItem("RM", id, actorEmail);
    await logActivity(c, "UPDATE", describeItemRestore(restored));
    return sendSuccess(c, restored, 200);
};

export const cleanRMItemTrashHandler = async (c: Context) => {
    const { count, skipped, skips, skus } = await cleanItemTrash("RM");
    await logActivity(c, "CLEAN", describeCleanTrash("RM", count, skus, skips));
    return sendSuccess(c, { count, skipped }, 200);
};

export const bulkStatusRMItemHandler = async (c: Context) => {
    const data = getValidated<BulkStatusItemDTO>(c, "json");
    const actorEmail = (c.get("user") as RequestUser).email;
    const { count, skus } = await bulkChangeItemStatus("RM", data, actorEmail);
    await logActivity(c, "UPDATE", describeBulkStatus("RM", data.status, skus));
    return sendSuccess(c, { count }, 200);
};

export const reportCsvRMItemHandler = async (c: Context) => {
    const request = getValidated<RequestReportRmItemDTO>(c, "json");
    const data = await reportItemCsv("RM", request, supplierAccess(requestUser(c)));
    await logActivity(c, "CREATE", describeItemReport("RM", request));
    return csvResponse(data, "rm-item-report.csv");
};

export const reportPrintRMItemHandler = async (c: Context) => {
    const request = getValidated<RequestReportRmItemDTO>(c, "json");
    const data = await reportItemRows("RM", request, supplierAccess(requestUser(c)));
    await logActivity(c, "CREATE", describeItemPrint("RM", request));
    return sendSuccess(c, data, 200);
};

export const bulkOthersRMItemHandler = async (c: Context) => {
    const data = getValidated<BulkOthersItemDTO>(c, "json");
    const actorEmail = (c.get("user") as RequestUser).email;
    const { count, skus } = await bulkChangeItemOthers("RM", data, actorEmail);
    await logActivity(c, "UPDATE", describeBulkOthers("RM", data.is_others, skus));
    return sendSuccess(c, { count }, 200);
};

export const permanentDeleteRMItemHandler = async (c: Context) => {
    const { id } = getValidated<ParamItemDTO>(c, "param");
    const { sku } = await deleteTrashedItem("RM", id);
    await logActivity(c, "DELETE", describePermanentDelete("RM", sku));
    return sendSuccess(c, { count: 1 }, 200);
};
