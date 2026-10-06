import { Hono } from "hono";
import { requirePerm } from "../../../../../middleware/permission.js";
import { validate } from "../../../../../lib/validator.js";
import {
    ParamRecipeMaterialSchema,
    QueryRecipeMaterialSchema,
} from "@erp/shared/forecast/recipe/materials/materials.schema";
import { detailHandler } from "./materials.controller.js";
import type { RequestUser } from "../../../../../types/index.js";

const materialsRoute = new Hono<{ Variables: { user: RequestUser } }>();

materialsRoute.get("/:rm_slug",
    requirePerm("forecast:recipe:read"),
    validate("param", ParamRecipeMaterialSchema),
    validate("query", QueryRecipeMaterialSchema),
    detailHandler,
);

export default materialsRoute;
