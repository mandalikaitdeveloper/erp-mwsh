import { Hono } from "hono";
import { requirePerm } from "../../../../../../middleware/permission.js";
import { validate } from "../../../../../../lib/validator.js";
import {
    QueryRMIssuanceImportSchema,
    ParamRMIssuanceImportSchema,
    RequestExecuteRMIssuanceImportSchema,
} from "./import.schema.js";
import {
    previewHandler, getPreviewHandler, executeHandler, getStatusHandler,
} from "./import.controller.js";
import type { RequestUser } from "../../../../../../types/index.js";

const importRoute = new Hono<{ Variables: { user: RequestUser } }>();

importRoute.post("/preview",
    requirePerm("inventory:rm-issuance:import"),
    previewHandler,
);

importRoute.get("/preview/:import_id",
    requirePerm("inventory:rm-issuance:import"),
    validate("param", ParamRMIssuanceImportSchema),
    getPreviewHandler,
);

importRoute.post("/execute",
    requirePerm("inventory:rm-issuance:import"),
    validate("json", RequestExecuteRMIssuanceImportSchema),
    executeHandler,
);

importRoute.get("/status/:import_id",
    requirePerm("inventory:rm-issuance:import"),
    validate("param", ParamRMIssuanceImportSchema),
    getStatusHandler,
);

export default importRoute;
