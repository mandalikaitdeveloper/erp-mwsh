import { Hono } from "hono";
import { requireAnyPerm, requirePerm } from "../../../../../../middleware/permission.js";
import { validate } from "../../../../../../lib/validator.js";
import { RequestChannelSchema, QueryChannelSchema, ParamChannelSchema } from "./channel.schema.js";
import {
    listHandler, detailHandler, createHandler, updateHandler, deleteHandler,
} from "./channel.controller.js";
import type { RequestUser } from "../../../../../../types/index.js";

const channelRoute = new Hono<{ Variables: { user: RequestUser } }>();

channelRoute.get("/",
    requireAnyPerm("inventory:fg-issuance:read", "inventory:fg-issuance-channel:manage"),
    validate("query", QueryChannelSchema),
    listHandler,
);

channelRoute.post("/",
    requirePerm("inventory:fg-issuance-channel:manage"),
    validate("json", RequestChannelSchema),
    createHandler,
);

channelRoute.get("/:id",
    requireAnyPerm("inventory:fg-issuance:read", "inventory:fg-issuance-channel:manage"),
    validate("param", ParamChannelSchema),
    detailHandler,
);

channelRoute.patch("/:id",
    requirePerm("inventory:fg-issuance-channel:manage"),
    validate("param", ParamChannelSchema),
    validate("json", RequestChannelSchema.partial()),
    updateHandler,
);

channelRoute.delete("/:id",
    requirePerm("inventory:fg-issuance-channel:manage"),
    validate("param", ParamChannelSchema),
    deleteHandler,
);

export default channelRoute;
