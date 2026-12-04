import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { requirePerm } from "../../../../../middleware/permission.js";
import { rateLimiter } from "../../../../../middleware/rate.limit.js";
import { validate } from "../../../../../lib/validator.js";
import { PayloadTooLargeError } from "../../../../../lib/errors.js";
import type { RequestUser } from "../../../../../types/index.js";
import {
    ParamStockOpnameSchema, QueryStockOpnameCorrectionSchema, QueryStockOpnameItemOptionSchema, RequestAddStockOpnameItemSchema, RequestFinishStockOpnameSchema,
    RequestSaveStockOpnameCountsSchema, RequestStartStockOpnameSchema, RequestStockOpnameCorrectionsSchema,
} from "./count.schema.js";
import { COUNT_CSV_MAX_BYTES } from "./count-csv.utils.js";
import {
    addItemHandler, correctionListHandler, correctionsHandler, finishHandler, itemOptionsHandler, previewHandler, saveCountsHandler, startHandler, templateHandler,
} from "./count.controller.js";

// 1 MB of CSV plus the multipart framing. The service refuses a file over 1 MB with the same 413.
const UPLOAD_BODY_LIMIT_BYTES = COUNT_CSV_MAX_BYTES + 64 * 1024;

// T15 F3 (S06, S22): the largest valid JSON body is about 100 KB (1,000 count rows, a reason of 500 characters). A larger body is
// refused before it is parsed. It comes after `requirePerm` and before `validate`.
const JSON_WRITE_MAX_BODY_BYTES = 128 * 1024;
const jsonWriteBodyLimit = bodyLimit({
    maxSize: JSON_WRITE_MAX_BODY_BYTES,
    onError: () => { throw new PayloadTooLargeError("Body permintaan melebihi 128 KB"); },
});

// S15, S22: the template renders every item and the preview parses a file, so both have a request budget.
const limitCostly = rateLimiter({ namespace: "stock-opname-count", maxRequests: 30, interval: 60, temporaryBlockDuration: 0, enableBlocking: false });

// The key opens the endpoint. The service checks the PJ, adds the Warehouse scope, and answers 404 outside it (S05).
const countRoute = new Hono<{ Variables: { user: RequestUser } }>();

countRoute.post("/:slug/start",
    requirePerm("warehouse:opname:write"),
    validate("param", ParamStockOpnameSchema),
    validate("json", RequestStartStockOpnameSchema),
    startHandler,
);

countRoute.put("/:slug/counts",
    requirePerm("warehouse:opname:write"),
    jsonWriteBodyLimit,
    validate("param", ParamStockOpnameSchema),
    validate("json", RequestSaveStockOpnameCountsSchema),
    saveCountsHandler,
);

countRoute.get("/:slug/count-template",
    requirePerm("warehouse:opname:write"),
    limitCostly,
    validate("param", ParamStockOpnameSchema),
    templateHandler,
);

// S06: the body limit answers 413 before the multipart parser reads the file.
countRoute.post("/:slug/counts/preview",
    requirePerm("warehouse:opname:write"),
    limitCostly,
    bodyLimit({ maxSize: UPLOAD_BODY_LIMIT_BYTES, onError: () => { throw new PayloadTooLargeError("Ukuran file melebihi 1 MB"); } }),
    validate("param", ParamStockOpnameSchema),
    previewHandler,
);

// S7c2 (ITEM opname only; a LEGACY opname answers 409 in the service). The service checks the PJ of add item and corrections.
// Item options need the write key and the scope, not the PJ. The correction history is a read.
countRoute.get("/:slug/item-options",
    requirePerm("warehouse:opname:write"),
    validate("param", ParamStockOpnameSchema),
    validate("query", QueryStockOpnameItemOptionSchema),
    itemOptionsHandler,
);

countRoute.post("/:slug/items",
    requirePerm("warehouse:opname:write"),
    jsonWriteBodyLimit,
    validate("param", ParamStockOpnameSchema),
    validate("json", RequestAddStockOpnameItemSchema),
    addItemHandler,
);

countRoute.post("/:slug/corrections",
    requirePerm("warehouse:opname:write"),
    jsonWriteBodyLimit,
    validate("param", ParamStockOpnameSchema),
    validate("json", RequestStockOpnameCorrectionsSchema),
    correctionsHandler,
);

countRoute.get("/:slug/corrections",
    requirePerm("warehouse:opname:read"),
    validate("param", ParamStockOpnameSchema),
    validate("query", QueryStockOpnameCorrectionSchema),
    correctionListHandler,
);

countRoute.post("/:slug/finish",
    requirePerm("warehouse:opname:write"),
    validate("param", ParamStockOpnameSchema),
    validate("json", RequestFinishStockOpnameSchema),
    finishHandler,
);

export default countRoute;
