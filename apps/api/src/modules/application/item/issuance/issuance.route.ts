import { Hono } from "hono";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import { validate } from "../../../../lib/validator.js";
import { requirePerm } from "../../../../middleware/permission.js";
import { createIssuanceHandlers } from "./issuance.controller.js";
import {
    QueryItemIssuanceEntrySchema,
    QueryItemIssuanceItemsSchema,
    QueryItemIssuanceRekapSchema,
    QueryItemIssuanceSchema,
    RequestItemIssuanceLockSchema,
    RequestSaveItemIssuanceFgSchema,
    RequestSaveItemIssuanceRmSchema,
} from "./issuance.schema.js";

// Each type has its own keys (BR14). Static paths come before `/`; the `/` routes match one path only.
const item = PERMISSIONS.item;

const fgHandlers = createIssuanceHandlers("FG");
const fgIssuanceRoute = new Hono();
fgIssuanceRoute.get("/rekap", requirePerm(item.fgIssuanceRead), validate("query", QueryItemIssuanceRekapSchema), fgHandlers.rekap);
fgIssuanceRoute.get("/entry", requirePerm(item.fgIssuanceWrite), validate("query", QueryItemIssuanceEntrySchema), fgHandlers.entry);
fgIssuanceRoute.get("/items", requirePerm(item.fgIssuanceWrite), validate("query", QueryItemIssuanceItemsSchema), fgHandlers.items);
fgIssuanceRoute.post("/lock", requirePerm(item.fgIssuanceLock), validate("json", RequestItemIssuanceLockSchema), fgHandlers.lock);
fgIssuanceRoute.get("/", requirePerm(item.fgIssuanceRead), validate("query", QueryItemIssuanceSchema), fgHandlers.list);
fgIssuanceRoute.put("/", requirePerm(item.fgIssuanceWrite), validate("json", RequestSaveItemIssuanceFgSchema), fgHandlers.save);

const rmHandlers = createIssuanceHandlers("RM");
const rmIssuanceRoute = new Hono();
rmIssuanceRoute.get("/rekap", requirePerm(item.rmIssuanceRead), validate("query", QueryItemIssuanceRekapSchema), rmHandlers.rekap);
rmIssuanceRoute.get("/entry", requirePerm(item.rmIssuanceWrite), validate("query", QueryItemIssuanceEntrySchema), rmHandlers.entry);
rmIssuanceRoute.get("/items", requirePerm(item.rmIssuanceWrite), validate("query", QueryItemIssuanceItemsSchema), rmHandlers.items);
rmIssuanceRoute.post("/lock", requirePerm(item.rmIssuanceLock), validate("json", RequestItemIssuanceLockSchema), rmHandlers.lock);
rmIssuanceRoute.get("/", requirePerm(item.rmIssuanceRead), validate("query", QueryItemIssuanceSchema), rmHandlers.list);
rmIssuanceRoute.put("/", requirePerm(item.rmIssuanceWrite), validate("json", RequestSaveItemIssuanceRmSchema), rmHandlers.save);

const issuanceRoute = new Hono();
issuanceRoute.route("/fg", fgIssuanceRoute);
issuanceRoute.route("/rm", rmIssuanceRoute);

export default issuanceRoute;
