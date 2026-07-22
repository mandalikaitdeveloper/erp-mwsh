import { Hono } from "hono";
import { requirePerm } from "../../../../../middleware/permission.js";
import { validate } from "../../../../../lib/validator.js";
import {
    RequestIssuanceBulkSchema, QueryIssuanceSchema, QueryIssuanceRekapSchema,
    LockIssuanceSchema, DeleteIssuanceQuerySchema,
} from "./issuance.schema.js";
import {
    listHandler, rekapHandler, bulkUpsertHandler, lockHandler, deleteHandler,
    exportCsvHandler, exportRekapCsvHandler,
} from "./issuance.controller.js";
import type { RequestUser } from "../../../../../types/index.js";
import channelRoute from "./channel/channel.route.js";

const issuanceRoute = new Hono<{ Variables: { user: RequestUser } }>();

issuanceRoute.route("/channels", channelRoute);

issuanceRoute.get("/rekap/export",
    requirePerm("inventory:fg-issuance:export"),
    validate("query", QueryIssuanceRekapSchema, 400),
    exportRekapCsvHandler,
);

issuanceRoute.get("/export",
    requirePerm("inventory:fg-issuance:export"),
    validate("query", QueryIssuanceSchema, 400),
    exportCsvHandler,
);

issuanceRoute.get("/rekap",
    requirePerm("inventory:fg-issuance:read"),
    validate("query", QueryIssuanceRekapSchema, 400),
    rekapHandler,
);

issuanceRoute.post("/lock",
    requirePerm("inventory:fg-issuance:lock"),
    validate("json", LockIssuanceSchema, 400),
    lockHandler,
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

issuanceRoute.delete("/",
    requirePerm("inventory:fg-issuance:delete"),
    validate("query", DeleteIssuanceQuerySchema, 400),
    deleteHandler,
);

export default issuanceRoute;
