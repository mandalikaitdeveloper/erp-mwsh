import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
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
    saveRecipeHandler,
} from "./recipe.controller.js";
import {
    ParamProductionRecipeSchema,
    QueryProductionRecipeComponentSchema,
    QueryProductionRecipeLookupSchema,
    QueryProductionRecipeSchema,
    RequestSaveProductionRecipeSchema,
} from "./recipe.schema.js";

// S06: a save body over 512 KiB answers 413 before the JSON is parsed (api.md → Body limits).
const SAVE_MAX_BODY_BYTES = 512 * 1024;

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
