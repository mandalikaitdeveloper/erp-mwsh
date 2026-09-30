import { Hono } from "hono";
import { requirePerm } from "../../../../middleware/permission.js";
import { validate } from "../../../../lib/validator.js";
import {
    RequestFGRecipeSchema,
    QueryFGRecipeSchema,
    ParamFGRecipeSchema,
} from "@erp/shared/forecast/recipe/recipe.schema";
import { listHandler, detailHandler, materialOptionsHandler, upsertHandler, deleteHandler } from "./recipe.controller.js";
import type { RequestUser } from "../../../../types/index.js";

const recipeRoute = new Hono<{ Variables: { user: RequestUser } }>();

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
