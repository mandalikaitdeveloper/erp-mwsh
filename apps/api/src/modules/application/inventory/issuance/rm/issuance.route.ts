import { Hono } from "hono";
import { requirePerm } from "../../../../../middleware/permission.js";
import { validate } from "../../../../../lib/validator.js";
import {
    RequestRMIssuanceSchema, QueryRMIssuanceSchema, QueryRMIssuanceRekapSchema,
    RequestRMIssuanceLockSchema,
} from "./issuance.schema.js";
import {
    listHandler, rekapHandler, bulkUpsertHandler, lockHandler,
    exportCsvHandler, exportRekapCsvHandler,
} from "./issuance.controller.js";
import importRoute from "./import/import.route.js";
import type { RequestUser } from "../../../../../types/index.js";

const rmIssuanceRoute = new Hono<{ Variables: { user: RequestUser } }>();

rmIssuanceRoute.route("/import", importRoute);

rmIssuanceRoute.get("/rekap/export",
    requirePerm("inventory:rm-issuance:export"),
    validate("query", QueryRMIssuanceRekapSchema, 400),
    exportRekapCsvHandler,
);

rmIssuanceRoute.get("/export",
    requirePerm("inventory:rm-issuance:export"),
    validate("query", QueryRMIssuanceSchema, 400),
    exportCsvHandler,
);

rmIssuanceRoute.get("/rekap",
    requirePerm("inventory:rm-issuance:read"),
    validate("query", QueryRMIssuanceRekapSchema, 400),
    rekapHandler,
);

rmIssuanceRoute.post("/lock",
    requirePerm("inventory:rm-issuance:lock"),
    validate("json", RequestRMIssuanceLockSchema, 400),
    lockHandler,
);

rmIssuanceRoute.get("/",
    requirePerm("inventory:rm-issuance:read"),
    validate("query", QueryRMIssuanceSchema, 400),
    listHandler,
);

rmIssuanceRoute.put("/",
    requirePerm("inventory:rm-issuance:write"),
    validate("json", RequestRMIssuanceSchema, 400),
    bulkUpsertHandler,
);

rmIssuanceRoute.delete("/", (c) => c.notFound());

export default rmIssuanceRoute;
