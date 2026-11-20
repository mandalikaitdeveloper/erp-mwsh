import type { Context } from "hono";
import { sendSuccess } from "../../../../lib/api.response.js";
import { getValidated } from "../../../../lib/validator.js";
import { logActivity } from "../../../../lib/activity-logger.js";
import type { ParamIntegrationClientDTO } from "../integration-client.schema.js";
import * as ssoCatalogService from "./sso-catalog.service.js";
import type { RequestSsoCatalogApplyDTO, SsoCatalogManifestDTO } from "./sso-catalog.schema.js";

export const getCatalogHandler = async (c: Context) => {
    const { code } = getValidated<ParamIntegrationClientDTO>(c, "param");
    return sendSuccess(c, await ssoCatalogService.getSsoCatalog(code), 200);
};

export const previewCatalogHandler = async (c: Context) => {
    const { code } = getValidated<ParamIntegrationClientDTO>(c, "param");
    const manifest = getValidated<SsoCatalogManifestDTO>(c, "json");
    return sendSuccess(c, await ssoCatalogService.previewSsoCatalog(code, manifest), 200);
};

export const applyCatalogHandler = async (c: Context) => {
    const { code } = getValidated<ParamIntegrationClientDTO>(c, "param");
    const body = getValidated<RequestSsoCatalogApplyDTO>(c, "json");
    const result = await ssoCatalogService.applySsoCatalog(code, body);
    // AC47: one row per apply that changed the catalog, with the counts; an equal file writes none.
    if (!result.unchanged) {
        await logActivity(c, "UPDATE", `Katalog izin SSO: ${code}, +${result.added} ubah ${result.changed} pulih ${result.revived} pensiun ${result.retired} hapus ${result.removed}`);
    }
    return sendSuccess(c, result, 200);
};
