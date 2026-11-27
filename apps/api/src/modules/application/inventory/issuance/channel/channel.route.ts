import { Hono } from "hono";
import { requireAnyPerm, requirePerm } from "../../../../../middleware/permission.js";
import { validate } from "../../../../../lib/validator.js";
import {
    RequestIssuanceChannelSchema,
    QueryIssuanceChannelSchema,
    ParamIssuanceChannelSchema,
} from "./channel.schema.js";
import {
    listHandler, detailHandler, createHandler, updateHandler, deleteHandler,
} from "./channel.controller.js";
import type { RequestUser } from "../../../../../types/index.js";

const channelRoute = new Hono<{ Variables: { user: RequestUser } }>();

// The item issuance pages load this lookup. A role may hold :write or :import without :read (S01).
const readChannelPerms = [
    "inventory:fg-issuance:read", "inventory:rm-issuance:read",
    "item:fg-issuance:read", "item:rm-issuance:read",
    "item:fg-issuance:write", "item:rm-issuance:write",
    "item:fg-issuance:import", "item:rm-issuance:import",
    "inventory:issuance-channel:manage",
] as const;

channelRoute.get("/",
    requireAnyPerm(...readChannelPerms),
    validate("query", QueryIssuanceChannelSchema),
    listHandler,
);

channelRoute.post("/",
    requirePerm("inventory:issuance-channel:manage"),
    validate("json", RequestIssuanceChannelSchema),
    createHandler,
);

channelRoute.get("/:id",
    requireAnyPerm(...readChannelPerms),
    validate("param", ParamIssuanceChannelSchema),
    detailHandler,
);

channelRoute.patch("/:id",
    requirePerm("inventory:issuance-channel:manage"),
    validate("param", ParamIssuanceChannelSchema),
    validate("json", RequestIssuanceChannelSchema.partial()),
    updateHandler,
);

channelRoute.delete("/:id",
    requirePerm("inventory:issuance-channel:manage"),
    validate("param", ParamIssuanceChannelSchema),
    deleteHandler,
);

export default channelRoute;
