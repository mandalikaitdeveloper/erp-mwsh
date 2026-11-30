import type { Context } from "hono";
import { auditIdentityOf, logActivity } from "../../../../lib/activity-logger.js";
import { csvResponse, sendSuccess } from "../../../../lib/api.response.js";
import { ForbiddenError } from "../../../../lib/errors.js";
import { getValidated, hasPerm } from "../../../../lib/validator.js";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import type { RequestUser } from "../../../../types/index.js";
import {
    describeBulkOthers,
    describeBulkPlanPurchase,
    describeBulkStatus,
    describeCleanTrash,
    describeItemCreate,
    describeItemReport,
    describeItemRestore,
    describeItemTrash,
    describeItemTrashWithRecipe,
    describeItemUpdate,
    describePermanentDelete,
    activityDescriptionBudget,
} from "../shared/item-log.shared.js";
import { describeItemPrint, reportItemCsv, reportItemRows } from "../shared/item-report.shared.js";
import { bulkChangeItemOthers } from "../shared/item-others.shared.js";
import { bulkChangeItemPlanPurchase } from "../shared/item-plan-purchase.shared.js";
import { bulkChangeItemStatus } from "../shared/item-status.shared.js";
import { cleanItemTrash, deleteTrashedItem, restoreItem, trashItem, trashItemWithRecipe } from "../shared/item-trash.shared.js";
import * as itemService from "../shared/item.shared.js";
import type { BulkOthersItemDTO, BulkPlanPurchaseItemDTO, BulkStatusItemDTO, ParamItemDTO, QueryFgItemDTO, QueryTrashFgItemDTO, RequestReportFgItemDTO, RequestCreateFgItemDTO, RequestUpdateFgItemDTO } from "./fg.schema.js";
import { supplierAccess } from "../shared/item-supplier.shared.js";

// BR36: the recipe line count of a row is readable with production:recipe:read only.
const recipeReadAccess = (c: Context) => hasPerm(c, PERMISSIONS.production.recipeRead);

export const listFGItemsHandler = async (c: Context) => {
    const query = getValidated<QueryFgItemDTO>(c, "query");
    // BR8: the list returns only the supplier rows the actor can read, and its filters follow that.
    return sendSuccess(c, await itemService.listItems("FG", query, supplierAccess(c), recipeReadAccess(c)), 200);
};

export const detailFGItemHandler = async (c: Context) => {
    const { id } = getValidated<ParamItemDTO>(c, "param");
    return sendSuccess(c, await itemService.getItem("FG", id, supplierAccess(c), recipeReadAccess(c)), 200);
};

export const createFGItemHandler = async (c: Context) => {
    const data = getValidated<RequestCreateFgItemDTO>(c, "json");
    const actorEmail = (c.get("user") as RequestUser).email;
    const created = await itemService.createItem({ type: "FG", data }, actorEmail, supplierAccess(c));
    await logActivity(c, "CREATE", describeItemCreate(created));
    return sendSuccess(c, created, 201);
};

export const updateFGItemHandler = async (c: Context) => {
    const { id } = getValidated<ParamItemDTO>(c, "param");
    const data = getValidated<RequestUpdateFgItemDTO>(c, "json");
    const actorEmail = (c.get("user") as RequestUser).email;
    // The read before the write gives the old values for the log. A wrong type or a deleted row is 404 here.
    const before = await itemService.getItem("FG", id, supplierAccess(c));
    const updated = await itemService.updateItem({ type: "FG", id, data }, actorEmail, supplierAccess(c));
    // W2-1: the act-as prefix counts against the 255-character description, so the composer
    // keeps the supplier count whole inside what remains.
    const user = c.get("user") as RequestUser | undefined;
    const actAsTargetEmail = user === undefined ? undefined : auditIdentityOf(user).actAsTargetEmail;
    await logActivity(c, "UPDATE", describeItemUpdate(before, updated, activityDescriptionBudget(actAsTargetEmail)));
    return sendSuccess(c, updated, 200);
};

