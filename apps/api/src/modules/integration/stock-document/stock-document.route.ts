import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { PayloadTooLargeError } from "../../../lib/errors.js";
import { validate } from "../../../lib/validator.js";
import { requireScope } from "../../../middleware/integration-scope.js";
import type { IntegrationClientContext } from "../../../types/index.js";
import { RequestIntegrationStockDocumentSchema } from "./stock-document.schema.js";
import { postHandler } from "./stock-document.controller.js";

// BR16: 200 lines fit well under 512 KB; a larger body is refused before it is parsed.
const STOCK_DOCUMENT_MAX_BODY_BYTES = 512 * 1024;

const stockDocumentRoute = new Hono<{ Variables: { integrationClient: IntegrationClientContext } }>();

// Auth and rate limit run in the parent router. The scope check comes before the body is read (BR1).
stockDocumentRoute.post(
    "/",
    requireScope("integration:stock:write"),
    bodyLimit({ maxSize: STOCK_DOCUMENT_MAX_BODY_BYTES, onError: () => { throw new PayloadTooLargeError("Body dokumen stok melebihi 512 KB"); } }),
    validate("json", RequestIntegrationStockDocumentSchema),
    postHandler,
);

export default stockDocumentRoute;
