import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { PayloadTooLargeError } from "../../../../lib/errors.js";
import { requirePerm } from "../../../../middleware/permission.js";
import { validate } from "../../../../lib/validator.js";
import { PERMISSIONS } from "../../../../lib/permissions.js";
import type { RequestUser } from "../../../../types/index.js";
import { ParamIntegrationClientSchema } from "../integration-client.schema.js";
import { applyCatalogHandler, getCatalogHandler, previewCatalogHandler } from "./sso-catalog.controller.js";
import { RequestSsoCatalogApplySchema, SsoCatalogManifestSchema } from "./sso-catalog.schema.js";

// AB16: a manifest holds at most 200 keys, so 512 KiB is far above a real file. The limit runs before validate parses the body.
const CATALOG_BODY_LIMIT_BYTES = 512 * 1024;
const catalogBodyLimit = bodyLimit({
    maxSize: CATALOG_BODY_LIMIT_BYTES,
    onError: () => { throw new PayloadTooLargeError("Ukuran file katalog melebihi 512 KiB"); },
});

// Mounted at /:code/sso/catalog by integration-client.route.ts.
const ssoCatalogRoute = new Hono<{ Variables: { user: RequestUser } }>();

ssoCatalogRoute.get("/", requirePerm(PERMISSIONS.system.integrationRead), validate("param", ParamIntegrationClientSchema), getCatalogHandler);
ssoCatalogRoute.post("/preview", requirePerm(PERMISSIONS.system.integrationManage), catalogBodyLimit, validate("param", ParamIntegrationClientSchema), validate("json", SsoCatalogManifestSchema), previewCatalogHandler);
ssoCatalogRoute.put("/", requirePerm(PERMISSIONS.system.integrationManage), catalogBodyLimit, validate("param", ParamIntegrationClientSchema), validate("json", RequestSsoCatalogApplySchema), applyCatalogHandler);

export default ssoCatalogRoute;
