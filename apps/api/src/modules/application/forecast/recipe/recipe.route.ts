import { REPORT_MAX_BODY_BYTES } from "@erp/shared/report/report.schema";
import { RequestFGRecipeTableReportSchema } from "@erp/shared/forecast/recipe/recipe.schema";
import { reportPrintHandler, reportCsvHandler } from "./recipe.controller.js";
import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { requirePerm } from "../../../../middleware/permission.js";
import { validate } from "../../../../lib/validator.js";
import { PayloadTooLargeError } from "../../../../lib/errors.js";
import {
    RequestFGRecipeSchema,
    QueryFGRecipeSchema,
    QueryFGRecipeExportSchema,
    ParamFGRecipeSchema,
} from "@erp/shared/forecast/recipe/recipe.schema";
import { listHandler, detailHandler, materialOptionsHandler, upsertHandler, deleteHandler, exportCsvHandler, exportPrintHandler } from "./recipe.controller.js";
import importRoute from "./import/import.route.js";
import materialsRoute from "./materials/materials.route.js";
import type { RequestUser } from "../../../../types/index.js";

const recipeRoute = new Hono<{ Variables: { user: RequestUser } }>();

recipeRoute.post("/report/print", requirePerm("forecast:recipe:read"), bodyLimit({ maxSize: REPORT_MAX_BODY_BYTES, onError: () => { throw new PayloadTooLargeError("Report body exceeds 16 MiB."); } }), validate("json", RequestFGRecipeTableReportSchema), reportPrintHandler);
recipeRoute.post("/report/csv", requirePerm("forecast:recipe:read"), bodyLimit({ maxSize: REPORT_MAX_BODY_BYTES, onError: () => { throw new PayloadTooLargeError("Report body exceeds 16 MiB."); } }), validate("json", RequestFGRecipeTableReportSchema), reportCsvHandler);

recipeRoute.use("/import/preview", bodyLimit({
    maxSize: 11 * 1024 * 1024,
    onError: () => { throw new PayloadTooLargeError("Ukuran multipart melebihi batas unggah resep"); },
}));

recipeRoute.get("/",
    requirePerm("forecast:recipe:read"),
    validate("query", QueryFGRecipeSchema),
    listHandler,
);
recipeRoute.get("/lookup/materials",
    requirePerm("forecast:recipe:write"),
    validate("query", QueryFGRecipeSchema),
    materialOptionsHandler,
);
recipeRoute.get("/export/csv",
    requirePerm("forecast:recipe:read"),
    validate("query", QueryFGRecipeExportSchema),
    exportCsvHandler,
);
recipeRoute.get("/export/print",
    requirePerm("forecast:recipe:read"),
    validate("query", QueryFGRecipeExportSchema),
    exportPrintHandler,
);
recipeRoute.route("/import", importRoute);
// Register the specific material subroute before the dynamic FG route so
// /materials/:rm_slug never falls through to /:fg_slug.
recipeRoute.route("/materials", materialsRoute);
recipeRoute.get("/:fg_slug",
    requirePerm("forecast:recipe:read"),
    validate("param", ParamFGRecipeSchema),
    detailHandler,
);
recipeRoute.put("/:fg_slug",
    requirePerm("forecast:recipe:write"),
    validate("param", ParamFGRecipeSchema),
    validate("json", RequestFGRecipeSchema),
    upsertHandler,
);
recipeRoute.delete("/:fg_slug",
    requirePerm("forecast:recipe:write"),
    validate("param", ParamFGRecipeSchema),
    deleteHandler,
);

export default recipeRoute;
