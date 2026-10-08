import { Hono } from "hono";
import { requirePerm } from "../../../../middleware/permission.js";
import { validate } from "../../../../lib/validator.js";
import type { RequestUser } from "../../../../types/index.js";
import type { OutletUploadKindDTO } from "@erp/shared/outlet/upload/upload.schema";
import { QueryOutletViewSchema } from "./view.schema.js";
import { createGridHandler } from "./view.controller.js";

const createViewRoute = (kind: OutletUploadKindDTO) => {
    const route = new Hono<{ Variables: { user: RequestUser } }>();
    route.get("/grid", requirePerm(kind === "SALES" ? "outlet:sales:read" : "outlet:bardat:read"), validate("query", QueryOutletViewSchema), createGridHandler(kind));
    return route;
};
export default createViewRoute;
