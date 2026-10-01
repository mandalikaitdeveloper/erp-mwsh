import { Hono } from "hono";
import { requirePerm } from "../../../../../middleware/permission.js";
import { validate } from "../../../../../lib/validator.js";
import { RequestFGBuilderSchema } from "./builder.schema.js";
import { createHandler } from "./builder.controller.js";
import type { RequestUser } from "../../../../../types/index.js";

const builderRoute = new Hono<{ Variables: { user: RequestUser } }>();

builderRoute.post(
    "/",
    requirePerm("inventory:fg:write"),
    validate("json", RequestFGBuilderSchema),
    createHandler,
);

export default builderRoute;
