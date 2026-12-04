import { Hono } from "hono";
import { requireAnyPerm, requirePerm } from "../../../../../middleware/permission.js";
import { forbidActAs } from "../../../../../middleware/act-as.js";
import { validate } from "../../../../../lib/validator.js";
import type { RequestUser } from "../../../../../types/index.js";
import {
    ParamStockOpnameSchema, RequestApproveStockOpnameSchema, RequestCancelStockOpnameSchema, RequestPostStockOpnameSchema,
    RequestReturnStockOpnameSchema,
} from "./decision.schema.js";
import { approveHandler, cancelHandler, postHandler, returnHandler } from "./decision.controller.js";

// The key opens the endpoint. The service checks the PJ or the approver (never the PJ), adds the Warehouse scope,
// and answers 404 outside it (S05, S14).
const decisionRoute = new Hono<{ Variables: { user: RequestUser } }>();

decisionRoute.post("/:slug/post",
    requirePerm("warehouse:opname:write"),
    validate("param", ParamStockOpnameSchema),
    validate("json", RequestPostStockOpnameSchema),
    postHandler,
);

// T15 F1 (BR7, ADR 0007): approve and return decide an approval, so an act-as session never makes them. The guard comes after
// the key check and before `validate`. Post, cancel, and the count routes decide no approval and stay open (ADR 0007, R1).
decisionRoute.post("/:slug/approve",
    requirePerm("warehouse:opname:approve"),
    forbidActAs,
    validate("param", ParamStockOpnameSchema),
    validate("json", RequestApproveStockOpnameSchema),
    approveHandler,
);

decisionRoute.post("/:slug/return",
    requirePerm("warehouse:opname:approve"),
    forbidActAs,
    validate("param", ParamStockOpnameSchema),
    validate("json", RequestReturnStockOpnameSchema),
    returnHandler,
);

// A plan is cancelled by a write-key holder, a started opname by its PJ (write) or an approver (BR5, BR23):
// the route accepts either key and the service checks the one that fits the status.
decisionRoute.post("/:slug/cancel",
    requireAnyPerm("warehouse:opname:write", "warehouse:opname:approve"),
    validate("param", ParamStockOpnameSchema),
    validate("json", RequestCancelStockOpnameSchema),
    cancelHandler,
);

export default decisionRoute;
