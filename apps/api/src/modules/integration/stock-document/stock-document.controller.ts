import type { Context } from "hono";
import { logActivityFor } from "../../../lib/activity-logger.js";
import { sendSuccess } from "../../../lib/api.response.js";
import { ValidationError } from "../../../lib/errors.js";
import { getValidated } from "../../../lib/validator.js";
import type { IntegrationClientContext } from "../../../types/index.js";
import * as stockDocumentService from "./stock-document.service.js";
import type { RequestIntegrationStockDocumentDTO } from "./stock-document.schema.js";

export const postHandler = async (c: Context) => {
    const client = c.get("integrationClient") as IntegrationClientContext;
    const body = getValidated<RequestIntegrationStockDocumentDTO>(c, "json");
    // N3: the validator has no header target, so the controller compares the key with document_id.
    // A UUID is case-insensitive, so the comparison ignores letter case.
    if (c.req.header("Idempotency-Key")?.toLowerCase() !== body.document_id.toLowerCase()) {
        throw new ValidationError("Validasi gagal", [
            { code: "custom", path: ["Idempotency-Key"], message: "Header Idempotency-Key wajib sama dengan document_id" },
        ]);
    }
    const result = await stockDocumentService.postStockDocument(client, body);
    // BR18: one row per applied document; a replay writes none.
    if (result.status === "applied") {
        await logActivityFor(
            `integration:${client.code}`,
            "CREATE",
            `Dokumen stok ${body.kind} ${body.document_id} di outlet ${body.location.code} (${body.lines.length} baris)`,
        );
    }
    return sendSuccess(c, result, 200);
};
