import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { REPORT_MAX_BODY_BYTES } from "@erp/shared/report/report.schema";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import { PayloadTooLargeError } from "../../../../lib/errors.js";
import { validate } from "../../../../lib/validator.js";
import { requirePerm } from "../../../../middleware/permission.js";
import type { RequestUser } from "../../../../types/index.js";
import {
    componentRecipeHandler,
    deleteRecipeHandler,
    getRecipeHandler,
    listRecipesHandler,
    lookupComponentsHandler,
    reportCsvHandler,
    reportPrintHandler,
    saveRecipeHandler,
} from "./recipe.controller.js";
import { limitReports } from "./recipe-report.shared.js";
import importRoute from "./import/import.route.js";
import {
    ParamProductionRecipeSchema,
    QueryProductionRecipeComponentSchema,
    QueryProductionRecipeLookupSchema,
    QueryProductionRecipeSchema,
    RequestProductionRecipeReportSchema,
    RequestSaveProductionRecipeSchema,
} from "./recipe.schema.js";

// S06: a save body over 512 KiB answers 413 before the JSON is parsed (api.md → Body limits).
const SAVE_MAX_BODY_BYTES = 512 * 1024;

// S06: a report body over 16 MiB answers 413 before `validate` (api.md → Body limits).
const reportBodyLimit = bodyLimit({
    maxSize: REPORT_MAX_BODY_BYTES,
    onError: () => { throw new PayloadTooLargeError("Report body exceeds 16 MiB."); },
});

const recipeRoute = new Hono<{ Variables: { user: RequestUser } }>();
const recipe = PERMISSIONS.production;

// The reads (T9): every route takes production:recipe:read (BR12). Static paths come before `/:item_id`.
recipeRoute.get("/",
    requirePerm(recipe.recipeRead),
    validate("query", QueryProductionRecipeSchema),
    listRecipesHandler,
);

// BR6, BR12: the component lookup of the sheet needs the write key (the sheet saves the recipe).
recipeRoute.get("/lookup/components",
    requirePerm(recipe.recipeWrite),
    validate("query", QueryProductionRecipeLookupSchema),
    lookupComponentsHandler,
);

// BR15, BR12: the table report needs the read key; the limiters are S15, the body limit S06, and validate comes last.
recipeRoute.post("/report/csv",
    requirePerm(recipe.recipeRead),
    limitReports,
    reportBodyLimit,
    validate("json", RequestProductionRecipeReportSchema),
    reportCsvHandler,
);

recipeRoute.post("/report/print",
    requirePerm(recipe.recipeRead),
    limitReports,
    reportBodyLimit,
    validate("json", RequestProductionRecipeReportSchema),
    reportPrintHandler,
);

// T11: the import routes (BR16–BR21). Static paths come before `/:item_id`.
recipeRoute.route("/import", importRoute);

recipeRoute.get("/components/:item_id",
    requirePerm(recipe.recipeRead),
    validate("param", ParamProductionRecipeSchema),
    validate("query", QueryProductionRecipeComponentSchema),
    componentRecipeHandler,
);

recipeRoute.get("/:item_id",
    requirePerm(recipe.recipeRead),
    validate("param", ParamProductionRecipeSchema),
    getRecipeHandler,
);

recipeRoute.put("/:item_id",
    requirePerm(recipe.recipeWrite),
    bodyLimit({
        maxSize: SAVE_MAX_BODY_BYTES,
        onError: () => { throw new PayloadTooLargeError("Ukuran data resep melebihi 512 KiB."); },
    }),
    validate("param", ParamProductionRecipeSchema),
    validate("json", RequestSaveProductionRecipeSchema),
    saveRecipeHandler,
);

recipeRoute.delete("/:item_id",
    requirePerm(recipe.recipeWrite),
    validate("param", ParamProductionRecipeSchema),
    deleteRecipeHandler,
);

export default recipeRoute;
