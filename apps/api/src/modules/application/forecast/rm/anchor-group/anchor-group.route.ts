import { Hono } from "hono";
import { requireAnyPerm, requirePerm } from "../../../../../middleware/permission.js";
import { validate } from "../../../../../lib/validator.js";
import type { RequestUser } from "../../../../../types/index.js";
import {
    ParamRmAnchorGroupSchema,
    QueryRmAnchorGroupSchema,
    RequestRmAnchorGroupSchema,
} from "./anchor-group.schema.js";
import { createHandler, deleteHandler, detailHandler, listHandler, updateHandler } from "./anchor-group.controller.js";

const anchorGroupRoute = new Hono<{ Variables: { user: RequestUser } }>();

// The settings page opens with forecast:read; the Recommendation tab reads with forecast:rm:read.
anchorGroupRoute.get("/", requireAnyPerm("forecast:read", "forecast:rm:read"), validate("query", QueryRmAnchorGroupSchema, 400), listHandler);
anchorGroupRoute.get("/:id", requireAnyPerm("forecast:read", "forecast:rm:read"), validate("param", ParamRmAnchorGroupSchema, 400), detailHandler);
anchorGroupRoute.post("/", requirePerm("forecast:rm:anchor-groups"), validate("json", RequestRmAnchorGroupSchema), createHandler);
anchorGroupRoute.put(
    "/:id",
    requirePerm("forecast:rm:anchor-groups"),
    validate("param", ParamRmAnchorGroupSchema, 400),
    validate("json", RequestRmAnchorGroupSchema),
    updateHandler,
);
anchorGroupRoute.delete("/:id", requirePerm("forecast:rm:anchor-groups"), validate("param", ParamRmAnchorGroupSchema, 400), deleteHandler);

export default anchorGroupRoute;
