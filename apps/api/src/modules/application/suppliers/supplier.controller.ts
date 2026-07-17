import type { Context } from "hono";
import { sendSuccess } from "../../../lib/api.response.js";
import { getValidated } from "../../../lib/validator.js";
import { logActivity } from "../../../lib/activity-logger.js";
import * as supplierService from "./supplier.service.js";
import type {
    RequestSupplierDTO,
    QuerySupplierDTO,
    ParamSupplierDTO,
} from "./supplier.schema.js";
import type { RequestUser } from "../../../types/index.js";

export const listHandler = async (c: Context) => {
    const query = getValidated<QuerySupplierDTO>(c, "query");
    const data = await supplierService.list(query);
    return sendSuccess(c, data, 200);
};

export const detailHandler = async (c: Context) => {
    const { slug } = getValidated<ParamSupplierDTO>(c, "param");
    const data = await supplierService.detail(slug);
    return sendSuccess(c, data, 200);
};

export const createHandler = async (c: Context) => {
    const body = getValidated<RequestSupplierDTO>(c, "json");
    const actorEmail = (c.get("user") as RequestUser).email;
    const data = await supplierService.create(body, actorEmail);
    await logActivity(c, "CREATE", `Supplier: ${data.name} [${data.code}]`);
    return sendSuccess(c, data, 201);
};

export const updateHandler = async (c: Context) => {
    const { slug } = getValidated<ParamSupplierDTO>(c, "param");
    const body = getValidated<Partial<RequestSupplierDTO>>(c, "json");
    const actorEmail = (c.get("user") as RequestUser).email;
    const data = await supplierService.update(slug, body, actorEmail);
    await logActivity(c, "UPDATE", `Supplier: ${data.name} [${data.code}]`);
    return sendSuccess(c, data, 200);
};

export const softDeleteHandler = async (c: Context) => {
    const { slug } = getValidated<ParamSupplierDTO>(c, "param");
    const actorEmail = (c.get("user") as RequestUser).email;
    const data = await supplierService.softDelete(slug, actorEmail);
    await logActivity(c, "DELETE", `Soft deleted supplier ${slug}`);
    return sendSuccess(c, data, 200);
};

export const restoreHandler = async (c: Context) => {
    const { slug } = getValidated<ParamSupplierDTO>(c, "param");
    const actorEmail = (c.get("user") as RequestUser).email;
    const data = await supplierService.restore(slug, actorEmail);
    await logActivity(c, "UPDATE", `Restored supplier ${slug}`);
    return sendSuccess(c, data, 200);
};

export const cleanTrashHandler = async (c: Context) => {
    const actorEmail = (c.get("user") as RequestUser).email;
    const data = await supplierService.cleanTrash(actorEmail);
    await logActivity(c, "CLEAN", `Cleaned ${data.deleted} trashed suppliers`);
    return sendSuccess(c, data, 200);
};

export const exportHandler = async (c: Context) => {
    const query  = getValidated<QuerySupplierDTO>(c, "query");
    const buffer = await supplierService.exportCsv(query);
    // reason: Buffer structurally compatible dengan BodyInit tapi TypeScript requires explicit cast
    return new Response(buffer as unknown as BodyInit, {
        status: 200,
        headers: {
            "Content-Type":        "text/csv; charset=utf-8",
            "Content-Disposition": `attachment; filename="suppliers-export-${Date.now()}.csv"`,
        },
    });
};

export const exportRowsHandler = async (c: Context) => {
    const query = getValidated<QuerySupplierDTO>(c, "query");
    const data  = await supplierService.exportRows(query);
    return sendSuccess(c, data, 200);
};
