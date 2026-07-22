import { Hono } from "hono";
import { requirePerm } from "../../../../../middleware/permission.js";
import { validate } from "../../../../../lib/validator.js";
import { RequestIssuanceBulkSchema, QueryIssuanceSchema, QueryIssuanceRekapSchema } from "./issuance.schema.js";
import { listHandler, rekapHandler, bulkUpsertHandler } from "./issuance.controller.js";
import type { RequestUser } from "../../../../../types/index.js";
import channelRoute from "./channel/channel.route.js";

const issuanceRoute = new Hono<{ Variables: { user: RequestUser } }>();

issuanceRoute.route("/channels", channelRoute);

issuanceRoute.get("/rekap",
    requirePerm("inventory:fg-issuance:read"),
    validate("query", QueryIssuanceRekapSchema, 400),
    rekapHandler,
);

issuanceRoute.get("/",
    requirePerm("inventory:fg-issuance:read"),
    validate("query", QueryIssuanceSchema, 400),
    listHandler,
);

issuanceRoute.put("/",
    requirePerm("inventory:fg-issuance:write"),
    validate("json", RequestIssuanceBulkSchema, 400),
    bulkUpsertHandler,
);

export default issuanceRoute;