export const trashFGItemHandler = async (c: Context) => {
    const { id } = getValidated<ParamItemDTO>(c, "param");
    const query = getValidated<QueryTrashFgItemDTO>(c, "query");
    const actorEmail = (c.get("user") as RequestUser).email;
    if (query.delete_recipe && query.version !== undefined) {
        // BR36: the recipe delete needs production:recipe:write. The check runs before the transaction (AB18).
        if (!hasPerm(c, PERMISSIONS.production.recipeWrite)) {
            throw new ForbiddenError("Tidak memiliki izin untuk menghapus resep produk ini.", "FORBIDDEN");
        }
        const { item, removedLines } = await trashItemWithRecipe(id, actorEmail, Number(query.version));
        await logActivity(c, "DELETE", describeItemTrashWithRecipe(item, removedLines));
        return sendSuccess(c, item, 200);
    }
    const trashed = await trashItem("FG", id, actorEmail);
    await logActivity(c, "DELETE", describeItemTrash(trashed));
    return sendSuccess(c, trashed, 200);
};

export const restoreFGItemHandler = async (c: Context) => {
    const { id } = getValidated<ParamItemDTO>(c, "param");
    const actorEmail = (c.get("user") as RequestUser).email;
    const restored = await restoreItem("FG", id, actorEmail);
    await logActivity(c, "UPDATE", describeItemRestore(restored));
    return sendSuccess(c, restored, 200);
};

export const cleanFGItemTrashHandler = async (c: Context) => {
    const { count, skipped, skips, skus } = await cleanItemTrash("FG");
    await logActivity(c, "CLEAN", describeCleanTrash("FG", count, skus, skips));
    return sendSuccess(c, { count, skipped }, 200);
};

export const bulkStatusFGItemHandler = async (c: Context) => {
    const data = getValidated<BulkStatusItemDTO>(c, "json");
    const actorEmail = (c.get("user") as RequestUser).email;
    const { count, skus } = await bulkChangeItemStatus("FG", data, actorEmail);
    await logActivity(c, "UPDATE", describeBulkStatus("FG", data.status, skus));
    return sendSuccess(c, { count }, 200);
};

export const reportCsvFGItemHandler = async (c: Context) => {
    const request = getValidated<RequestReportFgItemDTO>(c, "json");
    const data = await reportItemCsv("FG", request, supplierAccess(c));
    await logActivity(c, "CREATE", describeItemReport("FG", request));
    return csvResponse(data, "fg-item-report.csv");
};

export const reportPrintFGItemHandler = async (c: Context) => {
    const request = getValidated<RequestReportFgItemDTO>(c, "json");
    const data = await reportItemRows("FG", request, supplierAccess(c));
    await logActivity(c, "CREATE", describeItemPrint("FG", request));
    return sendSuccess(c, data, 200);
};

export const bulkOthersFGItemHandler = async (c: Context) => {
    const data = getValidated<BulkOthersItemDTO>(c, "json");
    const actorEmail = (c.get("user") as RequestUser).email;
    const { count, skus } = await bulkChangeItemOthers("FG", data, actorEmail);
    await logActivity(c, "UPDATE", describeBulkOthers("FG", data.is_others, skus));
    return sendSuccess(c, { count }, 200);
};

// BR10: bulk on or off for the selected FG items; the log names the SKUs and the new value (A04).
export const bulkPlanPurchaseFGItemHandler = async (c: Context) => {
    const data = getValidated<BulkPlanPurchaseItemDTO>(c, "json");
    const actorEmail = (c.get("user") as RequestUser).email;
    const { count, skus } = await bulkChangeItemPlanPurchase("FG", data, actorEmail);
    await logActivity(c, "UPDATE", describeBulkPlanPurchase("FG", data.plan_purchase, skus));
    return sendSuccess(c, { count }, 200);
};

export const permanentDeleteFGItemHandler = async (c: Context) => {
    const { id } = getValidated<ParamItemDTO>(c, "param");
    const { sku } = await deleteTrashedItem("FG", id);
    await logActivity(c, "DELETE", describePermanentDelete("FG", sku));
    return sendSuccess(c, { count: 1 }, 200);
};
